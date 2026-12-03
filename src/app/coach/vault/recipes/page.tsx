import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { shareShort } from "@/lib/vault";
import { VaultTabs } from "@/components/VaultTabs";
import { createRecipe } from "@/app/actions/recipes";
import { loadAllRecipes, recipeFoods } from "@/lib/recipes-server";
import { recipePerServing } from "@/lib/recipes";
import { RecipeThumb } from "@/components/RecipeThumb";

const ERRORS: Record<string, string> = { title: "Give the recipe a name.", save: "That didn't save. Please try again.", sql: "Run 0067_recipes.sql in Supabase first." };

/** The coach's recipe library, in the Vault. */
export default async function CoachRecipesPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { supabase } = await requireCoach();
  const sp = await searchParams;
  const [{ recipes, error }, { data: shares }] = await Promise.all([loadAllRecipes(supabase), supabase.from("recipe_clients").select("recipe_id")]);
  const byId = new Map((await recipeFoods(supabase, recipes)).map((f) => [f.id, f]));
  const count = (id: string) => (shares ?? []).filter((s) => s.recipe_id === id).length;
  return (
    <>
      <span className="eyebrow">Vault</span>
      <h1>
        Recipes<span>{recipes.length ? `${recipes.length} in your library` : "your library"}</span>
      </h1>
      <VaultTabs base="/coach/vault" on="recipes" />
      {error ? <p className="alert small" style={{ margin: 0 }}>{ERRORS.sql}</p> : null}
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.error] ?? ERRORS.save}</p> : null}
      {sp.deleted ? <p className="alert ok small" style={{ margin: 0 }}>Recipe deleted.</p> : null}
      <form action={createRecipe} className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
        <input name="title" maxLength={100} required placeholder="New recipe, e.g. Turkey chilli" aria-label="New recipe name" style={{ flex: 1, minWidth: 0 }} />
        <button className="btn primary">Add</button>
      </form>
      {recipes.length ? (
        <div className="recipe-grid">
          {recipes.map((r) => {
            const t = recipePerServing(r, byId);
            return (
              <Link key={r.id} href={`/coach/vault/recipes/${r.id}`} className="recipe-card">
                <RecipeThumb recipe={r} />
                <span className="recipe-card-t">
                  <b>{r.title}</b>
                  <span className="muted small num">{r.items.length ? `${Math.round(t.kcal)} kcal · ${Math.round(t.protein_g)} g protein` : "No ingredients yet"}</span>
                  <span className={`chip${r.share === "nobody" ? "" : " pink"}`} style={{ alignSelf: "flex-start" }}>
                    {shareShort(r.share, count(r.id))}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : !error ? (
        <p className="muted small" style={{ margin: 0 }}>
          No recipes yet. Add one, then pick its foods from the food library in raw weights. Macros per serving are worked out for you.
        </p>
      ) : null}
    </>
  );
}
