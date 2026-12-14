// What a coach pays for the app (0080_coach_signup.sql), and whether their business can use it.
// Shared by the server and the coach's Billing page. No secrets here.

import { COACH_OFFER } from "@/lib/coach-offer";

/** Bump this when the Coach Agreement text changes (src/lib/coach-agreement.ts). Saved against each coach. */
export const AGREEMENT_VERSION = "2026-12-11";

export const COACH_PLAN = {
  monthlyNzd: COACH_OFFER.monthlyNzd,
  yearlyNzd: COACH_OFFER.yearlyNzd,
  trialDays: 30,
  graceDays: 7,
};

/** Web addresses no coach can have: ours, or ones that look official. */
export const RESERVED_SLUGS = new Set([
  "www", "app", "api", "admin", "mail", "email", "smtp", "ftp", "help", "support", "status", "blog", "docs", "billing",
  "pay", "payments", "stripe", "login", "signin", "signup", "join", "auth", "coach", "coaches", "client", "clients",
  "impact", "impactcoaching", "adam", "test", "demo", "staging", "dev", "preview", "static", "cdn", "assets", "files",
]);

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;

/** Turn a business name into a suggested web address: "Northside Strength Co." becomes "northside-strength-co". */
export function slugFrom(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}

export type CoachBillingRow = {
  id: string;
  is_owner: boolean;
  status: string;
  slug: string | null;
  billing_status: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  past_due_since: string | null;
  stripe_customer_id: string | null;
  trial_used: boolean;
  /** month or year (0083). Missing = month. */
  billing_interval?: string | null;
};

export type CoachAccess = "ok" | "grace" | "locked";

/** Same rule as public.coach_access() in 0080. */
export function coachAccess(row: Pick<CoachBillingRow, "is_owner" | "status" | "billing_status" | "past_due_since"> | null): CoachAccess {
  if (!row || row.is_owner) return "ok";
  if (row.status === "paused" || row.status === "cancelled") return "locked";
  if (row.billing_status === "trialing" || row.billing_status === "active") return "ok";
  if ((row.billing_status === "past_due" || row.billing_status === "unpaid") && Date.parse(row.past_due_since ?? "") > Date.now() - COACH_PLAN.graceDays * 86_400_000) return "grace";
  if ((row.billing_status === "past_due" || row.billing_status === "unpaid") && !row.past_due_since) return "grace";
  return "locked";
}

/** The business status that goes with a Stripe subscription status. Paused by the admin stays paused. */
export function statusFromStripe(stripeStatus: string, current: string) {
  if (current === "paused") return "paused";
  if (stripeStatus === "trialing") return "trial";
  if (stripeStatus === "active") return "active";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid") return "past_due";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired") return "cancelled";
  return current;
}

export const shortDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;

export type CoachInterval = "month" | "year";
export const asInterval = (v: unknown): CoachInterval => (v === "year" ? "year" : "month");
/** "NZ$109 a month" or "NZ$1,090 a year". */
export function priceLine(i: CoachInterval) {
  return i === "year" ? `NZ$${COACH_PLAN.yearlyNzd.toLocaleString("en-NZ")} a year` : `NZ$${COACH_PLAN.monthlyNzd} a month`;
}
/** Monthly income from one coach, for the admin screen. */
export const monthlyValue = (i: string | null | undefined) => (i === "year" ? COACH_PLAN.yearlyNzd / 12 : COACH_PLAN.monthlyNzd);
