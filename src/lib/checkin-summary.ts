// The client's week at a glance, shown the moment a coached or trial client sends a check-in.
// Built from their own numbers by simple rules (no AI), so it shows straight away and can't say anything wrong.
// It never judges which way their weight should go: some clients are cutting, some are building.

import { GENERAL } from "@/lib/checkins";
import { weightDiffText, weightText, type WeightUnit } from "@/lib/home";

type Answers = Record<string, unknown>;

/** Short names for the 1-10 scores, and which way is better. */
const SCORES: { key: string; label: string; lowerIsBetter?: boolean }[] = [
  { key: "nutrition", label: "Nutrition" },
  { key: "energy", label: "Energy" },
  { key: "sleep_quality", label: "Sleep quality" },
  { key: "stress", label: "Stress", lowerIsBetter: true },
  { key: "hunger", label: "Hunger", lowerIsBetter: true },
  { key: "digestion", label: "Digestion" },
  { key: "mood", label: "Mood" },
];
// Keep in step with the check-in questions: only scores that are really asked.
const ASKED = new Set(GENERAL.filter((q) => q.kind === "scale").map((q) => q.key));

export type ScoreLine = { label: string; now: number; text: string; tone: "good" | "bad" | "same" };

export type WeekSummary = {
  weight: { now: string; change: string } | null;
  sessions: { done: number; planned: number | null };
  steps: { average: number; target: number | null } | null;
  /** Daily mini check-ins gathered into this one (0094). */
  dailyDays: number;
  scores: ScoreLine[];
  /** True when nothing changed since last time, so the screen can say so. */
  scoresSame: boolean;
  best: string | null;
};

export type SummaryInput = {
  weightKg: number | null;
  answers: Answers;
  previous: { weightKg: number | null; answers: Answers } | null;
  sessionsDone: number;
  /** Sessions on set days in their live programme this week, or null when no days are set. */
  sessionsPlanned: number | null;
  /** Steps logged on each day of the last 7. */
  steps: number[];
  stepTarget: number | null;
  unit: WeightUnit;
  /** Daily mini check-ins since the last check-in. */
  dailyDays?: number;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function buildWeekSummary(i: SummaryInput): WeekSummary {
  // Weight, against the last check-in that had one.
  let weight: WeekSummary["weight"] = null;
  if (i.weightKg != null) {
    const before = i.previous?.weightKg ?? null;
    const d = before == null ? null : Math.round((i.weightKg - before) * 10) / 10;
    weight = {
      now: weightText(i.weightKg, i.unit),
      change: d == null ? "your starting point" : d === 0 ? "same as last time" : `${d < 0 ? "down" : "up"} ${weightDiffText(d, i.unit)} since last time`,
    };
  }

  // Scores: what moved since last time, biggest first. First check-in: a few of today's.
  const all = SCORES.filter((s) => ASKED.has(s.key))
    .map((s) => {
      const now = num(i.answers[s.key]);
      if (now == null) return null;
      const was = i.previous ? num(i.previous.answers[s.key]) : null;
      const diff = was == null ? null : now - was;
      const better = diff == null || diff === 0 ? null : s.lowerIsBetter ? diff < 0 : diff > 0;
      return { ...s, now, diff, better };
    })
    .filter((s): s is NonNullable<typeof s> => !!s);
  const compared = all.filter((s) => s.diff != null);
  const moved = compared.filter((s) => s.diff !== 0).sort((a, b) => Math.abs(b.diff!) - Math.abs(a.diff!));
  const shown = compared.length ? moved.slice(0, 4) : all.filter((s) => ["nutrition", "energy", "mood"].includes(s.key));
  const scores: ScoreLine[] = shown.map((s) => ({
    label: s.label,
    now: s.now,
    text: s.diff == null || s.diff === 0 ? `${s.now}` : `${s.now} · ${s.diff > 0 ? "up" : "down"} ${Math.abs(s.diff)}`,
    tone: s.better == null ? "same" : s.better ? "good" : "bad",
  }));

  const loggedSteps = i.steps.filter((n) => n > 0);
  const steps = loggedSteps.length ? { average: Math.round(loggedSteps.reduce((a, b) => a + b, 0) / loggedSteps.length), target: i.stepTarget || null } : null;

  // The best bit, in order of what's most worth a pat on the back.
  let best: string | null = null;
  if (i.sessionsPlanned && i.sessionsDone >= i.sessionsPlanned) best = "Every planned session done this week.";
  else if ((i.dailyDays ?? 0) >= 7) best = "A daily check-in every day this week.";
  else if (i.stepTarget && loggedSteps.length >= 5 && loggedSteps.every((n) => n >= i.stepTarget!)) best = "Steps target hit every day you logged.";
  else {
    const top = moved.filter((s) => s.better && Math.abs(s.diff!) >= 2)[0];
    if (top) best = `${top.label} ${top.diff! > 0 ? "up" : "down"} ${Math.abs(top.diff!)} on last time.`;
  }

  return {
    weight,
    sessions: { done: i.sessionsDone, planned: i.sessionsPlanned || null },
    steps,
    dailyDays: i.dailyDays ?? 0,
    scores,
    scoresSame: compared.length > 0 && moved.length === 0,
    best,
  };
}
