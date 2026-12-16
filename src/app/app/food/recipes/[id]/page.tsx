import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { dayLabel, isDate, showsKj, todayIn } from "@/lib/nutrition";
import { mealsToLogTo, recipeFoods } from "@/lib/recipes-server";
import { RECIPE_COLS, toRecipe } from "@/lib/recipes";
import { RecipeView } from "@/app/app/vault/recipes/[id]/RecipeView";

/** One of the client's own recipes: pick the portion, see the macros, log it. */
export default async function MyRecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string; meal?: string; d?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const { data: row } = await supabase.from("recipes").select(`${RECIPE_COLS}, recipe_items(food_id, grams, position)`).eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!row) notFound();
  const recipe = toRecipe(row as Record<string, unknown>);
  const [foods, meals] = await Promise.all([recipeFoods(supabase, [recipe]), mealsToLogTo(supabase, user.id)]);
  const today = todayIn(profile.time_zone);
  // Opened from the diary on another day: log it to that day.
  const date = isDate(sp.d) ? sp.d : today;
  const s = Number(sp.s);
  return (
    <>
      <Link href="/app/food/recipes" className="small">
        ← My recipes
      </Link>
      <span className="eyebrow">My recipe</span>
      <h1>{recipe.title}</h1>
      {recipe.items.length ? (
        <RecipeView
          recipe={recipe}
          foods={foods}
          kj={showsKj(profile.country)}
          meals={meals}
          startMeal={sp.meal && meals.includes(sp.meal) ? sp.meal : null}
          startServings={s >= 0.5 && s <= 8 ? Math.round(s * 2) / 2 : 1}
          favourite={false}
          today={date}
          readOnly={readOnly}
          editHref={`/app/food/recipes/${recipe.id}/edit`}
          back={date === today ? "/app/food" : `/app/food?d=${date}`}
          dayText={["Today", "Yesterday", "Tomorrow"].includes(dayLabel(date, today)) ? dayLabel(date, today).toLowerCase() : `on ${dayLabel(date, today)}`}
        />
      ) : (
        <div className="card stack" style={{ gap: 8 }}>
          <p className="muted" style={{ margin: 0 }}>No ingredients yet.</p>
          {!readOnly ? (
            <Link href={`/app/food/recipes/${recipe.id}/edit`} className="btn primary" style={{ alignSelf: "flex-start" }}>
              Add ingredients
            </Link>
          ) : null}
        </div>
      )}
    </>
  );
}
