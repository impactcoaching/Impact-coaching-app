import type { SupabaseClient } from "@supabase/supabase-js";
import { planDiet, suggestSwaps, type Food } from "@/lib/nutrition";
import type { PlanCheckData } from "@/components/PlanCheck";

/** Everything the "Anything you'd like to change?" card needs, for a self-guided client. Null before 0045 is run. */
export async function loadPlanCheck(supabase: SupabaseClient, userId: string, country: string | null): Promise<PlanCheckData | null> {
  const [{ data: changes, error }, { data: prog }, { data: plan }, { data: intake }, { data: gym }] = await Promise.all([
    supabase.from("sg_plan_changes").select("id, area, kind, summary, undone_at, created_at").eq("client_id", userId).order("created_at", { ascending: false }).limit(12),
    supabase
      .from("programmes")
      .select("id, workouts(name, position, workout_exercises(id, position, exercises(name)))")
      .eq("client_id", userId)
      .eq("is_live", true)
      .eq("client_made", false)
      .not("template_name", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("nutrition_plans")
      .select("id, day_types(client_made, plan_meals(plan_meal_items(food_id, grams)))")
      .eq("client_id", userId)
      .eq("is_live", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("client_intake").select("competes, days_per_week, injury_areas, eats, dietary_needs, allergies").eq("client_id", userId).maybeSingle(),
    supabase.from("gyms").select("equipment").eq("client_id", userId).order("is_main", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) return null;

  // Each exercise once, in programme order.
  type W = { name: string; position: number; workout_exercises: { id: string; position: number; exercises: { name: string } | null }[] };
  const seen = new Set<string>();
  const exercises: PlanCheckData["exercises"] = [];
  for (const w of ((prog?.workouts as unknown as W[]) ?? []).sort((a, b) => a.position - b.position))
    for (const we of [...w.workout_exercises].sort((a, b) => a.position - b.position)) {
      const n = we.exercises?.name;
      if (!n || seen.has(n)) continue;
      seen.add(n);
      exercises.push({ id: we.id, name: n, workout: w.name });
    }

  // Each food in Adam's days once, with up to 3 swaps worked out the way the diary's Swap does it.
  type D = { client_made: boolean; plan_meals: { plan_meal_items: { food_id: string; grams: number }[] }[] };
  const items = ((plan?.day_types as unknown as D[]) ?? []).filter((d) => !d.client_made).flatMap((d) => d.plan_meals.flatMap((m) => m.plan_meal_items));
  const firstGrams = new Map<string, number>();
  items.forEach((it) => firstGrams.has(it.food_id) || firstGrams.set(it.food_id, Number(it.grams)));
  let foods: PlanCheckData["foods"] = [];
  if (firstGrams.size) {
    const { data: lib } = await supabase.from("foods").select("*").or(`owner_id.is.null,owner_id.eq.${userId}`);
    const all = (lib ?? []) as Food[];
    const byId = new Map(all.map((f) => [f.id, f]));
    const diet = planDiet(intake?.eats, intake?.dietary_needs, [...firstGrams.keys()].map((k) => byId.get(k)));
    foods = [...firstGrams.entries()]
      .map(([fid, grams]) => {
        const f = byId.get(fid);
        if (!f) return null;
        const swaps = suggestSwaps(f, grams, all, { diet, country, match: "macro", allergies: (intake?.allergies as string[] | null) ?? [], max: 3 })
          .slice(0, 3)
          .map((s) => ({ id: s.food.id, name: s.food.name, factor: Math.round((s.grams / grams) * 1000) / 1000, grams: s.grams }));
        return { id: fid, name: f.name, grams, swaps };
      })
      .filter((x): x is NonNullable<typeof x> => !!x && x.swaps.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const kit = (gym?.equipment as string[] | null) ?? [];
  return {
    changes: (changes ?? []) as PlanCheckData["changes"],
    exercises,
    foods,
    hasMeals: items.length > 0,
    competes: !!intake?.competes,
    days: (intake?.days_per_week as number | null) ?? 3,
    place: ["cable", "pulldown", "legpress", "legcurl"].every((k) => kit.includes(k)) ? "gym" : "home",
    sore: (intake?.injury_areas as string[] | null) ?? [],
    eats: (intake?.eats as string | null) ?? "everything",
  };
}
