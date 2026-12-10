// Meal plan import (10 Dec 2026 NZ): a coach brings a meal plan over from another app. The AI reads
// days, meals and foods (with the macros if the plan prints them), the server matches each food to
// the food library, the coach checks it, and it's saved as a nutrition template. Shared by the
// import page and its actions. Water and sodium are never set here: they're coach-set only.

import type { NutritionBody, TemplateDay, TemplateMeal } from "./templates";

/** Meal options a meal can have, option 1 included (0070). */
export const MAX_MEAL_OPTIONS = 5;

export type Macros = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
export type MatchFood = Macros & { id: string; name: string; brand: string | null };

/** One food line as read from the coach's plan, with the library match the server found. */
export type ImportedFood = {
  /** The line as written, e.g. "2 large eggs". */
  read: string;
  name: string;
  brand: string | null;
  /** What that amount weighs. Converted from eggs, cups, slices etc. when not written in grams. */
  grams: number;
  converted: boolean;
  /** The plan's own numbers for that amount, if it printed them. */
  totals: Macros | null;
  /**
   * matched: same food in the library. new: not in the library, made from the plan's own numbers.
   * guess: a library food to confirm. missing: nothing found and no numbers, so the coach picks one.
   */
  status: "matched" | "new" | "guess" | "missing";
  match: { id: string; name: string; kcal: number } | null;
};
export type ImportedMeal = { name: string; dish: string | null; notes: string | null; items: ImportedFood[] };
export type ImportedDay = { name: string; weekdays: number[]; notes: string | null; meals: ImportedMeal[] };
export type ImportedMealPlan = { name: string; notes: string | null; days: ImportedDay[] };

/** Several days with the same meals can become one day with options (Day 2's breakfast = breakfast option 2). */
export function canUseOptions(days: { meals: unknown[] }[]) {
  return days.length >= 2 && days.length <= MAX_MEAL_OPTIONS && days.every((d) => d.meals.length === days[0].meals.length && d.meals.length > 0);
}

// ---------- matching ----------

const key = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const STOP = new Set(["and", "with", "of", "the", "a", "in", "raw", "fresh", "plain", "natural", "style", "free", "range"]);
const words = (s: string) => key(s).split(" ").filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(es|s)$/, ""));
/** 0 to 1: how much two food names share. */
export function nameScore(a: string, b: string) {
  const x = new Set(words(a));
  const y = new Set(words(b));
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return (2 * common) / (x.size + y.size);
}
/** Same energy within 15% (or 15 kcal per 100 g for light foods like veg). */
export const closeKcal = (a: number, b: number) => Math.abs(a - b) <= Math.max(15, 0.15 * Math.max(a, b));

export const per100 = (t: Macros, grams: number): Macros | null =>
  grams > 0 ? { kcal: (t.kcal / grams) * 100, protein_g: (t.protein_g / grams) * 100, carbs_g: (t.carbs_g / grams) * 100, fat_g: (t.fat_g / grams) * 100 } : null;

/** Find the library food for one line. Foods with the plan's numbers never need checking: no match means a new food from those numbers. */
export function matchFood(line: { name: string; brand: string | null; grams: number; totals: Macros | null }, foods: MatchFood[]): Pick<ImportedFood, "status" | "match"> {
  const p = line.totals ? per100(line.totals, line.grams) : null;
  const k = key(line.name);
  const b = line.brand ? key(line.brand) : null;
  const pick = (f: MatchFood) => ({ id: f.id, name: f.brand ? `${f.name} · ${f.brand}` : f.name, kcal: Math.round(f.kcal) });
  const sameName = foods.filter((f) => key(f.name) === k && (!p || closeKcal(f.kcal, p.kcal)));
  // Same brand first, then the unbranded food, then any.
  const exact = sameName.find((f) => b && f.brand && key(f.brand) === b) ?? (b ? undefined : sameName.find((f) => !f.brand)) ?? (b ? undefined : sameName[0]);
  if (exact) return { status: "matched", match: pick(exact) };
  if (p) return { status: "new", match: null };
  let best: MatchFood | null = null;
  let score = 0;
  for (const f of foods) {
    const s = nameScore(line.name, f.name) + (b && f.brand && key(f.brand) === b ? 0.2 : 0) - (f.brand && !b ? 0.05 : 0);
    if (s > score) {
      score = s;
      best = f;
    }
  }
  if (best && score >= 0.5) return { status: "guess", match: pick(best) };
  return { status: "missing", match: null };
}

// ---------- building the template ----------

/** One food line as saved: a library food, or the plan's own numbers for a new food. */
export type SaveItem = { grams: number; food_id: string | null; own: { name: string; brand: string | null; totals: Macros } | null };
export type SaveMeal = { name: string; dish: string | null; notes: string | null; items: SaveItem[] };
export type SaveDay = { name: string; weekdays: number[]; notes: string | null; meals: SaveMeal[] };

export const ownKey = (o: { name: string; brand: string | null }) => `${key(o.name)}|${key(o.brand ?? "")}`;

/**
 * New foods from the plan's numbers, one per name and brand, per 100 g. A food used on several days
 * gets the numbers from all of them added up, so one odd line doesn't skew it.
 */
export function newFoods(days: SaveDay[]): { key: string; name: string; brand: string | null; per100: Macros }[] {
  const sum = new Map<string, { name: string; brand: string | null; grams: number; t: Macros }>();
  for (const d of days)
    for (const m of d.meals)
      for (const i of m.items) {
        if (i.food_id || !i.own || i.grams <= 0) continue;
        const k = ownKey(i.own);
        const s = sum.get(k) ?? { name: i.own.name, brand: i.own.brand, grams: 0, t: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } };
        s.grams += i.grams;
        s.t.kcal += i.own.totals.kcal;
        s.t.protein_g += i.own.totals.protein_g;
        s.t.carbs_g += i.own.totals.carbs_g;
        s.t.fat_g += i.own.totals.fat_g;
        sum.set(k, s);
      }
  return [...sum.entries()].map(([k, s]) => {
    const p = per100(s.t, s.grams)!;
    const r1 = (v: number, hi: number) => Math.min(hi, Math.max(0, Math.round(v * 10) / 10));
    let protein = r1(p.protein_g, 100);
    let carbs = r1(p.carbs_g, 100);
    let fat = r1(p.fat_g, 100);
    // Rounding in the plan can push P + C + F a touch over 100 g per 100 g: scale back.
    const over = protein + carbs + fat;
    if (over > 100) {
      protein = Math.floor((protein * 100) / over * 10) / 10;
      carbs = Math.floor((carbs * 100) / over * 10) / 10;
      fat = Math.floor((fat * 100) / over * 10) / 10;
    }
    return { key: k, name: s.name, brand: s.brand, per100: { kcal: Math.round(Math.min(950, Math.max(0, p.kcal))), protein_g: protein, carbs_g: carbs, fat_g: fat } };
  });
}

const grams1 = (g: number) => Math.min(5000, Math.max(0.1, Math.round(g * 10) / 10));

/**
 * Turn the checked plan into a template body. ids: food id for each line (new foods already made).
 * "options": every day becomes a meal option on one everyday plan. "days": one day type per day.
 */
export function mealPlanBody(
  plan: { notes: string | null; days: SaveDay[] },
  layout: "options" | "days",
  idOf: (item: SaveItem) => string,
  macrosOf: (id: string) => Macros | undefined,
): NutritionBody {
  const total = (items: { food_id: string; grams: number }[]) =>
    items.reduce(
      (t, i) => {
        const m = macrosOf(i.food_id);
        if (!m) return t;
        const f = i.grams / 100;
        return { kcal: t.kcal + m.kcal * f, protein_g: t.protein_g + m.protein_g * f, carbs_g: t.carbs_g + m.carbs_g * f, fat_g: t.fat_g + m.fat_g * f };
      },
      { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } as Macros,
    );
  const itemsOf = (m: SaveMeal) => m.items.map((i) => ({ food_id: idOf(i), grams: grams1(i.grams) }));
  const dayType = (name: string, weekdays: number[], notes: string | null, meals: TemplateMeal[], t: Macros): TemplateDay => ({
    name,
    weekdays,
    week: null,
    kcal: Math.round(t.kcal),
    protein_g: Math.round(t.protein_g),
    carbs_g: Math.round(t.carbs_g),
    fat_g: Math.round(t.fat_g),
    fibre_g: null,
    sodium_mg: null,
    water_ml: null,
    palms: null,
    fists: null,
    cupped: null,
    thumbs: null,
    notes,
    meals,
  });
  const join = (...bits: (string | null | undefined)[]) => bits.filter(Boolean).join("\n\n").slice(0, 2000) || null;

  if (layout === "options" && canUseOptions(plan.days)) {
    const [first, ...rest] = plan.days;
    const meals: TemplateMeal[] = first.meals.map((m, mi) => ({
      name: m.name,
      notes: join(m.dish ? `Option 1: ${m.dish}` : null, m.notes),
      items: itemsOf(m),
      options: rest.map((d, di) => {
        const o = d.meals[mi];
        return { name: (o.dish || `${d.name} ${o.name}`).slice(0, 60), notes: o.notes, items: itemsOf(o) };
      }),
    }));
    // Targets: the average day, so any mix of options lands close to it.
    const days = plan.days.map((d) => total(d.meals.flatMap(itemsOf)));
    const avg = days.reduce((a, t) => ({ kcal: a.kcal + t.kcal / days.length, protein_g: a.protein_g + t.protein_g / days.length, carbs_g: a.carbs_g + t.carbs_g / days.length, fat_g: a.fat_g + t.fat_g / days.length }), {
      kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    });
    const dayNotes = join(...plan.days.map((d) => (d.notes ? `${d.name}: ${d.notes}` : null)));
    return { style: "plan", notes: plan.notes, day_types: [dayType("Every day", [1, 2, 3, 4, 5, 6, 7], dayNotes, meals, avg)] };
  }

  return {
    style: "plan",
    notes: plan.notes,
    day_types: plan.days.map((d) => {
      const meals: TemplateMeal[] = d.meals.map((m) => ({ name: m.name, notes: join(m.dish, m.notes), items: itemsOf(m) }));
      return dayType(d.name, d.weekdays, d.notes, meals, total(meals.flatMap((m) => m.items as { food_id: string; grams: number }[])));
    }),
  };
}
