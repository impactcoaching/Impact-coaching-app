// Daily mini check-ins (0094): a few 1-10 scores and an optional note, from Home in about 30 seconds.
// On check-in day they're gathered into the main check-in, so clients don't repeat themselves.

import { GENERAL } from "@/lib/checkins";

/** The daily scores: the weekly check-in's scores, worded for one day. Keys match GENERAL so averages drop straight in. */
export const DAILY_SCORES = [
  { key: "nutrition", short: "Nutrition", label: "Nutrition today", low: "Way off", high: "Spot on" },
  { key: "energy", short: "Energy", label: "Energy", low: "Empty", high: "Flying" },
  { key: "sleep_quality", short: "Sleep", label: "Sleep last night", low: "Awful", high: "Brilliant" },
  { key: "stress", short: "Stress", label: "Stress", low: "Calm", high: "Through the roof" },
  { key: "hunger", short: "Hunger", label: "Hunger", low: "Not hungry", high: "Starving" },
  { key: "digestion", short: "Digestion", label: "Digestion", low: "Rough", high: "Spot on" },
  { key: "mood", short: "Mood", label: "Mood", low: "Low", high: "Great" },
] as const;
export type DailyKey = (typeof DAILY_SCORES)[number]["key"];
export const DAILY_KEYS = DAILY_SCORES.map((s) => s.key) as DailyKey[];

// Every daily score must be a real weekly score, or the averages would land nowhere.
const WEEKLY_SCALES = new Set(GENERAL.filter((q) => q.kind === "scale").map((q) => q.key));
if (process.env.NODE_ENV !== "production" && DAILY_KEYS.some((k) => !WEEKLY_SCALES.has(k))) throw new Error("A daily score isn't in the weekly check-in");

export type DailyRow = { log_date: string; scores: Partial<Record<DailyKey, number>>; note: string | null; updated_at?: string };

export type DailyWeek = {
  /** How many days they did a daily check-in. */
  days: number;
  /** Each score's average, rounded to a whole number (the weekly check-in's scale has no halves). */
  averages: Partial<Record<DailyKey, number>>;
  /** Averages to one decimal place, for the coach. */
  exact: Partial<Record<DailyKey, number>>;
  notes: { date: string; note: string }[];
  rows: DailyRow[];
};

/** Clean a stored scores object down to known keys with 1-10 whole numbers. */
export function cleanScores(v: unknown): Partial<Record<DailyKey, number>> {
  const out: Partial<Record<DailyKey, number>> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const k of DAILY_KEYS) {
    const n = (v as Record<string, unknown>)[k];
    if (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 10) out[k] = n;
  }
  return out;
}

/** The week's daily entries rolled up: averages and notes, oldest first. */
export function gatherDaily(rows: DailyRow[]): DailyWeek {
  const sorted = [...rows].sort((a, b) => a.log_date.localeCompare(b.log_date));
  const averages: DailyWeek["averages"] = {};
  const exact: DailyWeek["exact"] = {};
  for (const k of DAILY_KEYS) {
    const vals = sorted.map((r) => r.scores[k]).filter((n): n is number => typeof n === "number");
    if (!vals.length) continue;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    averages[k] = Math.min(10, Math.max(1, Math.round(avg)));
    exact[k] = Math.round(avg * 10) / 10;
  }
  return {
    days: sorted.length,
    averages,
    exact,
    notes: sorted.filter((r) => r.note?.trim()).map((r) => ({ date: r.log_date, note: r.note!.trim() })),
    rows: sorted,
  };
}

/** "Mon 14 Dec" for a yyyy-mm-dd date. */
export const dailyDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
