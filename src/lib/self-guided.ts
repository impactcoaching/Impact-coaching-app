// The self-guided tier: price, and the fortnightly calorie, steps and cardio rules Adam signed off (30 Nov 2026).
// Everything here is plain rules with Adam's numbers. No AI decides anything, and water and sodium are never touched.
// The rules doc: https://claude.ai/artifact/AygNuWCyH2DGwNTZALTTNb
import { addDays } from "@/lib/nutrition";

export const SELF_GUIDED = {
  name: "Self-guided",
  monthly: 29,
  freeDays: 7,
  includes: [
    "A training programme written by me, matched to your goal and your gym",
    "Calories, steps and cardio that adjust as you progress",
    "The full workout tracker, food diary, barcode scanner and weekly menus",
    "A fortnightly check-in that updates your targets straight away",
  ],
  excludes: "No check-in replies or messages from me. If you'd like me in your corner, that's Lifestyle or Prep coaching.",
} as const;

/** Adam's numbers. Change them here and the rules follow. */
export const RULES = {
  reviewEveryDays: 14,
  changePct: 5,
  roundTo: 25,
  minWeighIns: 8,
  minFoodDays: 10,
  overTargetPct: 10,
  bigJumpKg: 1.5,
  fatLoss: { low: 0.5, high: 1.25 },
  muscle: { low: 0.1, high: 0.35 },
  maintain: { band: 0.25 },
  floors: { female: 1300, male: 1600 },
  maxCutPct: 25,
  maxAddPct: 20,
  breakAfterWeeks: 12,
  breakAfterCuts: 3,
  breakDays: 14,
  steps: { step: 2000, cap: 12000 },
  cardio: { step: 30, maxExtra: 150 },
  hitTargetPct: 85,
  lowEnergy: 4,
  highHunger: 8,
  warnEnergy: 2,
  warnLossPct: 2,
  graceDays: 7,
} as const;

export type Goal = "fat_loss" | "muscle" | "maintain";
export type Lever = "steps" | "kcal" | "cardio";
export type Trend = "up" | "down" | "holding";
export type Targets = { kcal: number; steps: number; cardio: number };

export type ReviewInput = {
  goal: Goal;
  sex: "female" | "male";
  /** Weekly weight change as % of body weight (negative = losing), or null when there aren't enough weigh-ins. */
  weeklyPct: number | null;
  /** The same for the week before, used in a cycle week. */
  priorWeeklyPct: number | null;
  /** kg between the two 7-day averages (positive = up). */
  weekJumpKg: number | null;
  weighIns: number;
  foodDays: number;
  avgKcal: number | null;
  /** Waist change in cm since the last check-in with a waist (negative = down). */
  waistCm: number | null;
  strength: Trend;
  energy: number | null;
  hunger: number | null;
  /** Energy scores from the last two check-ins, newest first. */
  energyLast2: (number | null)[];
  stepsAvg: number | null;
  cardioWeekAvg: number | null;
  holiday: boolean;
  unwell: boolean;
  cycleWeek: boolean;
  /** Days since the last review that changed something, or null. */
  lastChangeDays: number | null;
  current: Targets;
  start: Targets;
  bmr: number | null;
  maintenanceKcal: number | null;
  nextCut: number;
  cutsInRow: number;
  weeksInBlock: number;
  onBreak: boolean;
};

export type ReviewResult = {
  outcome: "change" | "no_change" | "hold" | "break";
  rule: string;
  lever: Lever | null;
  after: Targets;
  message: string;
  flag: string | null;
  offerBreak: boolean;
  nextCut: number;
  cutsInRow: number;
};

const CUT_ORDER: Lever[] = ["steps", "kcal", "cardio"];
const round = (n: number, to: number = RULES.roundTo) => Math.round(n / to) * to;
const fmt = (n: number) => n.toLocaleString("en-GB");

export function kcalFloor(i: Pick<ReviewInput, "sex" | "bmr" | "start">) {
  const sexFloor = RULES.floors[i.sex];
  const startFloor = i.start.kcal * (1 - RULES.maxCutPct / 100);
  return Math.ceil(Math.max(sexFloor, i.bmr ?? 0, startFloor) / RULES.roundTo) * RULES.roundTo;
}
export const kcalCeiling = (i: Pick<ReviewInput, "start">) => Math.floor((i.start.kcal * (1 + RULES.maxAddPct / 100)) / RULES.roundTo) * RULES.roundTo;

type Step = { lever: Lever; after: Targets; line: string } | { blocked: string } | null;

/** Try one lever for a cut. null = that lever is at its limit, so try the next. */
function cutWith(lever: Lever, i: ReviewInput): Step {
  const c = i.current;
  if (lever === "steps") {
    if (c.steps >= RULES.steps.cap) return null;
    if (i.stepsAvg == null || i.stepsAvg < (c.steps * RULES.hitTargetPct) / 100)
      return { blocked: `You've been averaging ${i.stepsAvg == null ? "no logged" : fmt(Math.round(i.stepsAvg))} steps against a target of ${fmt(c.steps)}. Let's get that target hit first, then we'll move things on.` };
    const steps = Math.min(RULES.steps.cap, c.steps + RULES.steps.step);
    return { lever, after: { ...c, steps }, line: `You've been smashing your steps, so we're nudging them from ${fmt(c.steps)} to ${fmt(steps)} a day. Food stays the same.` };
  }
  if (lever === "kcal") {
    const floor = kcalFloor(i);
    if (c.kcal <= floor) return null;
    const kcal = Math.max(floor, round(c.kcal * (1 - RULES.changePct / 100)));
    return { lever, after: { ...c, kcal }, line: `Calories go from ${fmt(c.kcal)} to ${fmt(kcal)}. Protein stays the same.` };
  }
  if (c.cardio - i.start.cardio >= RULES.cardio.maxExtra) return null;
  if (c.cardio > 0 && (i.cardioWeekAvg ?? 0) < (c.cardio * RULES.hitTargetPct) / 100)
    return { blocked: `You've been doing about ${Math.round(i.cardioWeekAvg ?? 0)} minutes of cardio a week against a target of ${c.cardio}. Let's get that target hit first, then we'll move things on.` };
  const cardio = Math.min(i.start.cardio + RULES.cardio.maxExtra, c.cardio + RULES.cardio.step);
  return { lever, after: { ...c, cardio }, line: `We're adding ${cardio - c.cardio} minutes of easy cardio a week, so ${cardio} in total. A walk, bike or cross trainer all count. Food stays the same.` };
}

/** An add: take back extra cardio, then extra steps, then add calories. Muscle and maintain goals move calories only. */
function addWith(i: ReviewInput): Step {
  const c = i.current;
  if (i.goal === "fat_loss") {
    if (c.cardio > i.start.cardio) {
      const cardio = Math.max(i.start.cardio, c.cardio - RULES.cardio.step);
      return { lever: "cardio", after: { ...c, cardio }, line: `We're taking cardio back to ${cardio} minutes a week. Food stays the same.` };
    }
    if (c.steps > i.start.steps) {
      const steps = Math.max(i.start.steps, c.steps - RULES.steps.step);
      return { lever: "steps", after: { ...c, steps }, line: `We're easing your steps back to ${fmt(steps)} a day. Food stays the same.` };
    }
  }
  const ceiling = kcalCeiling(i);
  if (c.kcal >= ceiling) return null;
  const kcal = Math.min(ceiling, round(c.kcal * (1 + RULES.changePct / 100)));
  return { lever: "kcal", after: { ...c, kcal }, line: `We're adding a bit back: ${fmt(c.kcal)} to ${fmt(kcal)} calories a day.` };
}

function cut(i: ReviewInput, why: string, rule: string): ReviewResult {
  for (let k = 0; k < (i.goal === "fat_loss" ? 3 : 1); k++) {
    const lever = i.goal === "fat_loss" ? CUT_ORDER[(i.nextCut + k) % 3] : "kcal";
    const s = cutWith(lever, i);
    if (s == null) continue;
    if ("blocked" in s) return base(i, "no_change", `${rule}: target not hit`, s.blocked);
    const cutsInRow = i.cutsInRow + 1;
    const offerBreak = i.goal === "fat_loss" && cutsInRow >= RULES.breakAfterCuts;
    return {
      ...base(i, "change", rule, `${why} ${s.line}`),
      lever: s.lever,
      after: s.after,
      offerBreak,
      nextCut: i.goal === "fat_loss" ? (CUT_ORDER.indexOf(s.lever) + 1) % 3 : i.nextCut,
      cutsInRow,
    };
  }
  return {
    ...base(i, "no_change", "at a floor", "You're at the lowest we'd go on your own. Let's hold here and take 2 weeks at maintenance. If you'd like someone in your corner, coaching might be the next step."),
    offerBreak: true,
    flag: "At the lowest limits",
  };
}

function add(i: ReviewInput, why: string, rule: string): ReviewResult {
  const s = addWith(i);
  if (s == null || "blocked" in s) return base(i, "no_change", `${rule}: at the top limit`, `${why} You're already at the most we'd add on your own, so we'll hold here.`);
  return { ...base(i, "change", rule, `${why} ${s.line}`), lever: s.lever, after: s.after, cutsInRow: 0 };
}

function base(i: ReviewInput, outcome: ReviewResult["outcome"], rule: string, message: string): ReviewResult {
  return { outcome, rule, lever: null, after: i.current, message, flag: null, offerBreak: false, nextCut: i.nextCut, cutsInRow: i.cutsInRow };
}

/** The fortnightly review. Safety checks first, then the rules for their goal. Anything no rule covers means no change. */
export function review(i: ReviewInput): ReviewResult {
  // ----- safety checks -----
  if (i.onBreak) return base(i, "hold", "on a break", "You're on a maintenance fortnight, so nothing changes this time. Enjoy the extra food.");
  if (i.weighIns < RULES.minWeighIns || i.foodDays < RULES.minFoodDays)
    return base(i, "hold", "not enough data", `Only ${i.weighIns} weigh-in${i.weighIns === 1 ? "" : "s"} and ${i.foodDays} day${i.foodDays === 1 ? "" : "s"} of food logged this fortnight, so I can't judge it fairly. Aim for most mornings and log your food as you go, and we'll look again in 2 weeks.`);
  if (i.holiday) return base(i, "hold", "holiday", "You've been away, so we'll leave everything as it is. Enjoy it, and we'll pick up next time.");
  if (i.unwell) return base(i, "hold", "unwell", "Sorry you've been under the weather. Rest up. No change this time.");
  if (i.lastChangeDays != null && i.lastChangeDays < RULES.reviewEveryDays + 7)
    return base(i, "hold", "wait period", "We changed your targets last time, so we'll give them the full 2 weeks before changing anything else.");
  if (i.avgKcal != null && i.avgKcal > (i.current.kcal * (100 + RULES.overTargetPct)) / 100)
    return base(i, "hold", "over target", `You've been averaging about ${fmt(round(i.avgKcal))} calories against a target of ${fmt(i.current.kcal)}. Let's hit the current target first before we change it.`);

  let w = i.weeklyPct;
  let cycleNote = "";
  if (i.cycleWeek) {
    w = i.priorWeeklyPct;
    cycleNote = "Weight can go up before and at the start of a period, so we've gone on the earlier week's trend. ";
  } else if (i.weekJumpKg != null && i.weekJumpKg > RULES.bigJumpKg) {
    return base(i, "hold", "big jump", "Weight's jumped this week, which is almost always water or a heavy meal rather than fat. We'll wait another 2 weeks before changing anything.");
  }
  if (w == null) return base(i, "hold", "not enough data", "There aren't quite enough weigh-ins to see your trend yet. Aim for most mornings and we'll look again in 2 weeks.");

  // ----- warning signs -----
  const veryLow = i.energyLast2.length >= 2 && i.energyLast2.every((e) => e != null && e <= RULES.warnEnergy);
  if (veryLow || -w > RULES.warnLossPct) {
    return {
      ...base(i, "break", "warning signs", `${veryLow ? "Your energy has been very low two check-ins running" : "You're losing weight very quickly"}, so we're taking you to maintenance calories for 2 weeks. If you feel unwell, please speak to your GP.`),
      flag: veryLow ? "Very low energy twice running" : "Losing over 2% a week",
    };
  }

  const loss = -w;
  const lowScores = (i.energy != null && i.energy <= RULES.lowEnergy) || (i.hunger != null && i.hunger >= RULES.highHunger);
  const strong = i.strength !== "down";
  const waistDown = i.waistCm != null && i.waistCm <= -1;
  const waistUp1 = i.waistCm != null && i.waistCm >= 1;
  const waistUpAny = i.waistCm != null && i.waistCm >= 0.5;
  const pct = (n: number) => `${Math.abs(n).toFixed(1)}%`;
  let r: ReviewResult;

  if (i.goal === "fat_loss") {
    const L = RULES.fatLoss;
    if (loss > L.high && i.strength === "down") r = add(i, `You're dropping ${pct(w)} a week and your lifts have dipped. Slow and steady keeps the muscle.`, "fat loss 1");
    else if (loss > L.high && lowScores) r = add(i, `You're dropping ${pct(w)} a week and you're running low on energy or very hungry.`, "fat loss 2");
    else if (loss > L.high) r = base(i, "no_change", "fat loss 3", `You're dropping ${pct(w)} a week, which is quicker than we'd like, but your lifts and energy are holding up. Same targets for now, and keep an eye on how you feel.`);
    else if (loss >= L.low) r = base(i, "no_change", "fat loss 4", `Nice steady fortnight. You're down ${pct(w)} a week${i.strength === "up" ? " and your lifts are still climbing" : ""}. Same targets for the next 2 weeks.`);
    else if (w <= 0.1 && waistDown && strong) r = base(i, "no_change", "fat loss 5", `The scale's barely moved but your waist is down ${Math.abs(i.waistCm!).toFixed(1)} cm${i.strength === "up" ? " and you're lifting more" : ""}. That's fat off and muscle on. No change needed.`);
    else if (w <= 0.1 && !waistDown && strong && !lowScores) r = cut(i, "Weight and waist have held steady for 2 weeks and your strength's solid, so it's time to move things on.", "fat loss 6");
    else if (w <= 0.1 && !waistDown && i.strength === "down" && i.energy != null && i.energy <= RULES.lowEnergy)
      r = { ...base(i, "no_change", "fat loss 7", "Things have stalled, your lifts have dipped and your energy's low. Rather than cut more, I'd take 2 weeks at maintenance to recharge."), offerBreak: true };
    else if (w > 0.1 && waistUpAny) r = cut(i, "Weight and waist have crept up over the fortnight, so we'll tighten things a touch.", "fat loss 8");
    else r = base(i, "no_change", "no rule", "Mixed signals this fortnight, so we'll keep things as they are and look again in 2 weeks.");
    if (r.outcome !== "change" && !r.offerBreak && i.weeksInBlock >= RULES.breakAfterWeeks) r = { ...r, offerBreak: true };
  } else if (i.goal === "muscle") {
    const M = RULES.muscle;
    const g = w;
    if (g > M.high && waistUp1) r = cut(i, `You're gaining ${pct(g)} a week and your waist is up, which is a bit quick.`, "muscle 1");
    else if (g > M.high && i.strength === "up") r = base(i, "no_change", "muscle 2", `You're gaining ${pct(g)} a week, your waist is steady and your lifts are going up. Keep doing what you're doing.`);
    else if (g >= M.low && g <= M.high && i.waistCm != null && i.waistCm >= 2 && i.strength === "holding") r = cut(i, "Your waist has gone up 2 cm or more while your lifts have held, so we'll trim calories a touch.", "muscle 3");
    else if (g >= M.low && g <= M.high) r = base(i, "no_change", "muscle 4", `Spot on. You're gaining ${pct(g)} a week, right where we want it. Same targets for the next 2 weeks.`);
    else if (g < M.low && i.strength !== "up") r = add(i, "Weight's not really moving and your lifts have levelled off, so you need a bit more fuel to grow.", "muscle 5");
    else if (g < M.low && waistDown && i.strength === "up") r = base(i, "no_change", "muscle 6", "The scale's steady, your waist is down and you're lifting more. That's a recomp. No change needed.");
    else r = base(i, "no_change", "no rule", "Mixed signals this fortnight, so we'll keep things as they are and look again in 2 weeks.");
  } else {
    const band = RULES.maintain.band;
    if (w < -band && lowScores) r = add(i, `You're dropping ${pct(w)} a week and running low on energy or very hungry, so we'll add a bit back.`, "maintain 1");
    else if (w > band && waistUp1) r = cut(i, `Weight's up ${pct(w)} a week and your waist has crept up, so we'll trim calories a touch.`, "maintain 2");
    else r = base(i, "no_change", "maintain 3", "Weight's steady and you're feeling good. Same targets for the next 2 weeks.");
  }
  return cycleNote ? { ...r, message: cycleNote + r.message } : r;
}

/** When the next review is due, as a date in their time zone. */
export function nextReviewOn(startedAt: string | null, lastReviewAt: string | null, today: string) {
  const from = lastReviewAt ?? startedAt;
  if (!from) return today;
  const days = Math.ceil((+new Date(from) + RULES.reviewEveryDays * 86_400_000 - Date.now()) / 86_400_000);
  return addDays(today, Math.max(0, days));
}

/**
 * The next check-in. Adam (1 Dec 2026): one at the end of week 1, then every 2 weeks. Week 1 doesn't change calories,
 * steps or cardio (a week of weigh-ins is mostly water); it's for "anything you'd like to change" about the plan.
 */
export function nextCheckinOn(startedAt: string | null, lastReviewAt: string | null, lastCheckinAt: string | null, today: string) {
  const review = nextReviewOn(startedAt, lastReviewAt, today);
  if (!startedAt || lastReviewAt) return { on: review, week1: false };
  const checkedIn = !!lastCheckinAt && +new Date(lastCheckinAt) >= +new Date(startedAt) + 5 * 86_400_000;
  if (checkedIn) return { on: review, week1: false };
  const days = Math.ceil((+new Date(startedAt) + 7 * 86_400_000 - Date.now()) / 86_400_000);
  return { on: addDays(today, Math.max(0, days)), week1: true };
}

// ---------- reading the data ----------

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Weekly change from two 7-day averages: days [0, 6] against [7, 13] back from `end`. */
export function weeklyChange(weights: { date: string; kg: number }[], end: string, addDays: (d: string, n: number) => string, offset = 0) {
  const inRange = (from: number, to: number) => weights.filter((w) => w.date <= addDays(end, -from) && w.date >= addDays(end, -to)).map((w) => w.kg);
  const recent = mean(inRange(offset, offset + 6));
  const prior = mean(inRange(offset + 7, offset + 13));
  if (recent == null || prior == null) return { pct: null, kg: null };
  return { pct: ((recent - prior) / prior) * 100, kg: recent - prior };
}

/** Estimated one-rep max (Epley). */
export const e1rm = (kg: number, reps: number) => kg * (1 + reps / 30);

/** Strength trend on their 3 most-logged lifts: up or down when 2 or more of them moved more than 2.5%. */
export function strengthTrend(sets: { name: string; kg: number; reps: number; date: string }[], split: string): Trend {
  const counts = new Map<string, number>();
  sets.forEach((s) => counts.set(s.name, (counts.get(s.name) ?? 0) + 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
  let up = 0;
  let down = 0;
  for (const name of top) {
    const best = (recent: boolean) => Math.max(0, ...sets.filter((s) => s.name === name && (s.date >= split) === recent).map((s) => e1rm(s.kg, s.reps)));
    const now = best(true);
    const before = best(false);
    if (!now || !before) continue;
    const change = ((now - before) / before) * 100;
    if (change > 2.5) up++;
    else if (change < -2.5) down++;
  }
  return up >= 2 ? "up" : down >= 2 ? "down" : "holding";
}

/** The subscription lets them add new things: trialing or active, or within 7 days of a failed payment. */
export function subscriptionOk(s: { status: string; past_due_since?: string | null } | null | undefined, now = Date.now()) {
  if (!s) return false;
  if (s.status === "trialing" || s.status === "active") return true;
  if ((s.status === "past_due" || s.status === "unpaid") && s.past_due_since) return now - +new Date(s.past_due_since) < RULES.graceDays * 86_400_000;
  return false;
}

export const SUB_LABEL: Record<string, string> = {
  none: "Card not added",
  incomplete: "Payment not finished",
  incomplete_expired: "Payment not finished",
  trialing: "Free days",
  active: "Paying",
  past_due: "Payment failed",
  unpaid: "Payment failed",
  canceled: "Cancelled",
  paused: "Paused",
};

/** A moment in time as a date in their time zone. */
export function dateIn(ts: number, tz: string | null) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

/**
 * The day their check-in fell due, even if that was a while ago (nextCheckinOn moves an overdue one to today).
 * For the reminder emails: one on the day, one 3 days later.
 */
export function checkinDueDate(startedAt: string, lastReviewAt: string | null, lastCheckinAt: string | null, tz: string | null) {
  const start = +new Date(startedAt);
  // Week 1 skipped altogether: by 2 weeks in, it's the first fortnightly review that's due.
  const week1 = !lastReviewAt && !(lastCheckinAt && +new Date(lastCheckinAt) >= start + 5 * 86_400_000) && Date.now() < start + RULES.reviewEveryDays * 86_400_000;
  const from = week1 ? start : lastReviewAt ? +new Date(lastReviewAt) : start;
  return { due: dateIn(from + (week1 ? 7 : RULES.reviewEveryDays) * 86_400_000, tz), week1 };
}

export type Streak = { dots: boolean[]; week: number; inRow: number; fortnight: number; last: string | null };

/** Days logged: the last 7 as dots (oldest first), how many in a row up to today (or yesterday), and this fortnight's count. */
export function streak(dates: string[], today: string): Streak {
  const have = new Set(dates);
  const dots = Array.from({ length: 7 }, (_, i) => have.has(addDays(today, i - 6)));
  let d = have.has(today) ? today : addDays(today, -1);
  let inRow = 0;
  while (have.has(d)) {
    inRow++;
    d = addDays(d, -1);
  }
  const from = addDays(today, -13);
  const fortnight = [...have].filter((x) => x >= from && x <= today).length;
  const last = [...have].filter((x) => x <= today).sort().pop() ?? null;
  return { dots, week: dots.filter(Boolean).length, inRow, fortnight, last };
}
