// Turning what a client logged into meals for their plan (Diary > Use as a meal plan, and From their diary in the plan builder).
// Only reads the diary: the client's log is never changed.

import { swapMacro, toUnits, unitGrams, zero, type Food, type PlanItem, type Totals } from "./nutrition";

/** A food_logs row, as much of it as we need. */
export type LoggedRow = { log_date: string; meal: string; food_id: string | null; name: string; grams: number; kcal: number; eating_out: boolean };

/** Logged but not usable in a plan: eaten out (an estimate), or the food is no longer in the library. */
export type LeftOut = { name: string; kcal: number; out: boolean };

/** One meal on one day, as logged. */
export type LoggedMeal = { date: string; meal: string; items: PlanItem[]; leftOut: LeftOut[] };

/** Logged rows grouped into meals, in the order given. The same food logged twice in a meal is added together. */
export function loggedMeals(rows: LoggedRow[], usable: (foodId: string) => boolean): LoggedMeal[] {
  const out = new Map<string, LoggedMeal>();
  for (const r of rows) {
    const key = `${r.log_date}|${r.meal}`;
    const m = out.get(key) ?? { date: r.log_date, meal: r.meal, items: [], leftOut: [] };
    out.set(key, m);
    if (r.eating_out || !r.food_id || !usable(r.food_id)) {
      m.leftOut.push({ name: r.name, kcal: Math.round(Number(r.kcal)), out: r.eating_out });
      continue;
    }
    const same = m.items.find((x) => x.food_id === r.food_id);
    const grams = Math.min(5000, Math.max(1, Math.round(((same?.grams ?? 0) + Number(r.grams)) * 10) / 10));
    if (same) same.grams = grams;
    else m.items.push({ food_id: r.food_id, grams });
  }
  return [...out.values()];
}

export const sameMeal = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Which logged meal a plan meal looks to have come from: the one sharing most of its foods (at least half).
 * On a tie, `prefer` (the day the plan was made from) wins, then the latest.
 */
export function sourceOf(items: PlanItem[], logged: LoggedMeal[], prefer?: string | null): LoggedMeal | null {
  if (!items.length) return logged.find((l) => l.date === prefer) ?? null;
  const has = new Set(items.map((i) => i.food_id));
  let best: LoggedMeal | null = null;
  let bestScore = 0.5;
  for (const l of [...logged].sort((a, b) => (a.date === prefer ? -1 : b.date === prefer ? 1 : b.date.localeCompare(a.date)))) {
    const shared = l.items.filter((i) => has.has(i.food_id)).length;
    const score = shared / Math.max(1, l.items.length, has.size);
    if (score > bestScore || (!best && score >= 0.5)) {
      best = l;
      bestScore = score;
    }
  }
  return best;
}

export type MacroTarget = { protein_g: number; carbs_g: number; fat_g: number };

/** A day type's protein, carbs and fat, or null when they aren't all set (nothing to match to). */
export const macroTarget = (d: { protein_g: number | null; carbs_g: number | null; fat_g: number | null }): MacroTarget | null =>
  d.protein_g && d.carbs_g && d.fat_g ? { protein_g: d.protein_g, carbs_g: d.carbs_g, fat_g: d.fat_g } : null;

const MACROS = ["protein_g", "carbs_g", "fat_g"] as const;

/** The macro a food is changed for. Veg, sauces and drinks are left as they are. */
function lever(f: Food | undefined) {
  if (!f || f.food_group === "veg" || f.food_group === "sauce" || f.food_group === "drink") return null;
  if (!f.food_group && Number(f.kcal) < 45) return null;
  return swapMacro(f);
}

/**
 * Same foods, new grams, so the day's meals land as close as they can to the target.
 * All the protein foods move together, then the carbs, then the fats, so no single food does all the work.
 * Each stays between 0.4 and 2 times where it started. Counted foods come out as whole units.
 * `fixed` is what the rest of the day already gives.
 */
export function matchDay(meals: PlanItem[][], target: MacroTarget, byId: Map<string, Food>, fixed: Totals = zero()): PlanItem[][] {
  const rows = meals.flatMap((items, mi) => items.map((it, ii) => ({ mi, ii, start: it.grams, grams: it.grams, food: byId.get(it.food_id), macro: lever(byId.get(it.food_id)) })));
  const gives = (r: (typeof rows)[number], k: (typeof MACROS)[number]) => (Number(r.food?.[k] ?? 0) * r.grams) / 100;
  for (let round = 0; round < 40; round++) {
    for (const k of MACROS) {
      const mine = rows.filter((r) => r.macro === k);
      const from = mine.reduce((a, r) => a + gives(r, k), 0);
      if (from <= 0) continue;
      const others = fixed[k] + rows.reduce((a, r) => (r.macro === k ? a : a + gives(r, k)), 0);
      const by = Math.max(0.05, (target[k] - others) / from);
      for (const r of mine) r.grams = Math.min(r.start * 2, Math.max(r.start * 0.4, r.grams * by));
    }
  }
  const tidy = (r: (typeof rows)[number]) => {
    if (!r.macro || !r.food) return r.start;
    if (unitGrams(r.food)) return toUnits(r.food, r.grams);
    // Oils and nut butters to the gram, the rest to the nearest 5 g.
    const step = r.macro === "fat_g" || r.grams < 20 ? 1 : 5;
    return Math.max(1, Math.round(r.grams / step) * step);
  };
  const out = meals.map((items) => items.map((it) => ({ ...it })));
  for (const r of rows) out[r.mi][r.ii].grams = tidy(r);
  return out;
}
