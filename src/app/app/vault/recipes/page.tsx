import { requireClientView } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { VaultTabs } from "@/components/VaultTabs";
import { loadClientRecipes, recipeFoods } from "@/lib/recipes-server";
import { recipePerServing } from "@/lib/recipes";
import { showsKj } from "@/lib/nutrition";
import { RecipeList } from "./RecipeList";

/** The client's recipes: the ones shared with them, plus any in their plan. */
export default async function ClientRecipesPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, profile } = await requireClientView();
  const { recipes, favourites, inPlan } = await loadClientRecipes(supabase, profile);
  const byId = new Map((await recipeFoods(supabase, recipes)).map((f) => [f.id, f]));
  const cards = recipes.map((r) => {
    const t = recipePerServing(r, byId);
    return { id: r.id, title: r.title, photo_path: r.photo_path, tags: r.tags, minutes: r.minutes, kcal: Math.round(t.kcal), protein: Math.round(t.protein_g), created_at: r.created_at, inPlan: inPlan.includes(r.id) };
  });
  return (
    <>
      <span className="eyebrow">Vault</span>
      <h1>
        Recipes<span>from {COACH_NAME}</span>
      </h1>
      <VaultTabs base="/app/vault" on="recipes" />
      {cards.length ? (
        <RecipeList cards={cards} favourites={favourites} kj={showsKj(profile.country)} />
      ) : (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No recipes here yet. When {COACH_NAME} shares recipes with you, they&apos;ll be here with the macros worked out per serving.
          </p>
        </div>
      )}
    </>
  );
}
