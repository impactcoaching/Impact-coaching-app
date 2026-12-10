// Coaching packages paid in the app, and when a coached client's app pauses for payment (0068).
// Safe to import anywhere (no server-only code). The database's payment_blocked() follows the same rules.
import { addDays } from "@/lib/nutrition";

/** Days after a failed payment (or the end of paid time) before the plan is paused. */
export const GRACE_DAYS = 7;

export type Package = {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  /** Null on a fixed-term package. */
  monthly_amount: number | null;
  upfront_months: number | null;
  upfront_amount: number | null;
  active: boolean;
  sort?: number;
  // Fixed-term packages (0077). Before that SQL these are missing, and every package reads as ongoing.
  kind?: "ongoing" | "fixed";
  fixed_amount?: number | null;
  weeks?: number | null;
  starts_on?: string | null;
  opens_on?: string | null;
  closes_on?: string | null;
  spots?: number | null;
  slug?: string | null;
  prize_consent?: boolean;
  carry_on_week?: number | null;
};

export const isFixed = (p: Pick<Package, "kind"> | null | undefined): boolean => p?.kind === "fixed";

/** The last day of a fixed-term block: 10 weeks from Monday 5 Jan ends on Sunday 15 Mar. */
export function fixedEnds(p: Pick<Package, "starts_on" | "weeks">) {
  return p.starts_on && p.weeks ? addDays(p.starts_on, p.weeks * 7 - 1) : null;
}

/** Which week of a fixed-term block today is (1 on the start day), or 0 before it starts. */
export function fixedWeek(p: Pick<Package, "starts_on">, today: string) {
  if (!p.starts_on || today < p.starts_on) return 0;
  return Math.floor(daysBetween(p.starts_on, today) / 7) + 1;
}

export type Billing = {
  client_id: string;
  package_id: string | null;
  method: "card" | "bank" | "none";
  pay_by: string | null;
  paid_until: string | null;
  keep_access_until: string | null;
  paused: boolean;
};

export type CoachingSub = {
  status: string;
  past_due_since: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_subscription_id?: string | null;
  stripe_customer_id?: string | null;
  package_id?: string | null;
  choice?: string | null;
};

export type PayState =
  | { state: "none" } // not managed in the app: never paused
  | {
      state: "ok";
      until?: string | null;
      ending?: boolean;
      extended?: string | null;
    }
  | { state: "due"; payBy: string | null } // card chosen, first payment not made yet
  | {
      state: "failing";
      reason: "failed" | "bank" | "ended" | "unpaid";
      pauseOn: string;
    } // shown a message, still has the app
  | {
      state: "blocked";
      reason: "failed" | "bank" | "ended" | "unpaid" | "paused";
    };

export const CURRENCIES = [
  { value: "gbp", label: "£ GBP", sym: "£" },
  { value: "nzd", label: "NZ$ NZD", sym: "NZ$" },
  { value: "aud", label: "A$ AUD", sym: "A$" },
  { value: "usd", label: "US$ USD", sym: "US$" },
  { value: "eur", label: "€ EUR", sym: "€" },
  { value: "cad", label: "C$ CAD", sym: "C$" },
] as const;

/** £150, or £149.50 when there are pence. */
export function money(minor: number, currency: string) {
  const sym = CURRENCIES.find((c) => c.value === currency)?.sym ?? currency.toUpperCase() + " ";
  const whole = minor % 100 === 0;
  return `${sym}${(minor / 100).toLocaleString("en-GB", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** "150" or "149.50" → 15000 / 14950. Null if it isn't a sensible price. */
export function toMinor(v: FormDataEntryValue | null) {
  const s = String(v ?? "").replace(/[£$€,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100);
  return n >= 100 ? n : null;
}

/** What the upfront option saves against paying monthly, in minor units (0 if none). */
export function upfrontSaving(p: Pick<Package, "monthly_amount" | "upfront_months" | "upfront_amount">) {
  if (!p.upfront_months || !p.upfront_amount || !p.monthly_amount) return 0;
  return Math.max(0, p.monthly_amount * p.upfront_months - p.upfront_amount);
}

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const LIVE = new Set(["active", "trialing"]);
const FAILING = new Set(["past_due", "unpaid"]);
const ENDED = new Set(["canceled", "incomplete_expired", "paused"]);

/**
 * Where a coached client stands. `today` is their own date (YYYY-MM-DD). `sub` is their coaching subscription
 * (a row in subscriptions with a package_id), or null.
 */
export function paymentState(b: Billing | null | undefined, sub: CoachingSub | null | undefined, today: string, fixed = false): PayState {
  if (!b || b.method === "none") return { state: "none" };
  if (b.paused) return { state: "blocked", reason: "paused" };
  let s: PayState;
  if (b.method === "bank") {
    if (!b.paid_until || b.paid_until >= today) s = { state: "ok", until: b.paid_until };
    else s = graceFrom(b.paid_until, "bank", today);
  } else if (sub && LIVE.has(sub.status)) {
    s = {
      state: "ok",
      until: day(sub.current_period_end),
      ending: sub.cancel_at_period_end,
    };
  } else if (fixed) {
    // Fixed term (0077): open to the end of the block, then 7 days to carry on. Not paid yet: until pay_by.
    if (b.paid_until) s = b.paid_until >= today ? { state: "ok", until: b.paid_until } : graceFrom(b.paid_until, "ended", today);
    else if (b.pay_by && b.pay_by < today) s = { state: "blocked", reason: "unpaid" };
    else s = { state: "due", payBy: b.pay_by };
  } else if (sub && FAILING.has(sub.status)) {
    s = graceFrom(day(sub.past_due_since) ?? today, "failed", today);
  } else if (sub && ENDED.has(sub.status) && sub.stripe_subscription_id) {
    s = graceFrom(day(sub.current_period_end) ?? today, "ended", today);
  } else if (b.pay_by && b.pay_by < today) {
    s = { state: "blocked", reason: "unpaid" };
  } else {
    s = { state: "due", payBy: b.pay_by };
  }
  // The coach's "give more time".
  const keep = b.keep_access_until && b.keep_access_until >= today ? b.keep_access_until : null;
  if (keep && s.state === "blocked")
    return {
      state: "failing",
      reason: s.reason === "paused" ? "failed" : s.reason,
      pauseOn: addDays(keep, 1),
    };
  if (keep && s.state === "ok") return { ...s, extended: keep };
  return s;
}

function graceFrom(since: string, reason: "failed" | "bank" | "ended", today: string): PayState {
  const pauseOn = addDays(since, GRACE_DAYS + (reason === "failed" ? 0 : 1));
  return today < pauseOn ? { state: "failing", reason, pauseOn } : { state: "blocked", reason };
}

export const daysBetween = (from: string, to: string) => Math.round((+new Date(to + "T12:00:00Z") - +new Date(from + "T12:00:00Z")) / 86_400_000);

/** Short label and chip colour for the coach's lists. */
export function stateChip(s: PayState, today: string): { text: string; tone: "ok" | "warn" | "bad" | "dim" } {
  switch (s.state) {
    case "none":
      return { text: "Not in the app", tone: "dim" };
    case "ok":
      return {
        text: s.extended ? `More time to ${shortDay(s.extended)}` : s.ending ? `Cancelled, ends ${shortDay(s.until)}` : "Paid",
        tone: s.extended || s.ending ? "warn" : "ok",
      };
    case "due":
      return { text: "Waiting to pay", tone: "dim" };
    case "failing": {
      const left = Math.max(0, daysBetween(today, s.pauseOn));
      return {
        text: `${s.reason === "bank" ? "Transfer due" : s.reason === "ended" ? "Ended" : "Payment failed"}, pauses in ${left} day${left === 1 ? "" : "s"}`,
        tone: "warn",
      };
    }
    case "blocked":
      return {
        text: s.reason === "paused" ? "Paused by you" : "Paused, not paid",
        tone: "bad",
      };
  }
}

export const shortDay = (d: string | null | undefined) =>
  d
    ? new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : "";
export const longDay = (d: string | null | undefined) =>
  d
    ? new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      })
    : "";

/** "£150 a month" or "£405 every 3 months". */
export function priceLine(p: Package, choice: "monthly" | "upfront") {
  if (isFixed(p)) return fixedLine(p);
  return choice === "upfront" && p.upfront_months && p.upfront_amount
    ? `${money(p.upfront_amount, p.currency)} every ${p.upfront_months} months`
    : `${money(p.monthly_amount ?? 0, p.currency)} a month`;
}

/** "£249 for 10 weeks". */
export function fixedLine(p: Package) {
  return `${money(p.fixed_amount ?? 0, p.currency)} for ${p.weeks ?? 0} weeks`;
}

/** Pages a paused client can still open: Home (which shows the payment message), paying, and Help. */
export function allowedWhenBlocked(path: string) {
  return path === "/app" || path.startsWith("/app/pay") || path.startsWith("/app/help");
}

/** For the coach's package list: "£150 a month · or £405 for 3 months". */
export function describePackage(p: Package) {
  if (isFixed(p)) {
    const bits = [fixedLine(p), p.starts_on ? `starts ${shortDay(p.starts_on)}` : null, p.spots ? `${p.spots} spots` : null];
    return bits.filter(Boolean).join(" · ");
  }
  return p.upfront_months && p.upfront_amount
    ? `${money(p.monthly_amount ?? 0, p.currency)} a month · or ${money(p.upfront_amount, p.currency)} for ${p.upfront_months} months`
    : `${money(p.monthly_amount ?? 0, p.currency)} a month`;
}
