"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { forGrams, type Food } from "@/lib/nutrition";
import { RECIPE_BUCKET, RECIPE_TAGS, recipesNeedSql, scaleRecipe } from "@/lib/recipes";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function refresh(id?: string) {
  revalidatePath("/coach/vault/recipes");
  if (id) revalidatePath(`/coach/vault/recipes/${id}`);
  revalidatePath("/app/vault", "layout");
  revalidatePath("/app/food");
}

/** Start a new recipe (hidden from clients until the coach picks who sees it). */
export async function createRecipe(form: FormData) {
  const { supabase } = await requireCoach();
  const title = z.string().trim().min(1).max(100).safeParse(form.get("title"));
  if (!title.success) redirect("/coach/vault/recipes?error=title");
  const { data: last } = await supabase.from("recipes").select("position").order("position", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase
    .from("recipes")
    .insert({ title: title.data, position: (last?.position ?? -1) + 1 })
    .select("id")
    .single();
  if (error || !data) redirect(`/coach/vault/recipes?error=${recipesNeedSql(error) ? "sql" : "save"}`);
  refresh();
  redirect(`/coach/vault/recipes/${data.id}?new=1`);
}

const recipeInput = z.object({
  id: uuid,
  title: z.string().trim().min(1).max(100),
  blurb: z.string().trim().max(300).nullable(),
  serves: z.number().min(0.5).max(24),
  minutes: z.number().int().min(0).max(1440).nullable(),
  tags: z.array(z.enum(RECIPE_TAGS)).max(RECIPE_TAGS.length),
  method: z.string().max(6000).nullable(),
  share: z.enum(["nobody", "everyone", "coached", "chosen"]),
  clients: z.array(uuid).max(200),
  photo_path: z.string().max(300).nullable(),
  items: z.array(z.object({ food_id: uuid, grams: z.number().gt(0).max(20000) })).max(40),
});

/** Save the whole recipe from the editor: details, ingredients and who sees it. */
export async function saveRecipe(input: z.input<typeof recipeInput>): Promise<{ error?: string }> {
  const { supabase } = await requireCoach();
  const parsed = recipeInput.safeParse(input);
  if (!parsed.success) return { error: "Check the name, servings and grams, then try again." };
  const { id, clients, items, ...fields } = parsed.data;
  if (fields.share === "chosen" && !clients.length) return { error: "Tick at least one client, or pick another option." };
  if (fields.photo_path && !fields.photo_path.startsWith(`${id}/`)) return { error: "That photo didn't save. Please upload it again." };

  // A replaced photo is tidied away.
  const { data: before } = await supabase.from("recipes").select("photo_path").eq("id", id).maybeSingle();
  const { error } = await supabase
    .from("recipes")
    .update({ ...fields, blurb: fields.blurb || null, method: fields.method?.trim() || null })
    .eq("id", id);
  if (error) return { error: recipesNeedSql(error) ? "Run 0067_recipes.sql in Supabase first." : "That didn't save. Please try again." };
  if (before?.photo_path && before.photo_path !== fields.photo_path) await supabase.storage.from(RECIPE_BUCKET).remove([before.photo_path]);

  await supabase.from("recipe_items").delete().eq("recipe_id", id);
  if (items.length) {
    const { error: itemErr } = await supabase.from("recipe_items").insert(items.map((it, position) => ({ recipe_id: id, food_id: it.food_id, grams: it.grams, position })));
    if (itemErr) return { error: "The ingredients didn't save. Please try again." };
  }
  // Ticked clients are kept even when the recipe goes to everyone, so switching back remembers them.
  if (fields.share === "chosen") {
    await supabase.from("recipe_clients").delete().eq("recipe_id", id).not("client_id", "in", `(${clients.join(",")})`);
    await supabase.from("recipe_clients").upsert(
      clients.map((c) => ({ recipe_id: id, client_id: c })),
      { onConflict: "recipe_id,client_id", ignoreDuplicates: true },
    );
  }
  refresh(id);
  return {};
}

/** Make a copy to tweak into a new recipe (photo not copied, so deleting one never breaks the other). */
export async function copyRecipe(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/vault/recipes");
  const { data: r } = await supabase.from("recipes").select("title, blurb, serves, minutes, tags, method, position").eq("id", id.data).maybeSingle();
  if (!r) redirect("/coach/vault/recipes");
  const { data: items } = await supabase.from("recipe_items").select("food_id, grams, position").eq("recipe_id", id.data);
  const { data: copy, error } = await supabase
    .from("recipes")
    .insert({ ...r, title: `${r.title} copy`.slice(0, 100), share: "nobody" })
    .select("id")
    .single();
  if (error || !copy) redirect(`/coach/vault/recipes/${id.data}?error=save`);
  if (items?.length) await supabase.from("recipe_items").insert(items.map((i) => ({ ...i, recipe_id: copy.id })));
  refresh();
  redirect(`/coach/vault/recipes/${copy.id}?new=1`);
}

/** Delete a recipe and its photo. Plan meals made from it keep their foods; they just lose the link. */
export async function deleteRecipe(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/vault/recipes");
  const { data: r } = await supabase.from("recipes").select("photo_path").eq("id", id.data).maybeSingle();
  if (r?.photo_path) await supabase.storage.from(RECIPE_BUCKET).remove([r.photo_path]);
  await supabase.from("recipes").delete().eq("id", id.data);
  refresh();
  redirect("/coach/vault/recipes?deleted=1");
}

/** Star or unstar a recipe (client). */
export async function setFavourite(recipeId: string, on: boolean): Promise<{ error?: string }> {
  const { supabase, user } = await requireProfile();
  if (!uuid.safeParse(recipeId).success) return { error: "Not found." };
  const { error } = on
    ? await supabase.from("recipe_favourites").upsert({ client_id: user.id, recipe_id: recipeId }, { onConflict: "client_id,recipe_id", ignoreDuplicates: true })
    : await supabase.from("recipe_favourites").delete().eq("client_id", user.id).eq("recipe_id", recipeId);
  if (error) return { error: "That didn't save. Please try again." };
  revalidatePath("/app/vault", "layout");
  return {};
}

const logInput = z.object({ recipeId: uuid, servings: z.number().min(0.5).max(8), meal: z.string().trim().min(1).max(40), date });

/**
 * Log a recipe to the diary: one line per ingredient, scaled to the servings, worked out here from the
 * saved foods so they can't be tampered with. Each line can then be edited or saved as a meal like any other.
 */
export async function logRecipe(input: z.input<typeof logInput>): Promise<{ error?: string }> {
  const { supabase, user } = await requireProfile();
  const parsed = logInput.safeParse(input);
  if (!parsed.success) return { error: "Check the servings and try again." };
  const { recipeId, servings, meal, date: d } = parsed.data;
  // RLS only returns a recipe this client can see.
  const { data: r } = await supabase.from("recipes").select("serves, recipe_items(food_id, grams, position)").eq("id", recipeId).maybeSingle();
  if (!r) return { error: "That recipe isn't available." };
  const items = scaleRecipe(
    { serves: Number(r.serves) || 1, items: ((r.recipe_items as { food_id: string; grams: number }[]) ?? []).map((i) => ({ food_id: i.food_id, grams: Number(i.grams) })) },
    servings,
  ).filter((i) => i.grams > 0);
  if (!items.length) return { error: "This recipe has no ingredients yet." };
  const { data: foods } = await supabase.from("foods").select("*").in("id", [...new Set(items.map((i) => i.food_id))]);
  const byId = new Map(((foods ?? []) as Food[]).map((f) => [f.id, f]));
  const rows = items
    .filter((i) => byId.has(i.food_id))
    .map((i) => {
      const f = byId.get(i.food_id)!;
      return {
        client_id: user.id,
        log_date: d,
        meal,
        food_id: f.id,
        name: f.brand ? `${f.name} (${f.brand})` : f.name,
        grams: Math.min(5000, i.grams),
        eating_out: false,
        ...forGrams(f, Math.min(5000, i.grams)),
      };
    });
  const { error } = await supabase.from("food_logs").insert(rows);
  if (error) return { error: "Couldn't log that. Please try again." };
  revalidatePath("/app/food");
  return {};
}

// ---------------------------------------------------------------------------------------------
// Clients' own recipes (0093): private to the client and their coach. No photo, no sharing.

function refreshOwn(id?: string) {
  revalidatePath("/app/food", "layout");
  if (id) revalidatePath(`/app/food/recipes/${id}`);
}

/** Start a new recipe of their own, then open it to add the ingredients. */
export async function createOwnRecipe(form: FormData) {
  const { supabase, user, profile } = await requireProfile();
  const title = z.string().trim().min(1).max(100).safeParse(form.get("title"));
  if (!title.success) redirect("/app/food/recipes?error=title");
  const { data, error } = await supabase
    .from("recipes")
    .insert({ title: title.data, owner_id: user.id, coach_id: profile.coach_id ?? null, share: "nobody" })
    .select("id")
    .single();
  if (error || !data) redirect(`/app/food/recipes?error=${recipesNeedSql(error) ? "sql" : "save"}`);
  refreshOwn();
  redirect(`/app/food/recipes/${data.id}/edit?new=1`);
}

const ownInput = z.object({
  id: uuid,
  title: z.string().trim().min(1).max(100),
  serves: z.number().min(0.5).max(24),
  minutes: z.number().int().min(0).max(1440).nullable(),
  tags: z.array(z.enum(RECIPE_TAGS)).max(RECIPE_TAGS.length),
  method: z.string().max(6000).nullable(),
  items: z.array(z.object({ food_id: uuid, grams: z.number().gt(0).max(20000) })).max(40),
});

/** Save a client's own recipe: name, servings, ingredients and method. */
export async function saveOwnRecipe(input: z.input<typeof ownInput>): Promise<{ error?: string }> {
  const { supabase, user } = await requireProfile();
  const parsed = ownInput.safeParse(input);
  if (!parsed.success) return { error: "Check the name, servings and amounts, then try again." };
  const { id, items, ...fields } = parsed.data;
  // RLS lets a client change only their own; the owner check here keeps a coach's library recipe out of it.
  const { data, error } = await supabase
    .from("recipes")
    .update({ ...fields, method: fields.method?.trim() || null })
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("id");
  if (error || !data?.length) return { error: "That didn't save. Please try again." };
  await supabase.from("recipe_items").delete().eq("recipe_id", id);
  if (items.length) {
    const { error: itemErr } = await supabase.from("recipe_items").insert(items.map((it, position) => ({ recipe_id: id, food_id: it.food_id, grams: it.grams, position })));
    if (itemErr) return { error: "The ingredients didn't save. Please try again." };
  }
  refreshOwn(id);
  return {};
}

/** Delete one of their own recipes. Anything already logged from it stays in the diary. */
export async function deleteOwnRecipe(form: FormData) {
  const { supabase, user } = await requireProfile();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) await supabase.from("recipes").delete().eq("id", id.data).eq("owner_id", user.id);
  refreshOwn();
  redirect("/app/food/recipes?deleted=1");
}
