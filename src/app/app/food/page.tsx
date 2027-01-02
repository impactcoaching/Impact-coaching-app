import { clientNote } from "@/lib/notes";
import Link from "next/link";
import { ownDaysOn } from "@/lib/own-days";
import { loadMealOptions } from "@/lib/meal-options-server";
import { requireClientView } from "@/lib/auth";
import { loadFeatures } from "@/lib/features-server";
import { currentPeakWeek } from "@/lib/peak-server";
import { aiEnabled } from "@/lib/ai";
import { peakDate, peakLabel } from "@/lib/peak";
import { addDays, isDate, menuWeekFor, menuWeeks, pickDayType, showsKj, todayIn, type DayType, type Food, type Style } from "@/lib/nutrition";
import { Diary, type LogRow, type SavedMeal } from "./Diary";
import { SupplementsList } from "@/components/SupplementsList";
import { readSupplements } from "@/lib/supplements";
import { getBrand } from "@/lib/brand-server";
import { guideHref } from "@/lib/new-client-guide";
import { hasGuide } from "@/lib/new-client-guide-server";
import { loadClientRecipes, loadOwnRecipes, recipeFoods } from "@/lib/recipes-server";

type DayRow = Omit<DayType, "meals"> & {
  id: string;
  plan_meals: {
    id: string;
    name: string;
    notes: string | null;
    position: number;
    plan_meal_items: { food_id: string; grams: number; position: number; food: Food | null }[];
  }[];
};

export default async function FoodPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { COACH_NAME } = await getBrand();
  const { supabase, user, profile } = await requireClientView();
  const guide = await hasGuide(profile);
  const sp = await searchParams;
  const today = todayIn(profile.time_zone);
  const date = isDate(sp.d) ? sp.d : today;
  const kj = showsKj(profile.country);

  // Speed: everything that doesn't depend on the plan is fetched in one go.
  const [
    { data: plan },
    { data: foods },
    { data: logs },
    { data: day },
    { data: recentLogs },
    { data: outs },
    { data: intake },
    { data: settings },
    { data: savedRows },
    { data: yLogs },
    { data: weekLogsAll },
    f,
    ownOn,
    peak,
  ] = await Promise.all([
    supabase.from("nutrition_plans").select("id, style, notes, created_at").eq("client_id", user.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("foods").select("*").or(`owner_id.is.null,owner_id.eq.${user.id}`).order("name"),
    supabase.from("food_logs").select("*").eq("client_id", user.id).eq("log_date", date).order("created_at"),
    supabase.from("nutrition_days").select("*").eq("client_id", user.id).eq("log_date", date).maybeSingle(),
    supabase.from("food_logs").select("food_id").eq("client_id", user.id).not("food_id", "is", null).order("created_at", { ascending: false }).limit(60),
    supabase.from("eating_out").select("id, note, coach_reply, replied_at, created_at").eq("client_id", user.id).order("created_at", { ascending: false }).limit(3),
    supabase.from("client_intake").select("*").eq("client_id", user.id).maybeSingle(),
    supabase.from("client_settings").select("supplements").eq("client_id", user.id).maybeSingle(),
    // Saved meals (needs SQL 0036; empty until it's run) and yesterday's meals, for "Same as yesterday".
    supabase.from("saved_meals").select("id, name, items").eq("client_id", user.id).order("created_at", { ascending: false }).limit(60),
    supabase.from("food_logs").select("meal, food_id, grams").eq("client_id", user.id).eq("log_date", addDays(date, -1)).not("food_id", "is", null).order("created_at").limit(200),
    // Before there's a plan, how many of the last 7 days they've logged.
    supabase.from("food_logs").select("log_date").eq("client_id", user.id).gte("log_date", addDays(today, -6)).lte("log_date", today).limit(500),
    // Feature switches (0075).
    loadFeatures(supabase, user.id),
    // Own days (0040/0053). If Adam has switched them off, theirs drop out of the diary's day picker too.
    ownDaysOn(supabase, profile),
    currentPeakWeek(supabase, user.id, today),
  ]);
  const saved: SavedMeal[] = (savedRows ?? []).map((r) => ({ id: r.id as string, name: r.name as string, items: (r.items as SavedMeal["items"]) ?? [] }));
  const yesterday: Record<string, SavedMeal["items"]> = {};
  for (const l of yLogs ?? []) if (l.food_id && l.grams) (yesterday[l.meal as string] ??= []).push({ food_id: l.food_id as string, grams: Number(l.grams) });
  // Before there's a plan, show how many of the last 7 days they've logged.
  const weekLogs = plan ? null : weekLogsAll;
  const loggedDays = [...new Set((weekLogs ?? []).map((r) => r.log_date as string))];

  // Recipe library (0067): the recipes they can see. Empty before the SQL.
  // Their own recipes (0093) too, whether or not they have a plan.
  const [{ data: dayRows }, { recipes }, { recipes: myRecipes }] = await Promise.all([
    plan
      ? supabase
          .from("day_types")
          .select("*, plan_meals(id, name, notes, position, plan_meal_items(food_id, grams, position, food:foods(*)))")
          .eq("plan_id", plan.id)
          .order("position")
      : Promise.resolve({ data: null }),
    plan ? loadClientRecipes(supabase, profile) : Promise.resolve({ recipes: [] }),
    loadOwnRecipes(supabase, user.id),
  ]);

  // Which plan meals were made from a recipe, meal options 2 to 5 (0070), and the recipes' foods.
  const mealIds = ((dayRows ?? []) as unknown as DayRow[]).flatMap((d) => d.plan_meals.map((m) => m.id));
  const [{ data: links }, mealOptions, recipeFoodList] = await Promise.all([
    mealIds.length ? supabase.from("plan_meals").select("id, recipe_id, recipe_servings").in("id", mealIds).not("recipe_id", "is", null) : Promise.resolve({ data: null }),
    loadMealOptions(supabase, mealIds),
    recipeFoods(supabase, [...recipes, ...myRecipes]),
  ]);
  const linkOf = new Map(((links ?? []) as { id: string; recipe_id: string; recipe_servings: number | null }[]).map((l) => [l.id, l]));

  const planFoods = new Map<string, Food>();
  const dayTypes: DayType[] = ((dayRows ?? []) as unknown as DayRow[]).filter((d) => ownOn || !(d as { client_made?: boolean }).client_made).map(({ plan_meals, ...d }) => ({
    ...d,
    meals: [...plan_meals]
      .sort((a, b) => a.position - b.position)
      .map((m) => ({
        id: m.id,
        name: m.name,
        notes: m.notes,
        recipe_id: linkOf.get(m.id)?.recipe_id ?? null,
        recipe_servings: linkOf.get(m.id)?.recipe_servings != null ? Number(linkOf.get(m.id)!.recipe_servings) : null,
        items: [...m.plan_meal_items]
          .sort((a, b) => a.position - b.position)
          .map((it) => {
            if (it.food) planFoods.set(it.food.id, it.food);
            return { food_id: it.food_id, grams: Number(it.grams) };
          }),
        options: mealOptions.get(m.id) ?? [],
      })),
  }));
  const ownDays = ((dayRows ?? []) as { client_made?: boolean }[]).filter((d) => d.client_made).length;
  const planStart = (plan?.created_at as string | undefined)?.slice(0, 10) ?? null;
  const current = pickDayType(dayTypes, date, day?.day_type_id, planStart);
  const weeks = menuWeeks(dayTypes);
  const menuWeek = menuWeekFor(dayTypes, planStart, date);

  // Foods: the library plus any plan foods, and the most recent ones first.
  const all = new Map(((foods ?? []) as Food[]).map((f) => [f.id, f]));
  planFoods.forEach((f, id) => all.set(id, f));
  for (const f of recipeFoodList) if (!all.has(f.id)) all.set(f.id, f);
  const optionIds = [...new Set([...mealOptions.values()].flat().flatMap((o) => o.items.map((it) => it.food_id)))].filter((id) => !all.has(id));
  if (optionIds.length) {
    const { data: extra } = await supabase.from("foods").select("*").in("id", optionIds);
    ((extra ?? []) as Food[]).forEach((f) => all.set(f.id, f));
  }
  const recentIds = [...new Set((recentLogs ?? []).map((r) => r.food_id as string))].slice(0, 12);
  const recent = recentIds.map((id) => all.get(id)).filter((f): f is Food => !!f);

  const peakDay = peak?.days.find((d) => peakDate(peak.week.show_date, d.day_offset) === date) ?? null;

  return (
    <>
      {peakDay && f.peak ? (
        <Link href="/app/peak" className="alert ok" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <b>Peak week: {peakLabel(peakDay.day_offset).toLowerCase()}.</b> Follow {COACH_NAME}&apos;s peak week plan for today&apos;s carbs, water and sodium. See the plan →
        </Link>
      ) : null}
      {ownOn && plan ? (
        <Link href="/app/food/days" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <span className="eyebrow">My own days</span>
            <span className="muted small">{ownDays ? `${ownDays} saved` : "optional"}</span>
          </div>
          <span className="small muted">Prefer your own foods? Build a day around your targets, or copy one of {COACH_NAME}&apos;s and make it yours.</span>
          <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
            {current && (current as { client_made?: boolean }).client_made ? `Today: ${current.name} ›` : "My own days ›"}
          </span>
        </Link>
      ) : null}
    <Diary
      key={date}
      userId={user.id}
      date={date}
      today={today}
      country={profile.country}
      kj={kj}
      style={(plan?.style as Style | undefined) ?? null}
      planNotes={clientNote(plan?.notes)}
      dayTypes={dayTypes}
      current={current}
      menu={weeks > 1 ? { week: menuWeek, of: weeks } : null}
      logs={(logs ?? []) as LogRow[]}
      water={day?.water_ml ?? 0}
      portions={(day?.portions as Record<string, number> | null) ?? {}}
      foods={[...all.values()]}
      recent={recent}
      outs={outs ?? []}
      aiOn={f.eatout && aiEnabled() && profile.status !== "trial" && profile.status !== "self_guided"}
      trial={profile.status === "trial"}
      loggedDays={loggedDays}
      saved={saved}
      yesterday={yesterday}
      dietaryNeeds={(intake?.dietary_needs as string | null | undefined) ?? null}
      eats={(intake?.eats as string | null | undefined) ?? null}
      allergies={(intake?.allergies as string[] | null | undefined) ?? []}
      recipes={recipes}
      myRecipes={myRecipes}
      showWater={f.water}
      guide={guide}
    />
      {f.supps && profile.status !== "trial" && profile.status !== "self_guided" ? <SupplementsList items={readSupplements(settings)} /> : null}
      {guide ? (
        <Link href={guideHref("logging-food")} className="shop-link">
          <span>How to weigh and log food</span>
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}
      {guide && plan?.style !== "plan" ? (
        <Link href={guideHref("flavour")} className="shop-link">
          <span>Spices and sauces: what can I add?</span>
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}
      <Link href="/app/food/recipes" className="shop-link">
        <span>My recipes{myRecipes.length ? ` (${myRecipes.length})` : ""}</span>
        <span aria-hidden="true">›</span>
      </Link>
      {f.shopping ? (
        <Link href="/app/food/shopping" className="shop-link">
          <span>Shopping list &amp; stock</span>
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}
    </>
  );
}
