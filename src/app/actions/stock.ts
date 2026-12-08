"use server";

// Food stock (0072_shopping_stock.sql): what a client has remaining at home. Logging food takes it off (a trigger
// on food_logs); these actions are for adding a shop and fixing amounts by hand.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClientView } from "@/lib/auth";
import { COACH_NAME } from "@/lib/brand";

const NEEDS_SQL = `This needs a quick update on ${COACH_NAME}'s side first. Please try again later.`;
const errText = (e: { code?: string } | null) =>
  e?.code === "42P01" || e?.code === "PGRST205" || e?.code === "42703" || e?.code === "PGRST204" ? NEEDS_SQL : "Couldn't save that. Please try again.";

const item = z.object({ food_id: z.string().uuid(), grams: z.number().min(0).max(100000) });

async function client() {
  const ctx = await requireClientView();
  if (ctx.readOnly) return { error: "You're viewing as the client, so this can't be changed." } as const;
  return { ctx } as const;
}

/** Set how much of a food is remaining. */
export async function setStock(input: { food_id: string; grams: number }): Promise<{ error?: string }> {
  const p = item.safeParse(input);
  if (!p.success) return { error: "That amount doesn't look right." };
  const c = await client();
  if ("error" in c) return { error: c.error };
  const { supabase, user } = c.ctx;
  const { error } = await supabase
    .from("food_stock")
    .upsert({ client_id: user.id, food_id: p.data.food_id, grams: Math.round(p.data.grams * 10) / 10, updated_at: new Date().toISOString() }, { onConflict: "client_id,food_id" });
  if (error) return { error: errText(error) };
  revalidatePath("/app/food/shopping");
  return {};
}

/** Add a shop: each food's grams go on top of what's remaining. */
export async function addStock(input: { food_id: string; grams: number }[]): Promise<{ error?: string }> {
  const p = z.array(item).min(1).max(200).safeParse(input);
  if (!p.success) return { error: "Nothing to add." };
  const c = await client();
  if ("error" in c) return { error: c.error };
  const { supabase, user } = c.ctx;
  const ids = [...new Set(p.data.map((i) => i.food_id))];
  const { data: have, error: readErr } = await supabase.from("food_stock").select("food_id, grams").eq("client_id", user.id).in("food_id", ids);
  if (readErr) return { error: errText(readErr) };
  const now = new Map((have ?? []).map((r) => [r.food_id as string, Number(r.grams)]));
  const add = new Map<string, number>();
  for (const i of p.data) add.set(i.food_id, (add.get(i.food_id) ?? 0) + i.grams);
  const rows = [...add].map(([food_id, g]) => ({
    client_id: user.id,
    food_id,
    grams: Math.min(100000, Math.round(((now.get(food_id) ?? 0) + g) * 10) / 10),
    updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase.from("food_stock").upsert(rows, { onConflict: "client_id,food_id" });
  if (error) return { error: errText(error) };
  revalidatePath("/app/food/shopping");
  return {};
}

/** Stop keeping track of a food. */
export async function removeStock(foodId: string): Promise<{ error?: string }> {
  if (!z.string().uuid().safeParse(foodId).success) return { error: "Couldn't remove that." };
  const c = await client();
  if ("error" in c) return { error: c.error };
  const { supabase, user } = c.ctx;
  const { error } = await supabase.from("food_stock").delete().eq("client_id", user.id).eq("food_id", foodId);
  if (error) return { error: errText(error) };
  revalidatePath("/app/food/shopping");
  return {};
}
