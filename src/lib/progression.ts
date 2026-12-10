// Auto progression on one exercise (0090_progression.sql adds workout_exercises.progression).
//
// Two ways, both optional per exercise and set by the coach in the session builder:
// - "pct": a block of weeks at a % of the client's max, with a deload, then a re-test
//   (or +2.5 kg on the max, or stop). The week moves on each time the exercise is logged.
// - "topup": a start weight that goes up by a step when every set reaches the top of the
//   rep range, holds inside the range, and drops 5% after two sessions below it.
//
// Nothing is stored about where the client is up to. It's worked out each time by replaying
// their logged sets for this exercise since the progression was set (`since`), so editing a
// log or deleting a workout puts everything right by itself.
//
// No imports, so the client tracker, coach builder and server actions share it.

export type PctWeek = { p: number; s: number; r: number; deload?: boolean };

export type PctProgression = {
  type: "pct";
  /** Starting max (kg) for the first block. A re-test replaces it. */
  max: number;
  /** Round weights to this (kg). */
  round: number;
  /** Which block template the weeks came from (just for the chips). */
  tpl: string;
  weeks: PctWeek[];
  /** Reps missed: do the same week again, or carry on. */
  miss: "repeat" | "go";
  /** End of block: re-test week, add 2.5 kg to the max and go again, or stop for the coach. */
  end: "retest" | "add" | "stop";
  /** Coach's own weights, by "block:week" (both from 1). */
  over?: Record<string, number>;
  /** Logs from this time on count. */
  since: string;
};

export type TopProgression = {
  type: "topup";
  start: number;
  step: number;
  /** A lighter session every N sessions, 0 for none. */
  deload: number;
  since: string;
};

export type Progression = PctProgression | TopProgression;

/** The work sets of one finished workout, for this exercise. */
export type ProgSession = { at: string; sets: { w: number | null; r: number | null }[] };

/** The plan around it: sets, reps and the RIR the coach set. */
export type ProgPlan = { work_sets: number; reps_type: string; reps_min: number | null; reps_max: number | null; rir: number | null };

export type ProgStep = {
  /** 1-based, as the client and coach see it. */
  session: number;
  kg: number | null;
  reps: (number | null)[];
  result: "up" | "same" | "down" | "deload" | "repeat" | "next" | "retest";
  /** Re-test: the new max it gave. */
  max?: number;
};

export type ProgTarget = {
  kind: "normal" | "deload" | "retest" | "done";
  kg: number | null;
  sets: number;
  reps: number | null;
  /** Range bottom (top-up). */
  repsMin?: number | null;
  rir: number | null;
  /** % block: which week of how many, and which block. */
  week?: number;
  weeks?: number;
  block?: number;
  max?: number;
  /** Change from the last session's weight, when there was one. */
  change: number | null;
  /** Sessions in a row the weight hasn't gone up (repeat or same). */
  held: number;
  /** Top-up: how much it goes up by. */
  step?: number;
  history: ProgStep[];
};

export const BLOCKS: Record<string, { label: string; weeks: PctWeek[] }> = {
  lin: {
    label: "4 up + deload",
    weeks: [
      { p: 70, s: 4, r: 6 },
      { p: 75, s: 4, r: 5 },
      { p: 80, s: 4, r: 4 },
      { p: 85, s: 3, r: 3 },
      { p: 60, s: 3, r: 5, deload: true },
    ],
  },
  wave: {
    label: "3 up + deload",
    weeks: [
      { p: 72.5, s: 4, r: 5 },
      { p: 77.5, s: 4, r: 4 },
      { p: 82.5, s: 4, r: 3 },
      { p: 60, s: 3, r: 5, deload: true },
    ],
  },
  hyp: {
    label: "Hypertrophy",
    weeks: [
      { p: 65, s: 4, r: 10 },
      { p: 67.5, s: 4, r: 9 },
      { p: 70, s: 4, r: 8 },
      { p: 72.5, s: 4, r: 7 },
      { p: 55, s: 3, r: 8, deload: true },
    ],
  },
};

/** Added to the max at the end of a block when the coach picks "+2.5 kg". */
export const BLOCK_ADD = 2.5;
/** Re-test week: work up to a heavy 3 with about 1 rep left. */
export const RETEST = { reps: 3, rir: 1 };
/** Top-up deload session, as a share of the working weight. */
export const TOPUP_DELOAD = 0.7;

export const roundTo = (v: number, step: number) => {
  const s = step > 0 ? step : 0.5;
  return Math.round(Math.round(v / s) * s * 100) / 100;
};
export const kgText = (v: number) => String(Math.round(v * 100) / 100);

/** Estimated one-rep max (Epley), counting the reps left in the tank. */
export function e1rm(w: number, reps: number, rir = 0) {
  if (!(w > 0) || !(reps > 0)) return 0;
  const total = reps + Math.max(0, rir);
  return total <= 1 ? w : w * (1 + total / 30);
}

/** The RIR number the coach set ("1-2" gives 1), or null. */
export function rirOf(effortType: string, effortValue: string | null): number | null {
  if (effortType !== "RIR" || !effortValue) return null;
  const m = effortValue.match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Progression only makes sense on counted reps. */
export const canProgress = (repsType: string) => repsType === "fixed" || repsType === "range";

export function newPct(max: number, tpl = "lin", since = new Date().toISOString()): PctProgression {
  return { type: "pct", max, round: 2.5, tpl, weeks: BLOCKS[tpl]?.weeks ?? BLOCKS.lin.weeks, miss: "repeat", end: "retest", over: {}, since };
}
export function newTopup(start: number, since = new Date().toISOString()): TopProgression {
  return { type: "topup", start, step: 2.5, deload: 6, since };
}

/** Read a stored value safely: anything odd counts as no progression. */
export function readProgression(v: unknown): Progression | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const since = typeof p.since === "string" ? p.since : new Date(0).toISOString();
  if (p.type === "pct" && Number(p.max) > 0 && Array.isArray(p.weeks) && p.weeks.length) {
    const weeks = (p.weeks as PctWeek[]).filter((w) => Number(w.p) > 0 && Number(w.s) > 0 && Number(w.r) > 0).slice(0, 12);
    if (!weeks.length) return null;
    return {
      type: "pct",
      max: Number(p.max),
      round: Number(p.round) > 0 ? Number(p.round) : 2.5,
      tpl: typeof p.tpl === "string" ? p.tpl : "lin",
      weeks: weeks.map((w) => ({ p: Number(w.p), s: Number(w.s), r: Number(w.r), ...(w.deload ? { deload: true } : {}) })),
      miss: p.miss === "go" ? "go" : "repeat",
      end: p.end === "add" || p.end === "stop" ? p.end : "retest",
      over: p.over && typeof p.over === "object" ? (p.over as Record<string, number>) : {},
      since,
    };
  }
  if (p.type === "topup" && Number(p.start) > 0) {
    return { type: "topup", start: Number(p.start), step: Number(p.step) > 0 ? Number(p.step) : 2.5, deload: Number(p.deload) > 0 ? Number(p.deload) : 0, since };
  }
  return null;
}

const valid = (s: { w: number | null; r: number | null }) => s.r !== null && s.r !== undefined;
const enough = (sets: ProgSession["sets"], n: number) => sets.filter(valid).slice(0, n);

/** Weeks in a block, with the re-test week on the end when the coach chose it. */
export const blockWeeks = (p: PctProgression) => p.weeks.length + (p.end === "retest" ? 1 : 0);

/** A % week's weight: the coach's own number if typed, else max x % rounded. */
export function pctKg(p: PctProgression, max: number, block: number, week: number) {
  const own = p.over?.[`${block}:${week + 1}`];
  if (own && own > 0) return own;
  return roundTo((max * p.weeks[week].p) / 100, p.round);
}

/** Where the client is up to on this exercise, and what next time looks like. */
export function progress(p: Progression, plan: ProgPlan, sessions: ProgSession[]): ProgTarget {
  const list = sessions.filter((s) => s.at >= p.since).sort((a, b) => a.at.localeCompare(b.at));
  return p.type === "pct" ? pctProgress(p, plan, list) : topProgress(p, plan, list);
}

function pctProgress(p: PctProgression, plan: ProgPlan, list: ProgSession[]): ProgTarget {
  const n = blockWeeks(p);
  let max = p.max;
  let week = 0;
  let block = 1;
  let held = 0;
  let done = false;
  let lastKg: number | null = null;
  const history: ProgStep[] = [];
  for (const s of list) {
    if (done) break;
    if (week >= p.weeks.length) {
      // Re-test: the best set (about 1 rep left) sets the new max.
      const best = Math.max(0, ...s.sets.filter((x) => x.w && x.r).map((x) => e1rm(x.w!, x.r!, RETEST.rir)));
      if (best > 0) max = roundTo(best, p.round);
      history.push({ session: history.length + 1, kg: null, reps: s.sets.map((x) => x.r), result: "retest", max });
      week = 0;
      block++;
      held = 0;
      lastKg = null;
      continue;
    }
    const W = p.weeks[week];
    const kg = pctKg(p, max, block, week);
    const sets = enough(s.sets, W.s);
    const hit = sets.length >= W.s && sets.every((x) => (x.r ?? 0) >= W.r && (x.w === null || x.w >= kg - 0.01));
    lastKg = kg;
    if (!hit && p.miss === "repeat" && !W.deload) {
      held++;
      history.push({ session: history.length + 1, kg, reps: s.sets.map((x) => x.r), result: "repeat" });
      continue;
    }
    held = 0;
    history.push({ session: history.length + 1, kg, reps: s.sets.map((x) => x.r), result: W.deload ? "deload" : "next" });
    week++;
    if (week >= p.weeks.length && p.end !== "retest") {
      if (p.end === "add") {
        max += BLOCK_ADD;
        week = 0;
        block++;
      } else done = true;
    }
  }
  if (done) return { kind: "done", kg: null, sets: plan.work_sets, reps: plan.reps_max ?? plan.reps_min, rir: plan.rir, block, max, change: null, held: 0, history };
  if (week >= p.weeks.length)
    return { kind: "retest", kg: null, sets: 1, reps: RETEST.reps, rir: RETEST.rir, week: n, weeks: n, block, max, change: null, held: 0, history };
  const W = p.weeks[week];
  const kg = pctKg(p, max, block, week);
  return {
    kind: W.deload ? "deload" : "normal",
    kg,
    sets: W.s,
    reps: W.r,
    rir: W.deload ? Math.max(3, plan.rir ?? 3) : plan.rir,
    week: week + 1,
    weeks: n,
    block,
    max,
    change: lastKg === null ? null : Math.round((kg - lastKg) * 100) / 100,
    held,
    history,
  };
}

function topProgress(p: TopProgression, plan: ProgPlan, list: ProgSession[]): ProgTarget {
  const top = (plan.reps_type === "range" ? plan.reps_max : null) ?? plan.reps_min ?? 10;
  const bottom = plan.reps_min ?? top;
  let w = p.start;
  let below = 0;
  let held = 0;
  let count = 0;
  let lastKg: number | null = null;
  const history: ProgStep[] = [];
  const isDeload = (i: number) => p.deload > 0 && i % p.deload === 0;
  for (const s of list) {
    count++;
    if (isDeload(count)) {
      history.push({ session: count, kg: roundTo(w * TOPUP_DELOAD, p.step), reps: s.sets.map((x) => x.r), result: "deload" });
      continue;
    }
    lastKg = w;
    const sets = enough(s.sets, plan.work_sets);
    const hit = sets.length >= plan.work_sets && sets.every((x) => (x.r ?? 0) >= top && (x.w === null || x.w >= w - 0.01));
    const low = sets.some((x) => (x.r ?? 0) < bottom);
    if (hit) {
      history.push({ session: count, kg: w, reps: s.sets.map((x) => x.r), result: "up" });
      w = roundTo(w + p.step, Math.min(p.step, 2.5));
      below = 0;
      held = 0;
    } else if (low && ++below >= 2) {
      history.push({ session: count, kg: w, reps: s.sets.map((x) => x.r), result: "down" });
      w = roundTo(w * 0.95, Math.min(p.step, 2.5));
      below = 0;
      held = 0;
    } else {
      if (!low) below = 0;
      history.push({ session: count, kg: w, reps: s.sets.map((x) => x.r), result: "same" });
      held++;
    }
  }
  const deload = isDeload(count + 1);
  return {
    kind: deload ? "deload" : "normal",
    kg: deload ? roundTo(w * TOPUP_DELOAD, Math.min(p.step, 2.5)) : w,
    sets: plan.work_sets,
    reps: top,
    repsMin: bottom,
    rir: deload ? Math.max(3, plan.rir ?? 3) : plan.rir,
    change: deload || lastKg === null ? null : Math.round((w - lastKg) * 100) / 100,
    held: deload ? 0 : held,
    step: p.step,
    history,
  };
}

/** One line for the coach: "Week 3 of 6 · 97.5 kg" or "Top-up · 65 kg". */
export function coachLine(p: Progression, t: ProgTarget) {
  if (t.kind === "done") return "Block finished. Set the next one";
  if (t.kind === "retest") return "Re-test next time";
  const kg = t.kg !== null ? `${kgText(t.kg)} kg` : "";
  if (p.type === "pct") return `Week ${t.week} of ${t.weeks}${t.block && t.block > 1 ? `, block ${t.block}` : ""} · ${kg}${t.kind === "deload" ? " (deload)" : ""}`;
  return `${kg}${t.kind === "deload" ? " deload" : ""}${t.held >= 2 ? ` · same ${t.held} sessions` : t.change && t.change > 0 ? ` · up ${kgText(t.change)} kg last time` : ""}`;
}

/** Sessions in a row without the weight going up before the coach gets a nudge. */
export const HELD_FLAG = 3;
