import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { RECIPE_COLS, toRecipe } from "@/lib/recipes";
import { copyRecipe, deleteRecipe } from "@/app/actions/recipes";
import type { Food } from "@/lib/nutrition";
import { RecipeEditor } from "@/components/RecipeEditor";

const STATUS: Record<string, string> = { pending: "to review", trial: "trial", self_guided: "self-guided", active: "", paused: "paused" };

export default async function CoachRecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, profile } = await requireCoach();
  const [{ data: row }, { data: shares }, { data: people }, { data: foods }, { count: used }] = await Promise.all([
    supabase.from("recipes").select(`${RECIPE_COLS}, recipe_items(food_id, grams, position)`).eq("id", id).maybeSingle(),
    supabase.from("recipe_clients").select("client_id").eq("recipe_id", id),
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").not("status", "in", "(signing_up,ended)").order("full_name"),
    supabase.from("foods").select("*").is("owner_id", null).order("name"),
    supabase.from("plan_meals").select("id", { count: "exact", head: true }).eq("recipe_id", id),
  ]);
  if (!row) notFound();
  const recipe = toRecipe(row as Record<string, unknown>);
  const clients = (people ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string) || "No name yet", status: STATUS[p.status as string] ?? "" }));
  return (
    <>
      <Link href="/coach/vault/recipes" className="small">
        ← Recipes
      </Link>
      <span className="eyebrow">{sp.new ? "New recipe" : "Recipe"}</span>
      <h1>{recipe.title}</h1>
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>That didn&apos;t work. Please try again.</p> : null}
      <RecipeEditor
        recipe={recipe}
        foods={(foods ?? []) as Food[]}
        clients={clients}
        chosen={(shares ?? []).map((s) => s.client_id as string)}
        country={profile.country}
      />
      <div className="card stack" style={{ gap: 10 }}>
        <b>More</b>
        {used ? (
          <span className="muted small">
            In {used} plan meal{used === 1 ? "" : "s"}. Changes here don&apos;t change those plans: their grams were copied in when you added it.
          </span>
        ) : null}
        <div className="row" style={{ gap: 8 }}>
          <form action={copyRecipe}>
            <input type="hidden" name="id" value={recipe.id} />
            <button className="btn">Make a copy</button>
          </form>
        </div>
        <details>
          <summary className="small muted">Delete this recipe</summary>
          <form action={deleteRecipe} className="stack" style={{ gap: 8, paddingTop: 8 }}>
            <input type="hidden" name="id" value={recipe.id} />
            <span className="small muted">Clients lose it from their Vault. Plan meals made from it keep their foods.</span>
            <button className="btn danger" style={{ alignSelf: "flex-start" }}>
              Delete recipe
            </button>
          </form>
        </details>
      </div>
    </>
  );
}
