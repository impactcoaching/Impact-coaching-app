import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { dayTypeLabel, showsKj, type Food } from "@/lib/nutrition";
import { deleteOwnDay } from "@/app/actions/own-plans";
import { ownDaysOn } from "@/lib/own-days";
import { OwnDayBuilder, type BuilderMeal, type BaseDay } from "./OwnDayBuilder";

type Row = {
  id: string;
  name: string;
  week: number | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  client_made?: boolean;
  based_on?: string | null;
  plan_meals: { name: string; position: number; plan_meal_items: { food_id: string; grams: number; position: number; food: Food | null }[] }[];
};

const DEFAULT_MEALS = ["Breakfast", "Lunch", "Dinner", "Before bed"];

/** Build or edit one of a client's own days. */
export default async function OwnDayPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, user, profile } = await requireClientView();
  if (!(await ownDaysOn(supabase, profile))) redirect("/app/food");
  const isNew = id === "new";
  const { data: plan } = await supabase.from("nutrition_plans").select("id").eq("client_id", user.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!plan) redirect("/app/food/days");
  const [{ data: dayRows }, { data: foods }, { data: recentLogs }, { data: lastWeight }, { data: intake }] = await Promise.all([
    supabase.from("day_types").select("*, plan_meals(name, position, plan_meal_items(food_id, grams, position, food:foods(*)))").eq("plan_id", plan.id).order("position"),
    supabase.from("foods").select("*").or(`owner_id.is.null,owner_id.eq.${user.id}`).order("name"),
    supabase.from("food_logs").select("food_id").eq("client_id", user.id).not("food_id", "is", null).order("created_at", { ascending: false }).limit(60),
    supabase.from("weight_logs").select("weight_kg").eq("client_id", user.id).order("log_date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("client_intake").select("start_weight_kg").eq("client_id", user.id).maybeSingle(),
  ]);
  const days = (dayRows ?? []) as unknown as Row[];
  const adams = days.filter((d) => !d.client_made);
  const editing = isNew ? null : days.find((d) => d.id === id && d.client_made);
  if (!isNew && !editing) notFound();
  const source = editing ?? (sp.from ? adams.find((d) => d.id === sp.from) : null) ?? null;

  const all = new Map(((foods ?? []) as Food[]).map((f) => [f.id, f]));
  days.forEach((d) => d.plan_meals.forEach((m) => m.plan_meal_items.forEach((it) => it.food && all.set(it.food.id, it.food))));
  const recent = [...new Set((recentLogs ?? []).map((r) => r.food_id as string))]
    .slice(0, 12)
    .map((fid) => all.get(fid))
    .filter((f): f is Food => !!f);

  const meals: BuilderMeal[] = source
    ? [...source.plan_meals]
        .sort((a, b) => a.position - b.position)
        .map((m) => ({
          name: m.name,
          items: [...m.plan_meal_items].sort((a, b) => a.position - b.position).filter((it) => all.has(it.food_id)).map((it) => ({ food_id: it.food_id, grams: Number(it.grams) })),
        }))
    : DEFAULT_MEALS.map((name) => ({ name, items: [] }));
  const bases: BaseDay[] = adams.map((d) => ({ id: d.id, label: dayTypeLabel(d), kcal: d.kcal, protein_g: d.protein_g, carbs_g: d.carbs_g, fat_g: d.fat_g }));
  const startBase = editing?.based_on ?? source?.id ?? bases[0]?.id ?? "";
  const kg = Number(lastWeight?.weight_kg ?? intake?.start_weight_kg ?? 0) || null;

  return (
    <>
      <Link href="/app/food/days" className="small" style={{ textDecoration: "none" }}>
        ‹ My own days
      </Link>
      <span className="eyebrow">My own days</span>
      <h1>
        {isNew ? "Build a day" : "Edit day"}
        <span>{source && isNew ? `from ${dayTypeLabel(source)}` : "your food"}</span>
      </h1>
      <OwnDayBuilder
        id={isNew ? null : id}
        startName={editing?.name ?? (source ? `My ${source.name.toLowerCase()}` : "")}
        startBase={startBase}
        bases={bases}
        startMeals={meals}
        foods={[...all.values()]}
        recent={recent}
        country={profile.country}
        kj={showsKj(profile.country)}
        kg={kg}
      />
      {!isNew ? (
        <form action={deleteOwnDay}>
          <input type="hidden" name="day_id" value={id} />
          <button className="btn small" style={{ width: "100%" }}>
            Delete this day
          </button>
        </form>
      ) : null}
    </>
  );
}
