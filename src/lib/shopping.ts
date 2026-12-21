// Shopping list and food stock (SQL 0072): adding up a plan's week and rounding it to packs.
import { unitGrams, unitWord, type DayType, type Food, type PlanItem } from "./nutrition";
import { pickedMeal } from "./meal-options";

export const AISLES = ["Meat, fish & eggs", "Dairy", "Fruit & veg", "Bread", "Cupboard", "Frozen", "Drinks", "Other"] as const;
export type Aisle = (typeof AISLES)[number];

/** Which part of the shop a food lives in, from its group and name. */
export function aisleOf(f: Pick<Food, "name" | "food_group">): Aisle {
  const n = f.name.toLowerCase();
  if (/\bfrozen\b/.test(n)) return "Frozen";
  if (/\begg/.test(n)) return "Meat, fish & eggs";
  if (/\b(bread|bagel|wrap|loaf|sourdough|pitta|roll)\b/.test(n)) return "Bread";
  switch (f.food_group) {
    case "protein":
      return /\b(tofu|tempeh|seitan)\b/.test(n) ? "Dairy" : "Meat, fish & eggs";
    case "dairy":
    case "milk":
    case "cheese":
      return "Dairy";
    case "fruit":
    case "veg":
      return "Fruit & veg";
    case "carb":
    case "legume":
    case "shake":
    case "sauce":
      return "Cupboard";
    case "fat":
      return /\b(avocado)\b/.test(n) ? "Fruit & veg" : /\bbutter\b/.test(n) && !/peanut|almond|nut/.test(n) ? "Dairy" : "Cupboard";
    case "drink":
      return "Drinks";
    default:
      return "Other";
  }
}

/** "350 g", "1.25 kg". */
/** "12 large eggs" for counted foods (rounded up, it's a shopping list), else grams or kg. */
export function needText(f: Pick<Food, "unit_name" | "serving_g">, g: number, up = true) {
  const per = unitGrams(f);
  if (!per) return gramsText(g);
  const n = up ? Math.max(1, Math.ceil(g / per - 0.05)) : Math.round(g / per);
  return `${n} ${unitWord(f.unit_name!, n)}`;
}

export function gramsText(g: number) {
  const r = Math.round(g);
  if (r < 1000) return `${r} g`;
  return `${(Math.round(r / 10) / 100).toString()} kg`;
}

const countable = (f: Pick<Food, "pack_name">) => !!f.pack_name && !/\d/.test(f.pack_name) && !/^(box|pack|tin|pouch|bag|tub|pot|jar|bottle|carton)\b/i.test(f.pack_name);

/**
 * What to buy for this many grams: whole packs when the food has a pack size
 * ("2 × 500 g pot", "4 × banana"), else rounded up to the nearest 50 g (10 g under 100 g).
 * grams: what that buys, for adding to stock after the shop.
 */
export function toBuy(f: Pick<Food, "pack_g" | "pack_name">, need: number): { text: string; grams: number } {
  const pack = Number(f.pack_g) || 0;
  if (pack > 0) {
    const n = Math.max(1, Math.ceil(need / pack - 0.05)); // within 5% of a pack: don't buy another
    const name = f.pack_name?.trim() || `${gramsText(pack)} pack`;
    return { text: countable(f) && n === 1 ? `1 ${name}` : `${n} × ${name}`, grams: n * pack };
  }
  const step = need < 100 ? 10 : 50;
  const g = Math.max(step, Math.ceil(need / step) * step);
  return { text: gramsText(g), grams: g };
}

/** A plan's meals for one day, with the meal options they picked (localStorage, the same as the Food page). */
export function dayItems(day: DayType, picks: Record<number, number>): PlanItem[] {
  return day.meals.flatMap((m, mi) => pickedMeal(m, picks[mi] ?? 0).items);
}

/** Adds up grams per food. */
export function addUp(lists: PlanItem[][]) {
  const out = new Map<string, number>();
  for (const items of lists) for (const it of items) if (it.grams > 0) out.set(it.food_id, (out.get(it.food_id) ?? 0) + Number(it.grams));
  return out;
}
