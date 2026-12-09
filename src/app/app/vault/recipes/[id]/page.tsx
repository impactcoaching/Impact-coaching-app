import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { DEFAULT_MEALS, showsKj, todayIn } from "@/lib/nutrition";
import { loadClientRecipes, recipeFoods } from "@/lib/recipes-server";
import { recipePhotoUrl } from "@/lib/recipes";
import { RecipeView } from "./RecipeView";

export default async function ClientRecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string; meal?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, user, profile, readOnly } = await requireClientView();
  // Only recipes shared with this client or in their plan (the coach's "View as client" sees the same).
  const { recipes, favourites } = await loadClientRecipes(supabase, profile);
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) notFound();
  const foods = await recipeFoods(supabase, [recipe]);

  // Meals to log it to: the plan's meal names when they follow a meal plan, otherwise the usual four.
  const { data: plan } = await supabase.from("nutrition_plans").select("id, style").eq("client_id", user.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
  let meals = DEFAULT_MEALS;
  if (plan?.style === "plan") {
    const { data: rows } = await supabase.from("plan_meals").select("name, position, day_types!inner(plan_id)").eq("day_types.plan_id", plan.id).order("position");
    const names = [...new Set((rows ?? []).map((r) => r.name as string))];
    if (names.length) meals = [...names, ...(names.includes("Snacks") ? [] : ["Snacks"])];
  }
  const s = Number(sp.s);
  return (
    <>
      <Link href="/app/vault/recipes" className="small">
        ← Recipes
      </Link>
      {recipePhotoUrl(recipe.photo_path) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={recipePhotoUrl(recipe.photo_path)!} alt="" className="recipe-hero" />
      ) : null}
      <span className="eyebrow">Recipe · from {COACH_NAME}</span>
      <h1>{recipe.title}</h1>
      {recipe.blurb ? <p className="muted" style={{ margin: "-6px 0 0" }}>{recipe.blurb}</p> : null}
      <RecipeView
        recipe={recipe}
        foods={foods}
        kj={showsKj(profile.country)}
        meals={meals}
        startMeal={sp.meal && meals.includes(sp.meal) ? sp.meal : null}
        startServings={s >= 0.5 && s <= 8 ? Math.round(s * 2) / 2 : 1}
        favourite={favourites.includes(recipe.id)}
        today={todayIn(profile.time_zone)}
        readOnly={readOnly}
      />
    </>
  );
}
