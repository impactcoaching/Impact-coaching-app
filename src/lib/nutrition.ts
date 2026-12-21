// Shared nutrition types and maths, used by the coach plan builder and the client diary.

export type Food = {
  id: string;
  name: string;
  brand: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
  sodium_mg: number | null;
  serving_g: number | null;
  serving_name: string | null;
  barcode: string | null;
  source: "generic" | "coach" | "client" | "off" | "foodfiles";
  owner_id: string | null;
  /** Set on the app's own foods (SQL 0028) so Swap can suggest alternatives. */
  food_group?: FoodGroup | null;
  diet?: Diet | null;
  countries?: string[] | null;
  /** Allergies and intolerances the food matters for (SQL 0030), e.g. dairy, gluten, nuts. */
  allergens?: string[] | null;
  /** Grams cooked per gram raw or dry (SQL 0059), e.g. 2.5 for basmati rice, 0.7 for chicken breast. Empty = eaten as weighed. */
  cooked_ratio?: number | null;
  /** A usual pack size (SQL 0072) for the shopping list, e.g. 500 and "500 g pot". */
  pack_g?: number | null;
  pack_name?: string | null;
  /** Foods eaten whole (SQL 0092), e.g. "large egg" or "slice": plans show "2 large eggs" first, with grams beside. serving_g is one unit's weight. */
  unit_name?: string | null;
};

export type FoodGroup = "protein" | "dairy" | "milk" | "cheese" | "shake" | "legume" | "carb" | "fruit" | "veg" | "fat" | "sauce" | "drink" | "other";
/** The strictest diet a food suits. "pescatarian" = fish or shellfish, "any" = meat. */
export type Diet = "vegan" | "vegetarian" | "pescatarian" | "any";

/** A food found on Open Food Facts that isn't saved in our library yet. */
export type FoundFood = Omit<Food, "id" | "owner_id"> & { id: null; owner_id: null };

export type DayType = {
  id?: string;
  name: string;
  weekdays: number[]; // 1 = Monday … 7 = Sunday
  /** Which week of a rotating menu this day type belongs to (1, 2, 3…). Empty = every week. */
  week?: number | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fibre_g: number | null;
  sodium_mg: number | null;
  water_ml: number | null;
  palms: number | null;
  fists: number | null;
  cupped: number | null;
  thumbs: number | null;
  notes: string | null;
  meals: PlanMeal[];
};

/** Options 2 to 5 of a meal (SQL 0070). Option 1 is the meal itself. */
export type MealOption = { name: string; notes: string | null; items: PlanItem[]; recipe_id?: string | null; recipe_servings?: number | null };
/** recipe_id / recipe_servings: the meal was made from a recipe in the library (SQL 0067). */
export type PlanMeal = { id?: string; name: string; notes: string | null; items: PlanItem[]; recipe_id?: string | null; recipe_servings?: number | null; options?: MealOption[] };
export type PlanItem = { food_id: string; grams: number };

export type Totals = { kcal: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number; sodium_mg: number };

export const STYLES = {
  macros: { label: "Macros", sub: "They log food against daily targets" },
  plan: { label: "Meal plan", sub: "They follow set meals, with swaps" },
  portions: { label: "Hand portions", sub: "No weighing, just palms, fists, cups and thumbs" },
} as const;
export type Style = keyof typeof STYLES;

export const PORTIONS = [
  { key: "palms", label: "Palms", what: "protein", icon: "✋" },
  { key: "fists", label: "Fists", what: "veg", icon: "✊" },
  { key: "cupped", label: "Cupped hands", what: "carbs", icon: "🤲" },
  { key: "thumbs", label: "Thumbs", what: "fats", icon: "👍" },
] as const;
export type PortionKey = (typeof PORTIONS)[number]["key"];

export const DEFAULT_MEALS = ["Breakfast", "Lunch", "Dinner", "Snacks"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const blankDayType = (name: string, weekdays: number[] = []): DayType => ({
  name,
  weekdays,
  kcal: null,
  protein_g: null,
  carbs_g: null,
  fat_g: null,
  fibre_g: null,
  sodium_mg: null,
  water_ml: null,
  palms: null,
  fists: null,
  cupped: null,
  thumbs: null,
  notes: null,
  meals: [],
});

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Numbers for a given weight of a food (food values are per 100 g). */
export function forGrams(f: Pick<Food, "kcal" | "protein_g" | "carbs_g" | "fat_g" | "fibre_g" | "sodium_mg">, grams: number): Totals {
  const k = grams / 100;
  return {
    kcal: r1(Number(f.kcal) * k),
    protein_g: r1(Number(f.protein_g) * k),
    carbs_g: r1(Number(f.carbs_g) * k),
    fat_g: r1(Number(f.fat_g) * k),
    fibre_g: r1(Number(f.fibre_g ?? 0) * k),
    sodium_mg: Math.round(Number(f.sodium_mg ?? 0) * k),
  };
}

export const zero = (): Totals => ({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, sodium_mg: 0 });

export function sum(list: Partial<Totals>[]): Totals {
  const t = zero();
  for (const x of list) {
    t.kcal += Number(x.kcal ?? 0);
    t.protein_g += Number(x.protein_g ?? 0);
    t.carbs_g += Number(x.carbs_g ?? 0);
    t.fat_g += Number(x.fat_g ?? 0);
    t.fibre_g += Number(x.fibre_g ?? 0);
    t.sodium_mg += Number(x.sodium_mg ?? 0);
  }
  return { kcal: Math.round(t.kcal), protein_g: r1(t.protein_g), carbs_g: r1(t.carbs_g), fat_g: r1(t.fat_g), fibre_g: r1(t.fibre_g), sodium_mg: Math.round(t.sodium_mg) };
}

/** Calories implied by the macros (4/4/9). */
export const kcalFromMacros = (p: number | null, c: number | null, f: number | null) => Math.round((p ?? 0) * 4 + (c ?? 0) * 4 + (f ?? 0) * 9);

/** New Zealand and Australia read kilojoules on labels, so we show kJ alongside kcal there. */
export const showsKj = (country: string | null) => country === "NZ" || country === "AU";
export const toKj = (kcal: number) => Math.round(kcal * 4.184);
export const energyText = (kcal: number, kj: boolean) => (kj ? `${Math.round(kcal)} kcal · ${toKj(kcal)} kJ` : `${Math.round(kcal)} kcal`);

/** The main macro of a food, used to work out a fair swap. */
export function mainMacro(f: Pick<Food, "protein_g" | "carbs_g" | "fat_g">): "protein_g" | "carbs_g" | "fat_g" {
  const p = Number(f.protein_g) * 4,
    c = Number(f.carbs_g) * 4,
    fat = Number(f.fat_g) * 9;
  return p >= c && p >= fat ? "protein_g" : c >= fat ? "carbs_g" : "fat_g";
}

/** The macro a swap keeps the same: protein for protein foods (tofu has more fat calories, but it's there for protein), else the main macro. */
export function swapMacro(f: Pick<Food, "protein_g" | "carbs_g" | "fat_g" | "food_group">): "protein_g" | "carbs_g" | "fat_g" {
  return f.food_group && ["protein", "legume", "dairy", "shake"].includes(f.food_group) ? "protein_g" : mainMacro(f);
}

/**
 * Grams of `to` that match `grams` of `from` on the original food's main macro.
 * Falls back to matching calories if the new food has none of that macro.
 */
export function swapGrams(from: Food, grams: number, to: Food) {
  const m = swapMacro(from);
  const want = (Number(from[m]) * grams) / 100;
  const per = Number(to[m]);
  const g = per > 0.5 ? (want / per) * 100 : (Number(from.kcal) * grams) / Math.max(1, Number(to.kcal));
  return Math.max(1, Math.round(g / 5) * 5);
}

/** Roughly how much a raw or dry weight comes to once cooked, to the nearest 5 g. Null when the food isn't weighed raw. */
export function cookedGrams(f: Pick<Food, "cooked_ratio"> | null | undefined, grams: number) {
  const r = Number(f?.cooked_ratio ?? 0);
  if (!r || Math.abs(r - 1) < 0.05 || !(grams > 0)) return null;
  return Math.max(5, Math.round((grams * r) / 5) * 5);
}

/** "roughly 225 g cooked", or "" when the food isn't weighed raw. */
export function cookedText(f: Pick<Food, "cooked_ratio"> | null | undefined, grams: number) {
  const g = cookedGrams(f, grams);
  return g ? `roughly ${g} g cooked` : "";
}

// ---------- whole foods counted in units (eggs, slices of bread, bananas…) ----------

type UnitFood = Pick<Food, "unit_name" | "serving_g">;

/** Grams in one unit, or null when the food is weighed rather than counted. */
export const unitGrams = (f: UnitFood | null | undefined) => (f?.unit_name?.trim() && Number(f.serving_g) > 0 ? Number(f.serving_g) : null);

/** Halves make sense for some things (half a banana, half a bagel), not others (half an egg). */
const HALVES = /banana|bagel|wrap|scoop|\bbar\b|avocado|apple|orange|pitta|muffin/i;
export const unitStep = (f: UnitFood) => (HALVES.test(f.unit_name ?? "") ? 0.5 : 1);

const SAME_PLURAL = /(kiwifruit|fish|sheep)$/i;
export function unitWord(unit: string, n: number) {
  const u = unit.trim();
  if (n <= 1 || SAME_PLURAL.test(u)) return u;
  if (/(s|x|z|ch|sh)$/i.test(u)) return `${u}es`;
  if (/[^aeiou]y$/i.test(u)) return `${u.slice(0, -1)}ies`;
  return `${u}s`;
}

const countText = (n: number) => {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  return whole ? `${whole}${half ? "½" : ""}` : half ? "½" : "0";
};

/** How many units a weight is, rounded to the food's step (whole or half). */
export function unitCount(f: UnitFood, grams: number) {
  const per = unitGrams(f);
  if (!per || !(grams > 0)) return null;
  const step = unitStep(f);
  return Math.round(grams / per / step) * step;
}

/** "2 large eggs", "about 1½ bananas", or "" for foods that are weighed. */
export function unitsText(f: UnitFood | null | undefined, grams: number) {
  const per = unitGrams(f);
  if (!f || !per) return "";
  const n = unitCount(f, grams);
  if (!n) return "";
  const exact = Math.abs(n * per - grams) <= grams * 0.05;
  return `${exact ? "" : "about "}${countText(n)} ${unitWord(f.unit_name!, n)}`;
}

/** "2 large eggs (110 g)" for counted foods, "110 g" for the rest. */
export function amountText(f: UnitFood | null | undefined, grams: number) {
  const g = `${Math.round(grams * 10) / 10} g`;
  const u = unitsText(f, grams);
  return u ? `${u} (${g})` : g;
}

/** "110 g" under a counted food's name in the builders, where the box holds the count. "" for weighed foods. */
export const gramsNote = (f: UnitFood | null | undefined, grams: number) => (unitGrams(f) ? `${Math.round(grams * 10) / 10} g` : "");

/** Rounds a weight to whole (or half) units for counted foods, so a swap reads "2 slices", not 87 g. */
export function toUnits(f: UnitFood, grams: number) {
  const per = unitGrams(f);
  if (!per) return grams;
  const n = Math.max(unitStep(f), unitCount(f, grams) ?? 0);
  return Math.round(n * per * 10) / 10;
}

/** Foods named as cooked ("Basmati rice, cooked", "Chicken breast, grilled"). Adam writes plans in raw weights. */
export const isCookedName = (name: string) => /,\s*(cooked|grilled|boiled|roasted)\b/i.test(name);

const MACRO_WORD = { protein_g: "protein", carbs_g: "carbs", fat_g: "fat" } as const;
/** "protein", "carbs" or "fat": the macro a swap keeps the same. */
export const swapMacroWord = (f: Food) => MACRO_WORD[swapMacro(f)];

/** Groups that can stand in for each other when a group has few swaps of its own (e.g. tofu and lentils). */
const RELATED: Partial<Record<FoodGroup, FoodGroup[]>> = { protein: ["legume", "dairy"], legume: ["protein"], dairy: ["protein", "cheese"], cheese: ["dairy"] };

const DIET_OK: Record<Diet, Diet[]> = {
  any: ["vegan", "vegetarian", "pescatarian", "any"],
  pescatarian: ["vegan", "vegetarian", "pescatarian"],
  vegetarian: ["vegan", "vegetarian"],
  vegan: ["vegan"],
};

/**
 * The diet a client's plan follows: how they said they eat, else what they wrote, else worked out from
 * the plan's own foods (no meat means pescatarian, no fish either means vegetarian, nothing animal means vegan).
 */
export function planDiet(eats: string | null | undefined, dietaryNeeds: string | null | undefined, planFoods: (Food | undefined)[]): Diet {
  if (eats === "vegan" || eats === "vegetarian" || eats === "pescatarian") return eats;
  if (eats === "everything") return "any";
  const said = (dietaryNeeds ?? "").toLowerCase();
  if (/vegan|plant.based/.test(said)) return "vegan";
  if (/pescatarian/.test(said)) return "pescatarian";
  if (/vegetarian|veggie|no meat/.test(said)) return "vegetarian";
  const tags = planFoods.map((f) => f?.diet).filter((d): d is Diet => !!d);
  if (!tags.length || tags.includes("any")) return "any";
  if (tags.includes("pescatarian")) return "pescatarian";
  return tags.every((d) => d === "vegan") ? "vegan" : "vegetarian";
}

export type SwapIdea = { food: Food; grams: number; kcal: number; protein_g: number; diff: number };

/**
 * The best swaps for `grams` of `from`: foods from the same group that suit the client's diet and country,
 * with grams worked out to keep the main macro (or the calories) the same, closest in calories first.
 */
export function suggestSwaps(
  from: Food,
  grams: number,
  foods: Food[],
  opts: { diet: Diet; country: string | null; match: "macro" | "kcal"; allergies?: string[]; max?: number },
): SwapIdea[] {
  const ok = DIET_OK[opts.diet];
  const fromKcal = (Number(from.kcal) * grams) / 100;
  const main = swapMacro(from);
  const want = (Number(from[main]) * grams) / 100;
  const group = from.food_group;
  if (group === "other") return [];
  // "Chicken breast, grilled" and "Chicken breast, raw" are the same food, so never suggest one for the other.
  const base = (n: string) => n.toLowerCase().split(",")[0].trim();
  const seen = new Set<string>([base(from.name)]);
  // Plans are in raw weights, so a raw or dry food wins over its cooked twin ("Basmati rice, dry" over "Basmati rice, cooked").
  const rawBases = new Set(foods.filter((f) => !isCookedName(f.name) && f.food_group).map((f) => base(f.name).replace(/ (raw|dry)$/, "")));
  const ideas: (SwapIdea & { off: number; near: boolean })[] = [];
  for (const f of foods) {
    if (f.id === from.id || !f.food_group || f.food_group === "other" || !f.diet || !ok.includes(f.diet)) continue;
    if (f.countries?.length && (!opts.country || !f.countries.includes(opts.country))) continue;
    if (opts.allergies?.length && f.allergens?.some((a) => opts.allergies!.includes(a))) continue;
    const near = !!group && f.food_group !== group;
    if (group ? near && !RELATED[group]?.includes(f.food_group) : mainMacro(f) !== main || ["sauce", "drink"].includes(f.food_group)) continue;
    const key = base(f.name);
    if (seen.has(key)) continue;
    if (isCookedName(f.name) && rawBases.has(key)) continue;
    const g = toUnits(f, opts.match === "kcal" ? Math.max(5, Math.round(fromKcal / Math.max(1, Number(f.kcal)) * 20) * 5) : swapGrams(from, grams, f));
    // Leave out swaps that would mean a silly amount, or a big jump in calories.
    if (g > Math.max(300, grams * 2.5)) continue;
    const kcal = Math.round((Number(f.kcal) * g) / 100);
    const diff = kcal - Math.round(fromKcal);
    if (Math.abs(diff) > Math.max(80, fromKcal * 0.4)) continue;
    seen.add(key);
    // Closest in calories when keeping the macro; closest on that macro (as kcal) when keeping the calories.
    const off = opts.match === "kcal" ? Math.abs(((Number(f[main]) * g) / 100 - want) * (main === "fat_g" ? 9 : 4)) : Math.abs(diff);
    ideas.push({ food: f, grams: g, kcal, protein_g: Math.round((Number(f.protein_g) * g) / 10) / 10, diff, off, near });
  }
  const max = opts.max ?? 6;
  const same = ideas.filter((i) => !i.near);
  // Foods from related groups only fill in when the food's own group has few good swaps.
  const pool = same.length >= 4 ? same : [...same.sort((a, b) => a.off - b.off), ...ideas.filter((i) => i.near).sort((a, b) => a.off - b.off)].slice(0, max);
  return pool
    .sort((a, b) => a.off - b.off)
    .slice(0, opts.max ?? 6)
    .map(({ off: _off, near: _near, ...i }) => (void _off, void _near, i));
}

/** Today's date (YYYY-MM-DD) in the person's own time zone. */
export function todayIn(tz: string | null) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function isoWeekday(date: string) {
  const d = new Date(date + "T12:00:00Z").getUTCDay();
  return d === 0 ? 7 : d;
}

export function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const isDate = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function dayLabel(date: string, today: string) {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date === addDays(today, 1)) return "Tomorrow";
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
}

/** How many weekly menus a plan rotates through (1 = the same every week). */
export const menuWeeks = (list: { week?: number | null }[]) => Math.max(1, ...list.map((d) => Number(d.week) || 0));

/** The Monday on or before a date. */
export const mondayOf = (date: string) => addDays(date, 1 - isoWeekday(date));

/**
 * Which menu week a date falls in. Week 1 is the week the plan started, and it moves on every Monday:
 * 1, 2, 3, then back to 1.
 */
export function menuWeekFor(list: { week?: number | null }[], start: string | null | undefined, date: string) {
  const n = menuWeeks(list);
  if (n <= 1) return 1;
  const from = mondayOf(isDate(start ?? undefined) ? start! : date);
  const weeks = Math.round((Date.parse(mondayOf(date)) - Date.parse(from)) / (7 * 86400000));
  return (((weeks % n) + n) % n) + 1;
}

/** The day types for that menu week (plus any set for every week). */
export function dayTypesForWeek<T extends { week?: number | null }>(list: T[], week: number) {
  const these = list.filter((d) => !d.week || d.week === week);
  return these.length ? these : list;
}

/** A day type's name, with its menu week when the plan rotates. */
export const dayTypeLabel = (d: { name: string; week?: number | null }) => (d.week ? `${d.name}, week ${d.week}` : d.name);

/**
 * The day type to use for a date: the one the client picked, else the one set for that weekday in this
 * week's menu, else the first of this week's menu.
 */
export function pickDayType<T extends { id?: string; weekdays: number[]; week?: number | null }>(
  list: T[],
  date: string,
  chosen: string | null | undefined,
  start?: string | null,
) {
  const pool = dayTypesForWeek(list, menuWeekFor(list, start, date));
  return list.find((d) => d.id === chosen) ?? pool.find((d) => d.weekdays.includes(isoWeekday(date))) ?? pool[0] ?? null;
}

/** Days under this look half logged (a forgotten meal or two), so they're left out of the average. */
export const PARTIAL_DAY_KCAL = 800;

export type IntakeAverage = {
  /** Days in the window with anything logged. */
  logged: number;
  /** Days counted in the average (logged and not under PARTIAL_DAY_KCAL). */
  counted: number;
  /** Logged days left out for looking half logged. */
  partial: string[];
  avg: Totals | null;
  low: number | null;
  high: number | null;
  window: number;
};

/**
 * What someone is eating now: the average day over the last `window` days,
 * not counting today (it isn't finished yet) or days that look half logged.
 */
export function intakeAverage(logs: (Partial<Totals> & { log_date: string })[], today: string, window = 14): IntakeAverage {
  const start = addDays(today, -window);
  const byDay = new Map<string, Partial<Totals>[]>();
  for (const l of logs) {
    if (l.log_date < start || l.log_date >= today) continue;
    byDay.set(l.log_date, [...(byDay.get(l.log_date) ?? []), l]);
  }
  const days = [...byDay.entries()].map(([d, rows]) => ({ d, t: sum(rows) }));
  const full = days.filter((x) => x.t.kcal >= PARTIAL_DAY_KCAL);
  const partial = days.filter((x) => x.t.kcal < PARTIAL_DAY_KCAL).map((x) => x.d).sort();
  if (!full.length) return { logged: days.length, counted: 0, partial, avg: null, low: null, high: null, window };
  const tot = sum(full.map((x) => x.t));
  const n = full.length;
  const avg: Totals = {
    kcal: Math.round(tot.kcal / n),
    protein_g: Math.round(tot.protein_g / n),
    carbs_g: Math.round(tot.carbs_g / n),
    fat_g: Math.round(tot.fat_g / n),
    fibre_g: Math.round(tot.fibre_g / n),
    sodium_mg: Math.round(tot.sodium_mg / n),
  };
  const kcals = full.map((x) => x.t.kcal);
  return { logged: days.length, counted: n, partial, avg, low: Math.min(...kcals), high: Math.max(...kcals), window };
}
