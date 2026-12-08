import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { ownDaysOn } from "@/lib/own-days";
import { loadMealOptions } from "@/lib/meal-options-server";
import { addDays, pickDayType, todayIn, type DayType, type Food } from "@/lib/nutrition";
import { Shopping, type StockRow } from "./Shopping";

type DayRow = Omit<DayType, "meals"> & {
  id: string;
  client_made?: boolean;
  plan_meals: { id: string; name: string; notes: string | null; position: number; plan_meal_items: { food_id: string; grams: number; position: number }[] }[];
};

/** Shopping list from the plan's next 7 days, and what's remaining at home. Tucked behind a link on Food. */
export default async function ShoppingPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { supabase, user, profile, readOnly } = await requireClientView();
  const sp = await searchParams;
  const tab = sp.tab === "stock" ? "stock" : "list";
  const today = todayIn(profile.time_zone);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i));

  const [{ data: plan }, { data: chosen }, stockRes, { data: library }] = await Promise.all([
    supabase.from("nutrition_plans").select("id, style, created_at").eq("client_id", user.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("nutrition_days").select("log_date, day_type_id").eq("client_id", user.id).gte("log_date", today).lte("log_date", dates[6]),
    supabase.from("food_stock").select("food_id, grams, food:foods(*)").eq("client_id", user.id),
    supabase.from("foods").select("*").or(`owner_id.is.null,owner_id.eq.${user.id}`).order("name").limit(3000),
  ]);
  const needsSql = !!stockRes.error;

  const { data: dayRows } =
    plan && plan.style === "plan"
      ? await supabase
          .from("day_types")
          .select("*, plan_meals(id, name, notes, position, plan_meal_items(food_id, grams, position))")
          .eq("plan_id", plan.id)
          .order("position")
      : { data: null };
  const rows = (dayRows ?? []) as unknown as DayRow[];
  const ownOn = rows.some((d) => d.client_made) ? await ownDaysOn(supabase, profile) : true;
  const mealOptions = await loadMealOptions(supabase, rows.flatMap((d) => d.plan_meals.map((m) => m.id)));
  const dayTypes: DayType[] = rows
    .filter((d) => ownOn || !d.client_made)
    .map(({ plan_meals, ...d }) => ({
      ...d,
      meals: [...plan_meals]
        .sort((a, b) => a.position - b.position)
        .map((m) => ({
          id: m.id,
          name: m.name,
          notes: m.notes,
          items: [...m.plan_meal_items].sort((a, b) => a.position - b.position).map((it) => ({ food_id: it.food_id, grams: Number(it.grams) })),
          options: mealOptions.get(m.id) ?? [],
        })),
    }));
  const hasMeals = dayTypes.some((d) => d.meals.some((m) => m.items.length));
  const planStart = (plan?.created_at as string | undefined)?.slice(0, 10) ?? null;
  const picked = new Map((chosen ?? []).map((r) => [r.log_date as string, r.day_type_id as string | null]));
  const days = hasMeals
    ? dates.map((date) => {
        const d = pickDayType(dayTypes, date, picked.get(date), planStart);
        return { date, dayTypeId: d?.id ?? null };
      })
    : [];

  // Every food the plan, its options or the stock use, plus the library for adding to stock.
  const foods = new Map(((library ?? []) as Food[]).map((f) => [f.id, f]));
  const stock: StockRow[] = [];
  for (const r of (stockRes.data ?? []) as unknown as { food_id: string; grams: number; food: Food | null }[]) {
    if (r.food) foods.set(r.food.id, r.food);
    stock.push({ food_id: r.food_id, grams: Number(r.grams) });
  }
  const missing = [
    ...new Set(dayTypes.flatMap((d) => d.meals.flatMap((m) => [m.items, ...(m.options ?? []).map((o) => o.items)].flat().map((it) => it.food_id)))),
  ].filter((id) => !foods.has(id));
  if (missing.length) {
    const { data: extra } = await supabase.from("foods").select("*").in("id", missing);
    ((extra ?? []) as Food[]).forEach((f) => foods.set(f.id, f));
  }

  return (
    <>
      <Link href="/app/food" className="small" style={{ textDecoration: "none" }}>
        ‹ Food
      </Link>
      <span className="eyebrow">Food</span>
      <h1>{tab === "stock" ? "Stock" : "Shopping list"}</h1>
      <nav className="seg" aria-label="Shopping list or stock">
        <Link href="/app/food/shopping" className={tab === "list" ? "on" : ""} aria-current={tab === "list" ? "page" : undefined}>
          Shopping list
        </Link>
        <Link href="/app/food/shopping?tab=stock" className={tab === "stock" ? "on" : ""} aria-current={tab === "stock" ? "page" : undefined}>
          Stock
        </Link>
      </nav>
      {needsSql ? <p className="alert">Stock needs a quick update before it can be used. The shopping list still works.</p> : null}
      <Shopping
        key={tab}
        tab={tab}
        userId={user.id}
        today={today}
        days={days}
        dayTypes={dayTypes}
        foods={[...foods.values()]}
        stock={stock}
        stockOn={!needsSql}
        readOnly={readOnly}
      />
    </>
  );
}
