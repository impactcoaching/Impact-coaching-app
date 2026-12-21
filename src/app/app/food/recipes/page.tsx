import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { loadFeatures } from "@/lib/features-server";
import { loadOwnRecipes, recipeFoods } from "@/lib/recipes-server";
import { recipePerServing } from "@/lib/recipes";
import { showsKj } from "@/lib/nutrition";
import { createOwnRecipe } from "@/app/actions/recipes";
import { RecipeList } from "@/app/app/vault/recipes/RecipeList";

const ERRORS: Record<string, string> = {
  title: "Give your recipe a name first.",
  sql: "Recipes aren't quite ready yet. Please try again later.",
  save: "That didn't save. Please try again.",
};

/** The client's own recipes (0093): make one from the food library, see the macros per serving, log it. */
export default async function MyRecipesPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const sp = await searchParams;
  const { supabase, user, profile, readOnly } = await requireClientView();
  const [{ recipes, needsSql }, f] = await Promise.all([loadOwnRecipes(supabase, user.id), loadFeatures(supabase, user.id)]);
  const byId = new Map((await recipeFoods(supabase, recipes)).map((x) => [x.id, x]));
  const cards = recipes.map((r) => {
    const t = recipePerServing(r, byId);
    return { id: r.id, title: r.title, photo_path: null, tags: r.tags, minutes: r.minutes, kcal: Math.round(t.kcal), protein: Math.round(t.protein_g), created_at: r.created_at, inPlan: false };
  });
  return (
    <>
      <Link href="/app/food" className="small">
        ← Food
      </Link>
      <span className="eyebrow">Food</span>
      <h1>
        My recipes<span>your own, with the macros done for you</span>
      </h1>
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.error] ?? ERRORS.save}</p> : null}
      {sp.deleted ? <p className="alert ok small" style={{ margin: 0 }}>Recipe deleted. Anything you&apos;d already logged stays in your diary.</p> : null}
      {!readOnly && !needsSql ? (
        <form action={createOwnRecipe} className="card stack" style={{ gap: 8 }}>
          <label className="field" style={{ margin: 0 }}>
            <span>New recipe</span>
            <input className="ctl" name="title" maxLength={100} required placeholder="e.g. Chicken and veg traybake" />
          </label>
          <button className="btn primary" style={{ alignSelf: "flex-start" }}>
            Create recipe
          </button>
          <span className="muted small">Add the ingredients for the whole recipe and how many portions it makes. We&apos;ll work out the macros per portion, and you can log it to any meal.</span>
        </form>
      ) : null}
      {cards.length ? (
        <RecipeList cards={cards} favourites={[]} kj={showsKj(profile.country)} base="/app/food/recipes" />
      ) : (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            {needsSql ? "Recipes aren't quite ready yet. Please check back soon." : "No recipes yet. Make your go-to meals once and log them in a couple of taps."}
          </p>
        </div>
      )}
      <span className="muted small">Your recipes are private to you and {COACH_NAME}.</span>
      {f.vault ? (
        <Link href="/app/vault/recipes" className="shop-link">
          <span>Recipes from {COACH_NAME}</span>
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}
    </>
  );
}
