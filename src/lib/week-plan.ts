// A client's food plan for the next 7 days: shared by the week page (/app/food/week) and its PDF, so both always match.
import { optionName, pickedMeal } from "./meal-options";
import { addDays, amountText, cookedText, dayTypeLabel, forGrams, isDate, PORTIONS, sum, toKj, type DayType, type Food, type PlanMeal } from "./nutrition";
import { clientNote } from "./notes";

export const WEEK_DAYS = 7;
export const weekDates = (from: string) => Array.from({ length: WEEK_DAYS }, (_, i) => addDays(from, i));

/** Which meal option they're having: date, then meal index, then option (0 = option 1). */
export type WeekPicks = Record<string, Record<number, number>>;

/** Where the Food page, shopping list and week page keep a day's picks on the phone. */
export const picksKey = (userId: string, date: string, dayTypeId: string | null | undefined) => `impact-picks:${userId}:${date}:${dayTypeId ?? ""}`;

/**
 * One date of the plan. typeId: the kind of day it is, or null when nothing says which (no weekday set by the coach and
 * nothing picked), so the client picks from choices. peak: "3 days out" when it falls in a live peak week.
 */
export type PlanDay = { date: string; typeId: string | null; choices: { id: string; name: string }[]; peak: string | null };

export type WeekItem = { food: string; amount: string; cooked: string };
export type WeekMeal = { name: string; notes: string | null; kcal: number; items: WeekItem[]; options: string[]; pick: number };
type Row = { label: string; value: string };
/** A kind of day (e.g. Training day), ready to show. */
export type WeekMenu = { type: string; targets: Row[]; portions: Row[]; notes: string | null; meals: WeekMeal[] };
/** weekday and day: "Friday" and "1 January". menu is null while the client hasn't said what kind of day it is. */
export type WeekDay = { date: string; weekday: string; day: string; peak: string | null; menu: WeekMenu | null };
export type WeekView = {
  days: WeekDay[];
  /** The menus to choose from on days that aren't decided yet, each shown once. Empty when every day is.
   *  when: "Mon, Tue or Wed" if a menu only covers some of those days (the weekly menu changes on a Monday). */
  toPick: { menu: WeekMenu; when: string | null }[];
};

const n = (x: number) => Math.round(x).toLocaleString("en-GB");
const fmt = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** "1 January to 7 January" */
export const weekRange = (from: string) => `${fmt(from, { day: "numeric", month: "long" })} to ${fmt(addDays(from, WEEK_DAYS - 1), { day: "numeric", month: "long" })}`;

/** One meal as it'll be eaten, with the option they picked. */
function mealView(m: PlanMeal, pick: number, byId: Map<string, Food>): WeekMeal {
  const eaten = pickedMeal(m, pick);
  const rows = eaten.items.flatMap((it) => (byId.has(it.food_id) ? [{ f: byId.get(it.food_id)!, grams: it.grams }] : []));
  return {
    name: m.name,
    notes: clientNote(eaten.notes),
    kcal: sum(rows.map((r) => forGrams(r.f, r.grams))).kcal,
    items: rows.map(({ f, grams }) => ({ food: f.brand ? `${f.name} (${f.brand})` : f.name, amount: amountText(f, grams), cooked: cookedText(f, grams) })),
    options: m.options?.length ? [optionName(m.items, byId), ...m.options.map((o) => o.name)] : [],
    pick,
  };
}

/** A kind of day as text. meals: the day's own picks, or every option written out when it isn't tied to a date. */
function menuView(d: DayType, byId: Map<string, Food>, picks: Record<number, number> | null, kj: boolean, peak: boolean): WeekMenu {
  const targets: Row[] = [];
  if (d.kcal) targets.push({ label: "Energy", value: `${n(d.kcal)} kcal${kj ? ` · ${n(toKj(d.kcal))} kJ` : ""}` });
  if (d.protein_g) targets.push({ label: "Protein", value: `${n(d.protein_g)} g` });
  if (d.carbs_g) targets.push({ label: "Carbs", value: `${n(d.carbs_g)} g` });
  if (d.fat_g) targets.push({ label: "Fat", value: `${n(d.fat_g)} g` });
  // Water and sodium are only ever set by the coach. In peak week the peak plan's figures are the ones to follow, so these stay out.
  if (d.water_ml && !peak) targets.push({ label: "Water", value: `${(d.water_ml / 1000).toLocaleString("en-GB")} L` });
  if (d.sodium_mg && !peak) targets.push({ label: "Sodium", value: `${n(d.sodium_mg)} mg` });
  return {
    type: dayTypeLabel(d),
    targets,
    portions: PORTIONS.filter((p) => d[p.key]).map((p) => ({ label: `${p.label} of ${p.what}`, value: String(Number(d[p.key])) })),
    notes: clientNote(d.notes),
    meals: d.meals.flatMap((m, mi) => {
      const count = m.options?.length ?? 0;
      if (!picks)
        return Array.from({ length: count + 1 }, (_, k) => {
          const v = mealView(m, k, byId);
          return { ...v, name: count ? `${m.name} · option ${k + 1}` : m.name, options: [] };
        });
      const want = picks[mi];
      return [mealView(m, typeof want === "number" && Number.isInteger(want) && want > 0 && want <= count ? want : 0, byId)];
    }),
  };
}

/** The week ready to show. Food names, amounts and totals all come out as text. */
export function weekView(days: PlanDay[], types: DayType[], foods: Food[], picks: WeekPicks, kj: boolean): WeekView {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const typeOf = new Map(types.map((t) => [t.id, t]));
  const undecided = days.filter((d) => !d.typeId);
  const open = [...new Set(undecided.flatMap((d) => d.choices.map((c) => c.id)))];
  const when = (id: string) => {
    const on = undecided.filter((d) => d.choices.some((c) => c.id === id)).map((d) => fmt(d.date, { weekday: "short" }));
    return on.length === undecided.length ? null : on.length > 1 ? `${on.slice(0, -1).join(", ")} or ${on[on.length - 1]}` : on[0];
  };
  return {
    days: days.map(({ date, typeId, peak }) => {
      const t = typeId ? typeOf.get(typeId) : null;
      return { date, weekday: fmt(date, { weekday: "long" }), day: fmt(date, { day: "numeric", month: "long" }), peak, menu: t ? menuView(t, byId, picks[date] ?? {}, kj, !!peak) : null };
    }),
    toPick: open.flatMap((id) => (typeOf.has(id) ? [{ menu: menuView(typeOf.get(id)!, byId, null, kj, false), when: when(id) }] : [])),
  };
}

/** What to say on a day with targets but no set meals. */
export const noMealsText = (portions: boolean) => (portions ? "Build each meal from your hand portions, spread across the day." : "No set meals, so eat what suits you and aim for these numbers. Protein first.");

/** Picks as a short web address value for the PDF: "2027-01-01.0.2_2027-01-02.1.1" (date, meal, option). Option 1 is left out. */
export const packPicks = (picks: WeekPicks) =>
  Object.entries(picks)
    .flatMap(([date, m]) => Object.entries(m).filter(([, k]) => k > 0).map(([mi, k]) => `${date}.${mi}.${k}`))
    .join("_");

export function unpackPicks(s: string | null | undefined): WeekPicks {
  const out: WeekPicks = {};
  for (const part of (s ?? "").split("_")) {
    const [date, mi, k] = part.split(".");
    if (isDate(date) && /^\d{1,2}$/.test(mi ?? "") && /^\d$/.test(k ?? "")) (out[date] ??= {})[Number(mi)] = Number(k);
  }
  return out;
}
