/**
 * In person, online or both (0095). How a client is coached changes the onboarding steps and, for in-person-only
 * clients, what they see in their app (the coach ticks it; the ticks set their feature switches).
 */
import { addDays, isoWeekday } from "@/lib/nutrition";
import { WEEKDAYS } from "@/lib/cardio";
import { CURRENCIES, money } from "@/lib/payments";
import type { FeatureKey, FeatureMap } from "@/lib/features";

export const COACHING_TYPES = [
  { value: "in_person", label: "In person", hint: "Trains with you in the gym. No check-ins unless you want them." },
  { value: "online", label: "Online", hint: "Coached through the app: programme, food, check-ins." },
  { value: "both", label: "Both", hint: "Sessions with you, plus a programme and food for the rest of the week." },
] as const;
export type CoachingType = (typeof COACHING_TYPES)[number]["value"];
export const isCoachingType = (v: unknown): v is CoachingType => COACHING_TYPES.some((t) => t.value === v);
export const coachingLabel = (v: string | null | undefined) => COACHING_TYPES.find((t) => t.value === v)?.label ?? "Online";
export const seesYou = (v: string | null | undefined) => v === "in_person" || v === "both";

/** What an in-person-only client can be given in the app. Each tick turns a group of feature switches on or off. */
export const APP_TICKS = [
  { value: "train", label: "Workouts on their own", hint: "Programme and own workouts between sessions", keys: ["train", "own", "cardio", "classes"] },
  { value: "food", label: "Nutrition", hint: "Plan, food diary and swaps", keys: ["food", "eatout", "shopping", "supps"] },
  { value: "progress", label: "Weigh-ins and progress", hint: "Daily weigh-in, photos, history", keys: ["photos", "history"] },
  { value: "messages", label: "Messages", hint: "Chat with you", keys: ["messages"] },
  { value: "habits", label: "Habits", hint: "Daily ticks and streaks", keys: ["habits"] },
  { value: "steps", label: "Steps and water", hint: "Daily targets", keys: ["steps", "water"] },
  { value: "checkins", label: "Check-ins", hint: "Scores, photos and your reply", keys: ["checkins"] },
  { value: "daily", label: "Daily mini check-in", hint: "Quick scores each day", keys: ["daily"] },
] as const satisfies readonly { value: string; label: string; hint: string; keys: readonly FeatureKey[] }[];
export type AppTick = (typeof APP_TICKS)[number]["value"];
export const DEFAULT_TICKS: AppTick[] = ["progress", "messages"];

/** The client's feature switches from the ticks: ticked on, unticked off. */
export function featuresFromTicks(ticks: readonly string[]): FeatureMap {
  const out: FeatureMap = {};
  for (const t of APP_TICKS) for (const k of t.keys) out[k] = ticks.includes(t.value);
  return out;
}

// ---------- session times ----------

export type SessionPlan = {
  mode: "fixed" | "book";
  days: number[]; // 1 = Monday
  time: string; // "07:00"
  minutes: number;
  place: string;
  late_hours: number;
  next_on?: string | null; // "book as we go": the next one the coach has booked
  next_time?: string | null;
};

export const DEFAULT_PLAN: SessionPlan = { mode: "fixed", days: [], time: "07:00", minutes: 45, place: "", late_hours: 24 };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function readPlan(v: unknown): SessionPlan | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const days = Array.isArray(o.days) ? [...new Set(o.days.map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 7).sort((a, b) => a - b) : [];
  const minutes = Number(o.minutes);
  const late = Number(o.late_hours);
  return {
    mode: o.mode === "book" ? "book" : "fixed",
    days,
    time: typeof o.time === "string" && TIME.test(o.time) ? o.time : DEFAULT_PLAN.time,
    minutes: Number.isInteger(minutes) && minutes >= 15 && minutes <= 180 ? minutes : DEFAULT_PLAN.minutes,
    place: typeof o.place === "string" ? o.place.trim().slice(0, 80) : "",
    late_hours: Number.isInteger(late) && late >= 0 && late <= 72 ? late : DEFAULT_PLAN.late_hours,
    next_on: typeof o.next_on === "string" && DATE.test(o.next_on) ? o.next_on : null,
    next_time: typeof o.next_time === "string" && TIME.test(o.next_time) ? o.next_time : null,
  };
}

/** Session times from a form (fields sess_mode, sess_days, sess_time, sess_minutes, sess_place, sess_late, sess_next_on, sess_next_time). */
export function planFromForm(form: FormData): SessionPlan {
  return readPlan({
    mode: form.get("sess_mode"),
    days: form.getAll("sess_days"),
    time: form.get("sess_time"),
    minutes: form.get("sess_minutes"),
    place: form.get("sess_place"),
    late_hours: form.get("sess_late"),
    next_on: form.get("sess_next_on"),
    next_time: form.get("sess_next_time"),
  })!;
}

/** "7:00 am", "6:30 pm". */
export function clock(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** The next session on or after now: the next set day (today counts until its start time), or the booked one. */
export function nextSession(plan: SessionPlan | null, today: string, nowTime: string): { date: string; time: string } | null {
  if (!plan) return null;
  if (plan.mode === "book") {
    if (!plan.next_on) return null;
    const time = plan.next_time ?? plan.time;
    if (plan.next_on < today || (plan.next_on === today && time <= nowTime)) return null;
    return { date: plan.next_on, time };
  }
  if (!plan.days.length) return null;
  for (let i = 0; i < 8; i++) {
    const d = addDays(today, i);
    if (plan.days.includes(isoWeekday(d)) && (i > 0 || plan.time > nowTime)) return { date: d, time: plan.time };
  }
  return null;
}

/** "Today 7:00 am", "Tomorrow 6:00 pm", "Tue 24 Dec 7:00 am". */
export function sessionWhen(s: { date: string; time: string }, today: string) {
  const day = s.date === today ? "Today" : s.date === addDays(today, 1) ? "Tomorrow" : new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${day} ${clock(s.time)}`;
}

/** "Tue + Thu 7:00 am", or "Booked as you go". */
export function planLine(plan: SessionPlan | null) {
  if (!plan) return "No session times yet";
  if (plan.mode === "book") return "Booked as you go";
  if (!plan.days.length) return "No days picked yet";
  return `${plan.days.map((d) => WEEKDAYS[d - 1]).join(" + ")} ${clock(plan.time)}`;
}

/** The time now in a time zone, "HH:MM". */
export function nowIn(tz: string | null) {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz || "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(11, 16);
  }
}

// ---------- prices and sessions left ----------

export type PtPrices = { single: number; pack: number; pack_size: number; minutes: number; currency: string };

export function readPrices(v: unknown): PtPrices | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => (Number.isInteger(Number(x)) ? Number(x) : NaN);
  const p = { single: n(o.single), pack: n(o.pack), pack_size: n(o.pack_size), minutes: n(o.minutes), currency: String(o.currency ?? "") };
  if (!(p.single >= 100) || !(p.pack >= 100) || !(p.pack_size >= 2 && p.pack_size <= 50)) return null;
  if (!(p.minutes >= 15 && p.minutes <= 180)) p.minutes = 45;
  if (!CURRENCIES.some((c) => c.value === p.currency)) p.currency = "nzd";
  return p;
}

/** "Saves 10%" against buying them one at a time, or null. */
export function packSaving(p: PtPrices) {
  const full = p.single * p.pack_size;
  if (p.pack >= full) return null;
  return `Saves ${Math.round(((full - p.pack) / full) * 100)}%`;
}

export type SessionEntry = {
  id: string;
  kind: "pack" | "single" | "late";
  sessions: number;
  amount: number | null;
  currency: string;
  method: "card" | "bank" | "none";
  paid_at: string | null;
  note: string | null;
  created_at: string;
};

export const entryLabel = (e: SessionEntry) =>
  e.kind === "late" ? "Late cancellation" : e.kind === "single" ? "1 session" : `${e.sessions}-session pack`;
export const entryPrice = (e: SessionEntry) => (e.amount != null ? money(e.amount, e.currency) : null);

/**
 * Sessions left: everything bought, less late cancellations, less sessions the coach has logged with them since
 * the first purchase. Negative means sessions to pay for (pay as you go).
 */
export function sessionsLeft(entries: SessionEntry[], loggedSince: (fromIso: string) => number) {
  if (!entries.length) return null;
  const first = entries.reduce((a, e) => (e.created_at < a ? e.created_at : a), entries[0].created_at);
  const bought = entries.reduce((n, e) => n + e.sessions, 0);
  const used = loggedSince(first);
  const lastPack = [...entries].filter((e) => e.kind === "pack").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return { left: bought - used, used, packSize: lastPack?.sessions ?? null, unpaid: entries.filter((e) => e.kind !== "late" && !e.paid_at) };
}
