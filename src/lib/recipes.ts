/** Recipe library (SQL 0067): shared types and maths for the coach editor, client pages and plans. */
import { forGrams, sum, type Food, type PlanItem, type Totals } from "@/lib/nutrition";
import type { VaultShare } from "@/lib/vault";

export const RECIPE_BUCKET = "recipe-photos";
export const RECIPE_PHOTO_MAX_MB = 15;
export const RECIPE_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic";

export const RECIPE_TAGS = ["Breakfast", "Lunch & dinner", "Snacks", "High protein", "Vegetarian", "Vegan"] as const;

export type RecipeItem = { food_id: string; grams: number };
export type Recipe = {
  id: string;
  title: string;
  blurb: string | null;
  photo_path: string | null;
  serves: number;
  minutes: number | null;
  tags: string[];
  method: string | null;
  share: VaultShare;
  position: number;
  created_at: string;
  items: RecipeItem[];
};

export const RECIPE_COLS = "id, title, blurb, photo_path, serves, minutes, tags, method, share, position, created_at";

/** Shape a row (with recipe_items) from Supabase into a Recipe. */
export function toRecipe(r: Record<string, unknown>): Recipe {
  const items = ((r.recipe_items as { food_id: string; grams: number; position: number }[] | null) ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((i) => ({ food_id: i.food_id, grams: Number(i.grams) }));
  return {
    id: r.id as string,
    title: r.title as string,
    blurb: (r.blurb as string | null) ?? null,
    photo_path: (r.photo_path as string | null) ?? null,
    serves: Number(r.serves) || 1,
    minutes: r.minutes == null ? null : Number(r.minutes),
    tags: (r.tags as string[] | null) ?? [],
    method: (r.method as string | null) ?? null,
    share: (r.share as VaultShare) ?? "nobody",
    position: Number(r.position ?? 0),
    created_at: (r.created_at as string) ?? "",
    items,
  };
}

/** Public link to a recipe photo. */
export function recipePhotoUrl(path: string | null) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return base ? `${base}/storage/v1/object/public/${RECIPE_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}` : null;
}

/** The ingredients for a number of servings (grams rounded to 1 g, or 0.5 g under 10 g). */
export function scaleRecipe(r: Pick<Recipe, "items" | "serves">, servings: number): PlanItem[] {
  const k = servings / (r.serves || 1);
  return r.items.map((i) => {
    const g = i.grams * k;
    return { food_id: i.food_id, grams: g < 10 ? Math.max(0.5, Math.round(g * 2) / 2) : Math.round(g) };
  });
}

/** Totals for a number of servings. */
export function recipeTotals(r: Pick<Recipe, "items" | "serves">, servings: number, byId: Map<string, Food>): Totals {
  const k = servings / (r.serves || 1);
  return sum(r.items.map((i) => (byId.get(i.food_id) ? forGrams(byId.get(i.food_id)!, i.grams * k) : {})));
}

export const recipePerServing = (r: Pick<Recipe, "items" | "serves">, byId: Map<string, Food>) => recipeTotals(r, 1, byId);

/** "½ serving", "1 serving", "1½ servings", "2 servings". */
export function servingsText(s: number) {
  const whole = Math.floor(s);
  const half = s - whole >= 0.5 - 1e-6;
  const n = whole === 0 && half ? "½" : `${whole}${half ? "½" : ""}`;
  return `${n} serving${s > 1 ? "s" : ""}`;
}

/** The method as steps: one per line, with any "1." or "-" at the start taken off. */
export const methodSteps = (m: string | null) =>
  (m ?? "")
    .split(/\n+/)
    .map((s) => s.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim())
    .filter(Boolean);

/**
 * Recipes that fit a meal: servings worked out to match its calories (in half servings, ½ to 4),
 * kept when the result is within about 12% of the calories and protein isn't more than 12 g short.
 */
export function recipesThatFit(recipes: Recipe[], target: Pick<Totals, "kcal" | "protein_g">, byId: Map<string, Food>, skip?: string | null) {
  if (!target.kcal) return [];
  return recipes
    .filter((r) => r.id !== skip && r.items.length)
    .map((r) => {
      const one = recipePerServing(r, byId);
      if (!one.kcal) return null;
      const servings = Math.min(4, Math.max(0.5, Math.round((target.kcal / one.kcal) * 2) / 2));
      const t = recipeTotals(r, servings, byId);
      return { recipe: r, servings, totals: t, off: t.kcal - target.kcal };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && Math.abs(x.off) <= target.kcal * 0.12 && x.totals.protein_g >= target.protein_g - 12)
    .sort((a, b) => Math.abs(a.off) - Math.abs(b.off))
    .slice(0, 6);
}

/** A missing table or column means SQL 0067 hasn't been run yet. */
export const recipesNeedSql = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "42703" || /relation .* does not exist|column .* does not exist|schema cache/i.test(e.message ?? ""));
