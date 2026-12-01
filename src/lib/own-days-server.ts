// When Adam changes the targets on one of his days, a client's own days built on it follow (0040/0053): the same
// targets, and their carb and fat foods scaled so the day still adds up. Protein foods never change.
import type { SupabaseClient } from "@supabase/supabase-js";

type Base = { id: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; fibre_g: number | null; palms: number | null; fists: number | null; cupped: number | null; thumbs: number | null };
const TARGETS = "id, kcal, protein_g, carbs_g, fat_g, fibre_g, palms, fists, cupped, thumbs";

/** Before Adam saves: the targets of his days as they are now, to compare after. */
export async function baseTargets(db: SupabaseClient, planId: string) {
  const { data } = await db.from("day_types").select(TARGETS).eq("plan_id", planId).eq("client_made", false).order("position");
  return new Map(((data ?? []) as Base[]).map((d) => [d.id, d]));
}

/** After Adam saves: copy changed targets onto own days built on them and rescale their carb and fat foods. */
export async function syncOwnDays(db: SupabaseClient, planId: string, clientId: string, before: Map<string, Base>) {
  const after = await baseTargets(db, planId);
  const { data: own } = await db.from("day_types").select("id, based_on, kcal").eq("plan_id", planId).eq("client_made", true);
  for (const d of (own ?? []) as { id: string; based_on: string | null; kcal: number | null }[]) {
    let b = d.based_on ? after.get(d.based_on) : null;
    const was = d.based_on ? before.get(d.based_on) : null;
    if (!b || !was) {
      // Adam removed the day it was built on: it follows his first day now.
      b = after.values().next().value ?? null;
      if (!b) continue;
      const { id: baseId, ...t } = b;
      await db.from("day_types").update({ ...t, based_on: baseId }).eq("id", d.id).eq("client_id", clientId);
      await rescaleFoods(db, d.id, clientId, (b.kcal ?? 0) - (d.kcal ?? 0));
      continue;
    }
    const same = (Object.keys(b) as (keyof Base)[]).every((k) => b[k] === was[k]);
    if (same) continue;
    const { id: _id, ...targets } = b;
    void _id;
    await db.from("day_types").update(targets).eq("id", d.id).eq("client_id", clientId);
    await rescaleFoods(db, d.id, clientId, (b.kcal ?? 0) - (was.kcal ?? 0));
  }
}

/** Scale the carb and fat foods (under 40% of calories from protein) in one own day by a calorie change. */
async function rescaleFoods(db: SupabaseClient, dayId: string, clientId: string, delta: number) {
  if (!delta) return;
  const { data: meals } = await db.from("plan_meals").select("id, plan_meal_items(id, grams, foods(kcal, protein_g))").eq("day_type_id", dayId);
  type Item = { id: string; grams: number; foods: { kcal: number; protein_g: number } | null };
  const items = (meals ?? []).flatMap((m) => (m.plan_meal_items as unknown as Item[]) ?? []);
  const other = items.filter((it) => it.foods && Number(it.foods.kcal) > 0 && (4 * Number(it.foods.protein_g)) / Number(it.foods.kcal) < 0.4);
  const otherK = other.reduce((a, it) => a + (Number(it.grams) / 100) * Number(it.foods!.kcal), 0);
  if (otherK <= 0) return;
  const f = Math.min(1.6, Math.max(0.4, (otherK + delta) / otherK));
  for (const it of other) {
    const grams = Math.max(5, Math.round((Number(it.grams) * f) / 5) * 5);
    if (grams !== Number(it.grams)) await db.from("plan_meal_items").update({ grams }).eq("id", it.id).eq("client_id", clientId);
  }
}

/**
 * Adam makes a new plan live: the client's own days move into it, following the day with the same name (else his
 * first day), with its targets, and their carb and fat foods rescaled to match.
 */
export async function moveOwnDays(db: SupabaseClient, clientId: string, planId: string) {
  const { data: own } = await db.from("day_types").select("id, plan_id, based_on, kcal").eq("client_id", clientId).eq("client_made", true).neq("plan_id", planId);
  if (!own?.length) return;
  const { data: targets } = await db.from("day_types").select(`${TARGETS}, name, position`).eq("plan_id", planId).eq("client_made", false).order("position");
  const bases = (targets ?? []) as (Base & { name: string })[];
  if (!bases.length) return;
  const oldIds = [...new Set(own.map((d) => d.based_on).filter((x): x is string => !!x))];
  const { data: olds } = oldIds.length ? await db.from("day_types").select("id, name").in("id", oldIds) : { data: [] };
  const oldName = new Map(((olds ?? []) as { id: string; name: string }[]).map((o) => [o.id, o.name.trim().toLowerCase()]));
  for (const d of own as { id: string; based_on: string | null; kcal: number | null }[]) {
    const nm = d.based_on ? oldName.get(d.based_on) : undefined;
    const b = bases.find((x) => x.name.trim().toLowerCase() === nm) ?? bases[0];
    const { id: baseId, name: _n, ...rest } = b as Base & { name: string; position?: number };
    void _n;
    const { position: _p, ...t } = rest as typeof rest & { position?: number };
    void _p;
    const { error } = await db.from("day_types").update({ ...t, plan_id: planId, based_on: baseId }).eq("id", d.id).eq("client_id", clientId);
    if (!error) await rescaleFoods(db, d.id, clientId, (b.kcal ?? 0) - (d.kcal ?? 0));
  }
}
