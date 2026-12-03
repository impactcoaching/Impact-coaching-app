import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MealOption, PlanItem } from "./nutrition";
import { mealKind, type Candidate } from "./meal-options";
import { nutritionBody, resolveFoods } from "./templates";

type Supa = SupabaseClient;

const cleanItems = (raw: unknown): PlanItem[] =>
  (Array.isArray(raw) ? raw : [])
    .map((x) => x as { food_id?: unknown; grams?: unknown })
    .filter((x) => typeof x.food_id === "string" && Number(x.grams) > 0)
    .map((x) => ({ food_id: x.food_id as string, grams: Number(x.grams) }));

/** Options 2 to 5 for each meal id. Empty until SQL 0070 has been run. */
export async function loadMealOptions(supabase: Supa, mealIds: string[]): Promise<Map<string, MealOption[]>> {
  const out = new Map<string, MealOption[]>();
  if (!mealIds.length) return out;
  const rows: { meal_id: string; option_no: number; name: string; notes: string | null; items: unknown; recipe_id?: string | null; recipe_servings?: number | null }[] = [];
  // Chunked so a big plan doesn't make a too-long URL.
  for (let i = 0; i < mealIds.length; i += 150) {
    const { data, error } = await supabase.from("meal_options").select("meal_id, option_no, name, notes, items, recipe_id, recipe_servings").in("meal_id", mealIds.slice(i, i + 150));
    if (error) return out;
    rows.push(...((data ?? []) as typeof rows));
  }
  rows
    .sort((a, b) => a.option_no - b.option_no)
    .forEach((r) => {
      const items = cleanItems(r.items);
      if (items.length) (out.get(r.meal_id) ?? out.set(r.meal_id, []).get(r.meal_id)!).push({ name: r.name, notes: r.notes, items, recipe_id: r.recipe_id ?? null, recipe_servings: r.recipe_servings != null ? Number(r.recipe_servings) : null });
    });
  return out;
}

/** Write a meal's options 2 to 5 (its old ones are already gone with the meal). */
export async function insertMealOptions(supabase: Supa, mealId: string, clientId: string, options: MealOption[] | undefined): Promise<{ error?: string }> {
  const list = (options ?? []).filter((o) => o.items.length).slice(0, 4);
  if (!list.length) return {};
  const { error } = await supabase.from("meal_options").insert(
    list.map((o, i) => ({ meal_id: mealId, client_id: clientId, option_no: i + 2, name: o.name.slice(0, 60), notes: o.notes, items: o.items.map((it) => ({ food_id: it.food_id, grams: it.grams })), recipe_id: o.recipe_id ?? null, recipe_servings: o.recipe_servings ?? null })),
  );
  if (error) return { error: /meal_options/.test(error.message) && /exist|schema cache/i.test(error.message) ? "Meal options need SQL 0070 running first. The rest of the plan saved." : "Couldn't save the meal options. Please try again." };
  return {};
}

/** Meals from the template library for Fill options: one per distinct set of foods, with grams as written. */
export async function templateCandidates(supabase: Supa, foods: { id: string; name: string; brand: string | null }[]): Promise<Candidate[]> {
  const { data } = await supabase.from("templates").select("body").eq("kind", "nutrition").limit(400);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const t of data ?? []) {
    const { day_types } = resolveFoods(nutritionBody(t.body), foods);
    for (const d of day_types)
      for (const m of d.meals) {
        const kind = mealKind(m.name);
        for (const list of [m.items, ...(m.options ?? []).map((o) => o.items)]) {
          const items = list.filter((it) => it.food_id).map((it) => ({ food_id: it.food_id!, grams: it.grams }));
          if (!items.length) continue;
          const key = [...new Set(items.map((i) => i.food_id))].sort().join("|");
          if (seen.has(`${kind}:${key}`)) continue;
          seen.add(`${kind}:${key}`);
          out.push({ key, kind, source: "template", items });
        }
      }
  }
  return out;
}
