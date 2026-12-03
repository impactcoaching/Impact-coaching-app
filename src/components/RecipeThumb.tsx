import { recipePhotoUrl, type Recipe } from "@/lib/recipes";

/** A recipe's photo, or a plain pink tile with its first letter when there isn't one yet. */
export function RecipeThumb({ recipe, className = "recipe-pic" }: { recipe: Pick<Recipe, "title" | "photo_path">; className?: string }) {
  const url = recipePhotoUrl(recipe.photo_path);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className={className} loading="lazy" />
  ) : (
    <span className={`${className} empty`} aria-hidden>
      {recipe.title.trim().charAt(0).toUpperCase() || "R"}
    </span>
  );
}
