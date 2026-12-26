// Self-guided clients' own workouts and meal days: Adam's limits (1 Dec 2026).
// Shared by the builders on the phone and the server actions that save them.

export const SETS = {
  /** Most working sets in one workout. Abs sets don't count. */
  max: 15,
  /** What Adam's sessions usually come to. */
  typical: 12,
  /** New exercise defaults. */
  sets: 3,
  repsMin: 8,
  repsMax: 12,
  rest: 90,
};

const ABS_NAME = /crunch|leg raise|knee raise|sit-?up|ab wheel|toes to bar|v-up|woodchop/i;

/** Abs are for looks and finish a session; they don't count towards the working-set limit. */
export const isAbs = (e: { name: string; muscle?: string | null }) => e.muscle === "Core" || ABS_NAME.test(e.name);

export function workingSets(list: { name: string; muscle?: string | null; work_sets: number }[]) {
  return list.reduce((a, e) => a + (isAbs(e) ? 0 : e.work_sets), 0);
}

/** Trims a session to a working-set cap (abs don't count), taking from the biggest exercises first. Changes `list` in place. */
export function capSets(list: { exercise_id: string; work_sets: number }[], byId: Map<string, { name: string; muscle: string }>, max = SETS.max) {
  const named = () => list.map((e) => ({ name: byId.get(e.exercise_id)?.name ?? "", muscle: byId.get(e.exercise_id)?.muscle ?? null, work_sets: e.work_sets }));
  while (workingSets(named()) > max) {
    let at = -1;
    list.forEach((e, i) => {
      const ex = byId.get(e.exercise_id);
      if (e.work_sets > 1 && !(ex && isAbs(ex)) && (at < 0 || e.work_sets >= list[at].work_sets)) at = i;
    });
    if (at < 0) break;
    list[at].work_sets -= 1;
  }
}

export const LB_PER_KG = 2.20462;

export const FOOD = {
  /** Protein a day, grams per pound of bodyweight. The top end is for a high-protein plan. */
  proteinPerLb: { min: 0.8, max: 1.4 },
  /** Fat never goes below this, grams per kg of bodyweight. */
  fatPerKgMin: 0.5,
};

export function proteinRange(kg: number) {
  const lb = kg * LB_PER_KG;
  return { min: Math.round(lb * FOOD.proteinPerLb.min), max: Math.round(lb * FOOD.proteinPerLb.max) };
}

export const fatFloor = (kg: number) => Math.round(kg * FOOD.fatPerKgMin);

export type Totals = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

/** Plain-English checks on a day the client has built, against their targets and Adam's limits. */
export function dayChecks(
  day: Totals,
  target: Partial<Totals>,
  kg: number | null,
  meals: { name: string; totals: Totals }[],
): { level: "warn" | "tip"; text: string }[] {
  const out: { level: "warn" | "tip"; text: string }[] = [];
  const round = (n: number) => Math.round(n).toLocaleString("en-GB");
  if (target.kcal) {
    const diff = day.kcal - target.kcal;
    if (Math.abs(diff) > 100) out.push({ level: "warn", text: diff > 0 ? `${round(diff)} kcal over your target. Trim a carb or fat food.` : `${round(-diff)} kcal under your target. Add a little more food.` });
  }
  if (kg) {
    const p = proteinRange(kg);
    if (day.protein_g < p.min) out.push({ level: "warn", text: `Protein is ${round(day.protein_g)}g. Aim for at least ${p.min}g for your bodyweight.` });
    else if (day.protein_g > p.max) out.push({ level: "warn", text: `Protein is ${round(day.protein_g)}g, more than you need. Up to ${p.max}g is plenty.` });
    const f = fatFloor(kg);
    if (day.fat_g < f) out.push({ level: "warn", text: `Fat is ${round(day.fat_g)}g. Keep it at ${f}g or more for your hormones and health.` });
  } else if (target.protein_g && day.protein_g < target.protein_g - 15) {
    out.push({ level: "warn", text: `Protein is ${round(day.protein_g)}g. Aim for about ${target.protein_g}g.` });
  }
  // Carbs round training: the carbiest meals should be the ones either side of a workout.
  const carby = meals.filter((m) => m.totals.kcal > 0 && (4 * m.totals.carbs_g) / m.totals.kcal >= 0.45);
  if (meals.length >= 3 && carby.length > 2) out.push({ level: "tip", text: "Put most of your carbs in the meals before and after training, and go a bit higher fat and lower carb in the others." });
  const last = meals[meals.length - 1];
  const bedtime = last && /bed|supper|evening snack/i.test(last.name);
  if (meals.length && !bedtime) out.push({ level: "tip", text: "If dinner is early, add a small slow-release protein meal before bed, like Greek yoghurt or cottage cheese." });
  return out;
}
