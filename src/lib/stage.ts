// Posing practice, prep roadmap, recovery after a show and holiday mode.
// Nothing here suggests water or sodium. Recovery calories are typed by Adam.
import { addDays } from "@/lib/nutrition";
import { GYM_PRESETS, missingKit, type EquipmentKey } from "@/lib/options";
import { posesFor } from "@/lib/checkins";
import { withCoach } from "@/lib/brand";

/* ---------- posing ---------- */

/** The client's practice list: their stage poses (same as their check-in photos), plus walk and transitions. */
export function practicePoses(custom: string[] | null | undefined, division: string | null, federation?: string | null): string[] {
  const stage = posesFor(custom, true, division, federation).filter((p) => !p.startsWith("Relaxed"));
  return [...(stage.length ? stage : ["Front", "Left side", "Back", "Right side"]), "Walk and transitions"];
}

export const HOLD_CHOICES = [10, 20, 30, 45, 60] as const;
export type PoseMark = "good" | "work";
export const MARK_LABEL: Record<PoseMark, string> = { good: "Good", work: "Work on it" };

/* ---------- show date ---------- */

/** Adam's show date for the client, or the one they gave at sign-up. */
export function showDateFor(settings: { show_date?: string | null } | null, intake: { competes?: boolean | null; goal_date?: string | null } | null) {
  return (settings?.show_date as string | null | undefined) ?? (intake?.competes ? (intake.goal_date ?? null) : null);
}

export function weeksOut(show: string, today: string) {
  return Math.floor((Date.parse(show + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / (7 * 86_400_000));
}

/* ---------- prep roadmap ---------- */

export type PrepTask = { id: string; client_id: string; title: string; detail: string | null; weeks_out: number | null; position: number; source: "template" | "coach" | "client"; done_at: string | null };
type Starter = { title: string; detail?: string; weeks_out: number };

const COMMON_START: Starter[] = [
  { title: "Join your federation", detail: "Membership card sorted before you register", weeks_out: 20 },
  { title: "Pick your show and register", detail: "Check the closing date for entries", weeks_out: 18 },
];
const COMMON_END: Starter[] = [
  { title: "Book your tan", detail: "Use the show's official tan if there is one", weeks_out: 14 },
  { title: "Book hotel and travel", detail: "Stay close to the venue the night before", weeks_out: 12 },
  { title: "Book a posing session with {coach} or a posing coach", weeks_out: 8 },
  { title: "Plan your show-day food and timings with {coach}", weeks_out: 2 },
  { title: "Pack your show-day bag", weeks_out: 1 },
];
const WOMEN: Starter[] = [
  { title: "Order your suit", detail: "Custom suits can take 6 to 8 weeks", weeks_out: 16 },
  { title: "Get your heels and practise in them every day", detail: "Same pair as show day", weeks_out: 10 },
  { title: "Suit fitting", detail: "Bring your heels and jewellery", weeks_out: 6 },
  { title: "Book nails, hair and make-up", weeks_out: 4 },
];
const MEN: Starter[] = [
  { title: "Order your shorts or trunks", detail: "Check the federation rules for your class", weeks_out: 14 },
  { title: "Choose your posing music (if your class has a routine)", weeks_out: 8 },
  { title: "Book a haircut for show week", weeks_out: 3 },
];

/** Starter checklist for a class. Women's classes get suit, heels and fitting; men's get shorts and music. */
export function starterTasks(division: string | null, sex: string | null, coachName: string): Starter[] {
  const womens = ["Bikini", "Wellness", "Figure", "Fitness", "Women's physique"].includes(division ?? "") || (division === "Bodybuilding" && sex === "female") || (!division && sex === "female");
  return [...COMMON_START, ...(womens ? WOMEN : MEN), ...COMMON_END]
    .map((t) => ({ ...t, title: withCoach(t.title, coachName) }))
    .sort((a, b) => b.weeks_out - a.weeks_out);
}

export function sortTasks(tasks: PrepTask[]) {
  return [...tasks].sort((a, b) => (b.weeks_out ?? -1) - (a.weeks_out ?? -1) || a.position - b.position);
}

/* ---------- recovery ---------- */

export type RecoveryStep = { kcal: number | null; note: string | null };
export type RecoveryPlan = { client_id: string; start_date: string; weeks: number; steps: RecoveryStep[]; expected_low: number | null; expected_high: number | null; is_live: boolean };

/** Which week of recovery today falls in (1-based), or null when it hasn't started or has finished. */
export function recoveryWeek(plan: Pick<RecoveryPlan, "start_date" | "weeks">, today: string) {
  if (today < plan.start_date) return null;
  const w = Math.floor((Date.parse(today + "T12:00:00Z") - Date.parse(plan.start_date + "T12:00:00Z")) / (7 * 86_400_000)) + 1;
  return w > plan.weeks ? null : w;
}
export const recoveryWeekStart = (plan: Pick<RecoveryPlan, "start_date">, week: number) => addDays(plan.start_date, (week - 1) * 7);

/** A first draft of steps: start figure, then a step up each week, levelling off for the last two. Adam edits every number. */
export function draftSteps(weeks: number, startKcal: number, stepKcal: number): RecoveryStep[] {
  return Array.from({ length: weeks }, (_, i) => ({ kcal: Math.round((startKcal + Math.min(i, Math.max(0, weeks - 2)) * stepKcal) / 10) * 10, note: null }));
}

export const PERIOD_LABEL = { yes: "Yes", not_yet: "Not yet", not_tracking: "Not tracking" } as const;
export type PeriodAnswer = keyof typeof PERIOD_LABEL;

/* ---------- holiday ---------- */

export type Holiday = { id: string; client_id: string; starts_on: string; ends_on: string; train: "hotel" | "none" | "full" | "rest"; food: "track" | "simple" | "off" };

export const HOLIDAY_TRAIN: Record<Holiday["train"], { label: string; hint: string }> = {
  hotel: { label: "Hotel gym", hint: "Dumbbells, a cable and a few machines" },
  none: { label: "No gym", hint: "Bodyweight versions" },
  full: { label: "Full gym", hint: "Your usual sessions" },
  rest: { label: "Rest", hint: "A week off training" },
};
export const HOLIDAY_FOOD: Record<Holiday["food"], { label: string; hint: string }> = {
  track: { label: "Keep tracking", hint: "Your plan stays as it is" },
  simple: { label: "Keep it simple", hint: "Just protein and steps. No calorie counting." },
  off: { label: "Enjoy it", hint: "No targets. Back to your plan when you're home." },
};

/** Within this many days of a show, holiday mode keeps food as it is and says to talk to Adam first. */
export const HOLIDAY_SHOW_GUARD_DAYS = 56;
export const HOLIDAY_DEFAULT_STEPS = 8000;

export const onHoliday = (h: Pick<Holiday, "starts_on" | "ends_on"> | null | undefined, today: string) => !!h && h.starts_on <= today && today <= h.ends_on;

/** Kit to swap down to while away. Null means no swaps (full gym or rest). */
export function holidayKit(train: Holiday["train"]): readonly EquipmentKey[] | null {
  if (train === "hotel") return GYM_PRESETS.small.kit;
  if (train === "none") return [];
  return null;
}

type Ex = { id: string; name: string; muscle: string; equipment: string[] };

/** The closest exercise for the same muscle that only needs the holiday kit. Null when it's fine as it is or nothing fits. */
export function holidaySwap(ex: Ex, kit: readonly string[], library: Ex[], taken: Set<string>): Ex | null {
  if (!missingKit(ex.equipment, kit).length) return null;
  const fits = library.filter((e) => e.id !== ex.id && e.muscle === ex.muscle && !missingKit(e.equipment, kit).length);
  if (!fits.length) return null;
  // Prefer one not already in the session, then the one sharing the most kit, then the shortest name (usually the plain version).
  const score = (e: Ex) => (taken.has(e.id) ? 100 : 0) - e.equipment.filter((k) => ex.equipment.includes(k)).length * 2 + e.name.length / 100;
  return [...fits].sort((a, b) => score(a) - score(b))[0];
}

export const fmtShort = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
