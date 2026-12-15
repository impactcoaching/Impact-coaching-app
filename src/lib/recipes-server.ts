import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_MEALS, type Food } from "@/lib/nutrition";
import { sharedWith } from "@/lib/vault";
import { RECIPE_COLS, recipesNeedSql, toRecipe, type Recipe } from "@/lib/recipes";

type Supa = SupabaseClient;

/**
 * Every recipe in the coach's library, in the coach's order. Clients' own recipes (0093) are left out.
 * Empty (not an error) before SQL 0067.
 */
export async function loadAllRecipes(supabase: Supa) {
  const q = () => supabase.from("recipes").select(`${RECIPE_COLS}, recipe_items(food_id, grams, position)`);
  let { data, error } = await q().is("owner_id", null).order("position").order("created_at");
  // Before 0093 there's no owner_id column, and every recipe is the coach's.
  if (error && recipesNeedSql(error)) ({ data, error } = await q().order("position").order("created_at"));
  return { recipes: ((data ?? []) as Record<string, unknown>[]).map(toRecipe), error };
}

/** The recipes a client has made themselves (0093), newest first. Empty before the SQL. */
export async function loadOwnRecipes(supabase: Supa, clientId: string) {
  const { data, error } = await supabase
    .from("recipes")
    .select(`${RECIPE_COLS}, recipe_items(food_id, grams, position)`)
    .eq("owner_id", clientId)
    .order("updated_at", { ascending: false })
    .limit(200);
  return { recipes: ((data ?? []) as Record<string, unknown>[]).map(toRecipe), needsSql: recipesNeedSql(error) };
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

/** Meals to log a recipe to: the plan's meal names when they follow a meal plan, otherwise the usual four. */
export async function mealsToLogTo(supabase: Supa, clientId: string) {
  const { data: plan } = await supabase.from("nutrition_plans").select("id, style").eq("client_id", clientId).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (plan?.style !== "plan") return DEFAULT_MEALS;
  const { data: rows } = await supabase.from("plan_meals").select("name, position, day_types!inner(plan_id)").eq("day_types.plan_id", plan.id).order("position");
  const names = [...new Set((rows ?? []).map((r) => r.name as string))];
  return names.length ? [...names, ...(names.includes("Snacks") ? [] : ["Snacks"])] : DEFAULT_MEALS;
}
