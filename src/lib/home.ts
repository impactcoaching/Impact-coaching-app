import { z } from "zod";

/** The cards a client can have on Home, in the order they show. The weigh-in is fixed (it can't be switched off by the client). */
export const HOME_CARDS = [
  { id: "goal", name: "Countdown", hint: "Weeks to your show or goal date", on: true },
  { id: "weigh", name: "Weigh-in", hint: "Always on", on: true, fixed: true },
  { id: "streaks", name: "Your streaks", hint: "Weigh-ins and food logged this week", on: true, selfGuided: true },
  { id: "food", name: "Food today", hint: "What's left to eat today", on: true },
  { id: "workout", name: "Today's workout", hint: "Or rest day", on: true },
  { id: "daily", name: "Daily check-in", hint: "Score your day in 30 seconds, gathered for your check-in", on: true },
  { id: "tiles", name: "Check-in and steps", hint: "When your check-in is due, and your steps if {coach} set a target", on: true },
  { id: "water", name: "Water", hint: "How much you've drunk today", on: true },
  { id: "habits", name: "Habits", hint: "Tick off the habits {coach} pinned", on: true },
  { id: "supps", name: "Supplements", hint: "Tick off the supplements {coach} set", on: true },
  { id: "week", name: "This week", hint: "Your week at a glance", on: false },
] as const;
export type HomeCardId = (typeof HOME_CARDS)[number]["id"];
export type HomeChoices = Partial<Record<HomeCardId, boolean>>;

/** Is this card on, given the client's own choices (missing = the default)? */
export function cardOn(choices: HomeChoices | null | undefined, id: HomeCardId) {
  const c = HOME_CARDS.find((x) => x.id === id)!;
  if ("fixed" in c && c.fixed) return true;
  const v = choices?.[id];
  return typeof v === "boolean" ? v : c.on;
}

// ---------- habits ----------

export const habitSchema = z.object({
  id: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(140),
  kind: z.enum(["tick", "min", "max"]), // tick when done, count at least, count no more than
  target: z.number().min(1).max(99999).optional(),
  unit: z.string().trim().max(30).optional(),
  pinned: z.boolean(),
});
export type Habit = z.infer<typeof habitSchema>;
export const MAX_HABITS = 12;

/** Habits from client_settings: the new list if there is one, else the old one-line-each habits. */
export function readHabits(settings: { habit_list?: unknown; habits?: unknown } | null | undefined): Habit[] {
  const list = z.array(habitSchema).safeParse(settings?.habit_list);
  if (list.success && list.data.length) return list.data;
  const old = Array.isArray(settings?.habits) ? (settings!.habits as unknown[]) : [];
  return old.filter((h): h is string => typeof h === "string" && !!h.trim()).map((text, i) => ({ id: `h${i + 1}`, text, kind: "tick", pinned: true }));
}

/** "No more than 2 shots a day" and so on, for the coach page and the plan PDF. */
export function habitRule(h: Habit) {
  if (h.kind === "tick" || !h.target) return "";
  return `${h.kind === "max" ? "No more than" : "At least"} ${h.target} ${unitWord(h.unit, h.target)} a day`;
}
export const habitLine = (h: Habit) => (habitRule(h) ? `${h.text}: ${habitRule(h).charAt(0).toLowerCase()}${habitRule(h).slice(1)}` : h.text);

/** "shots" for 2, "shot" for 1. Only trims a plain trailing s. */
export function unitWord(unit: string | undefined, n: number) {
  const u = (unit || "times").trim();
  return n === 1 && /[^s]s$/i.test(u) ? u.slice(0, -1) : u;
}

/** Done for the day? Ticked, reached the "at least" number, or (for a limit) logged and still within it. */
export function habitOnTrack(h: Habit, value: number) {
  if (h.kind === "tick" || !h.target) return value > 0;
  return h.kind === "min" ? value >= h.target : value <= h.target;
}

/** How much one tap of + adds: 5 for minutes (up to 60), else 1. */
export const habitStep = (h: Habit) => (/^min/i.test(h.unit ?? "") && (h.target ?? 0) >= 10 ? 5 : 1);

// ---------- weight ----------

export type WeightUnit = "kg" | "st";
export const KG_PER_LB = 0.45359237;

export function stLb(kg: number) {
  const lb = Math.round(kg / KG_PER_LB);
  return { st: Math.floor(lb / 14), lb: lb % 14 };
}
export function weightText(kg: number, unit: WeightUnit) {
  if (unit === "st") {
    const { st, lb } = stLb(kg);
    return `${st} st ${lb} lb`;
  }
  return `${kg.toFixed(1)} kg`;
}
export function weightDiffText(kg: number, unit: WeightUnit) {
  const a = Math.abs(kg);
  return unit === "st" ? `${(Math.round((a / KG_PER_LB) * 10) / 10).toString()} lb` : `${a.toFixed(1)} kg`;
}
export const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** The 7 day average ending on a date, from whatever weigh-ins fall in those 7 days. */
export function sevenDayAverage(logs: { log_date: string; weight_kg: number }[], end: string, addDays: (d: string, n: number) => string) {
  const start = addDays(end, -6);
  return average(logs.filter((l) => l.log_date >= start && l.log_date <= end).map((l) => Number(l.weight_kg)));
}

export const WEIGH_INS = {
  daily: "Daily, on Home",
  checkin: "Weekly, in the check-in only",
  off: "Off",
} as const;
export type WeighIns = keyof typeof WEIGH_INS;
