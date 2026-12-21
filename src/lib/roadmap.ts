// Client roadmaps (0066): phases on a timeline plus milestones. Shared by the coach tab, client Home and /app/roadmap.
import { addDays } from "@/lib/nutrition";

export const PHASE_KINDS = [
  { value: "offseason", label: "Off-season", weeks: 24 },
  { value: "prep", label: "Prep", weeks: 16 },
  { value: "peak", label: "Peak week", weeks: 1 },
  { value: "reverse", label: "Reverse diet", weeks: 8 },
  { value: "fat_loss", label: "Fat loss", weeks: 12 },
  { value: "diet_break", label: "Diet break", weeks: 2 },
  { value: "maintenance", label: "Maintenance", weeks: 8 },
  { value: "build", label: "Building", weeks: 16 },
  { value: "other", label: "Other", weeks: 4 },
] as const;
export type PhaseKind = (typeof PHASE_KINDS)[number]["value"];
export const kindLabel = (k: string) => PHASE_KINDS.find((x) => x.value === k)?.label ?? "Phase";
export const kindWeeks = (k: string) => PHASE_KINDS.find((x) => x.value === k)?.weeks ?? 4;

export type Phase = {
  id: string;
  client_id: string;
  kind: PhaseKind;
  name: string;
  starts_on: string;
  programme_id: string | null;
  nutrition_plan_id: string | null;
  checkin_module: string | null;
  note: string | null;
  auto_switch: boolean;
  switched_at: string | null;
  /** Set length in weeks (0091). Only used for the last phase: any other phase ends where the next starts. */
  length_weeks?: number | null;
};

export type Milestone = {
  id: string;
  client_id: string;
  title: string;
  due_on: string | null;
  target_kg: number | null;
  start_kg: number | null;
  done_at: string | null;
};

export type PhaseSpan = Phase & {
  ends_on: string | null; // the day before the next phase starts; for the last one, from its set length (null when open-ended)
  state: "past" | "now" | "next";
  weeks: number | null; // whole length in weeks (rounded up); null when open-ended
  week: number | null; // which week they're in, for the current phase
  progress: number | null; // 0..1 through the current phase
};

/** Where the phase after this one would start: the day after it ends, or after its usual length when open-ended. */
export function followOn(p: Pick<Phase, "kind" | "starts_on" | "length_weeks">) {
  return addDays(p.starts_on, (p.length_weeks || kindWeeks(p.kind)) * 7);
}

const dayNum = (d: string) => Math.round(Date.parse(`${d}T12:00:00Z`) / 86_400_000);
export const daysBetween = (a: string, b: string) => dayNum(b) - dayNum(a);

/** Phases in date order with end dates, where today sits, and how far through. */
export function timeline(phases: Phase[], today: string): PhaseSpan[] {
  const sorted = [...phases].sort((a, b) => (a.starts_on === b.starts_on ? 0 : a.starts_on < b.starts_on ? -1 : 1));
  return sorted.map((p, i) => {
    const next = sorted[i + 1];
    const ends_on = next ? addDays(next.starts_on, -1) : p.length_weeks ? addDays(p.starts_on, p.length_weeks * 7 - 1) : null;
    const len = ends_on ? daysBetween(p.starts_on, ends_on) + 1 : null;
    const state: PhaseSpan["state"] = p.starts_on > today ? "next" : ends_on && ends_on < today ? "past" : "now";
    const into = daysBetween(p.starts_on, today);
    return {
      ...p,
      ends_on,
      state,
      weeks: len ? Math.max(1, Math.ceil(len / 7)) : null,
      week: state === "now" ? Math.floor(into / 7) + 1 : null,
      progress: state === "now" && len ? Math.min(1, (into + 1) / len) : null,
    };
  });
}

export const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const fmtWeekday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
export const weeksText = (n: number) => plural(n, "week");

/** "2 Jun to 1 Feb · 35 weeks", "From 15 Jun". */
export function spanText(p: PhaseSpan) {
  if (!p.ends_on) return `From ${fmtDay(p.starts_on)}`;
  if (p.ends_on === p.starts_on) return fmtWeekday(p.starts_on);
  return `${fmtDay(p.starts_on)} to ${fmtDay(p.ends_on)} · ${weeksText(p.weeks!)}`;
}

/** Where a weight target stands, from the latest weigh-in. */
export function targetText(m: Milestone, latestKg: number | null) {
  if (m.target_kg == null || latestKg == null) return null;
  const down = m.start_kg != null ? m.start_kg > m.target_kg : latestKg > m.target_kg;
  const gap = Math.round((down ? latestKg - m.target_kg : m.target_kg - latestKg) * 10) / 10;
  if (gap <= 0) return `Now ${latestKg} kg · target reached`;
  return `Now ${latestKg} kg · ${gap} kg to go`;
}

/** Milestones in order: undone with a date first (soonest first), then undone without, then done. */
export function sortMilestones(ms: Milestone[]) {
  const rank = (m: Milestone) => (m.done_at ? 2 : m.due_on ? 0 : 1);
  return [...ms].sort((a, b) => rank(a) - rank(b) || (a.due_on ?? "").localeCompare(b.due_on ?? "") || (b.done_at ?? "").localeCompare(a.done_at ?? ""));
}

export function daysToGo(date: string, today: string) {
  const n = daysBetween(today, date);
  return n > 1 ? `${n} days to go` : n === 1 ? "Tomorrow" : n === 0 ? "Today" : null;
}
