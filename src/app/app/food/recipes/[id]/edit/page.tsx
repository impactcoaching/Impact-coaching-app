import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { RECIPE_COLS, toRecipe } from "@/lib/recipes";
import { deleteOwnRecipe } from "@/app/actions/recipes";
import type { Food } from "@/lib/nutrition";
import { RecipeEditor } from "@/components/RecipeEditor";

/** Make or change one of the client's own recipes. */
export default async function EditMyRecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, user, profile, readOnly } = await requireClientView();
  if (readOnly) redirect(`/app/food/recipes/${id}`);
  const [{ data: row }, { data: foods }, { data: recentLogs }] = await Promise.all([
    supabase.from("recipes").select(`${RECIPE_COLS}, recipe_items(food_id, grams, position)`).eq("id", id).eq("owner_id", user.id).maybeSingle(),
    supabase.from("foods").select("*").or(`owner_id.is.null,owner_id.eq.${user.id}`).order("name").limit(5000),
    supabase.from("food_logs").select("food_id").eq("client_id", user.id).not("food_id", "is", null).order("created_at", { ascending: false }).limit(60),
  ]);
  if (!row) notFound();
  const recipe = toRecipe(row as Record<string, unknown>);
  const all = new Map(((foods ?? []) as Food[]).map((f) => [f.id, f]));
  // Ingredients from the supermarket search may not be in the list above.
  const missing = recipe.items.map((i) => i.food_id).filter((fid) => !all.has(fid));
  if (missing.length) {
    const { data: extra } = await supabase.from("foods").select("*").in("id", missing);
    ((extra ?? []) as Food[]).forEach((f) => all.set(f.id, f));
  }
  const recent = [...new Set((recentLogs ?? []).map((r) => r.food_id as string))]
    .slice(0, 12)
    .map((fid) => all.get(fid))
    .filter((f): f is Food => !!f);
  return (
    <>
      <Link href={sp.new ? "/app/food/recipes" : `/app/food/recipes/${recipe.id}`} className="small">
        ← {sp.new ? "My recipes" : recipe.title}
      </Link>
      <span className="eyebrow">{sp.new ? "New recipe" : "Edit recipe"}</span>
      <h1>{recipe.title}</h1>
      <RecipeEditor recipe={recipe} foods={[...all.values()]} recent={recent} country={profile.country} own />
      <details className="card">
        <summary className="small muted">Delete this recipe</summary>
        <form action={deleteOwnRecipe} className="stack" style={{ gap: 8, paddingTop: 8 }}>
          <input type="hidden" name="id" value={recipe.id} />
          <span className="small muted">Anything you&apos;ve already logged from it stays in your diary.</span>
          <button className="btn danger" style={{ alignSelf: "flex-start" }}>
            Delete recipe
          </button>
        </form>
      </details>
    </>
  );
}
