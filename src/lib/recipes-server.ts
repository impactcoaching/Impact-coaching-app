import type { SupabaseClient } from "@supabase/supabase-js";
import type { Food } from "@/lib/nutrition";
import { sharedWith } from "@/lib/vault";
import { RECIPE_COLS, toRecipe, type Recipe } from "@/lib/recipes";

type Supa = SupabaseClient;

/** Every recipe, in the coach's order. Empty (not an error) before SQL 0067. */
export async function loadAllRecipes(supabase: Supa) {
  const { data, error } = await supabase
    .from("recipes")
    .select(`${RECIPE_COLS}, recipe_items(food_id, grams, position)`)
    .order("position")
    .order("created_at");
  return { recipes: ((data ?? []) as Record<string, unknown>[]).map(toRecipe), error };
}

/**
 * The recipes a client sees in their Vault: shared with them, or a meal in their live plan.
 * Mirrors recipe_can_see() in the database, so the coach's "View as client" shows the same list.
 */
export async function loadClientRecipes(supabase: Supa, client: { id: string; status: string }) {
  const [all, chosen, planned, favs] = await Promise.all([
    loadAllRecipes(supabase),
    supabase.from("recipe_clients").select("recipe_id").eq("client_id", client.id),
    supabase.from("plan_meals").select("recipe_id, day_types!inner(nutrition_plans!inner(is_live))").eq("client_id", client.id).not("recipe_id", "is", null).eq("day_types.nutrition_plans.is_live", true),
    supabase.from("recipe_favourites").select("recipe_id").eq("client_id", client.id),
  ]);
  if (all.error) return { recipes: [] as Recipe[], favourites: [] as string[], inPlan: [] as string[] };
  const picked = new Set((chosen.data ?? []).map((r) => r.recipe_id as string));
  const inPlan = [...new Set((planned.data ?? []).map((r) => r.recipe_id as string))];
  const recipes = all.recipes.filter((r) => inPlan.includes(r.id) || sharedWith(r, client, picked));
  return { recipes, favourites: (favs.data ?? []).map((r) => r.recipe_id as string), inPlan };
}

/** The foods a list of recipes uses, for working out macros. */
export async function recipeFoods(supabase: Supa, recipes: Recipe[]): Promise<Food[]> {
  const ids = [...new Set(recipes.flatMap((r) => r.items.map((i) => i.food_id)))];
  if (!ids.length) return [];
  const { data } = await supabase.from("foods").select("*").in("id", ids);
  return (data ?? []) as Food[];
}
