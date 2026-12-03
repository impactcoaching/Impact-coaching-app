// Meal options (SQL 0070): up to 5 versions of a planned meal. Option 1 is the meal itself; options 2 to 5 sit beside it.
// Each option is matched to option 1's protein, carbs and fat, so any mix of picks keeps the day on target.

import { forGrams, suggestSwaps, sum, type Diet, type Food, type MealOption, type PlanItem, type PlanMeal, type Totals } from "./nutrition";

export type { MealOption };

export const MAX_OPTIONS = 5;

/** How far an option may sit from option 1 and still count as matched. */
export const TOLERANCE = { kcal: 25, protein_g: 3, carbs_g: 5, fat_g: 3 } as const;

export type Gap = { kcal: number; protein_g: number; carbs_g: number; fat_g: number; ok: boolean };

export function totalsOf(items: PlanItem[], byId: Map<string, Food>): Totals {
  return sum(items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {})));
}

/** An option compared with option 1. */
export function gapFrom(base: Totals, t: Totals): Gap {
  const g = {
    kcal: Math.round(t.kcal - base.kcal),
    protein_g: Math.round(t.protein_g - base.protein_g),
    carbs_g: Math.round(t.carbs_g - base.carbs_g),
    fat_g: Math.round(t.fat_g - base.fat_g),
  };
  const ok =
    Math.abs(g.kcal) <= Math.max(TOLERANCE.kcal, base.kcal * 0.04) &&
    Math.abs(g.protein_g) <= TOLERANCE.protein_g &&
    Math.abs(g.carbs_g) <= TOLERANCE.carbs_g &&
    Math.abs(g.fat_g) <= TOLERANCE.fat_g;
  return { ...g, ok };
}

/** "+12 kcal · P −2 · C +4 · F 0" */
export const gapText = (g: Gap) => {
  const s = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  return `${s(g.kcal)} kcal · P ${s(g.protein_g)} · C ${s(g.carbs_g)} · F ${s(g.fat_g)}`;
};

const MAC = ["protein_g", "carbs_g", "fat_g"] as const;
const KCAL_PER = [4, 4, 9];

/** Solve a small square system (Gaussian elimination). Null when it can't be solved. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/**
 * Change the grams in `items` so the meal comes as close as it can to `target` protein, carbs and fat.
 * The foods doing most of the work (the protein, carb and fat sources) are scaled; veg and the rest stay as they are.
 * Weighted by calories, so a gram of fat counts more than a gram of carbs. Grams stay between a quarter and 3 times their start.
 */
export function matchItems(items: PlanItem[], target: Pick<Totals, "protein_g" | "carbs_g" | "fat_g">, byId: Map<string, Food>): PlanItem[] {
  const rows = items.map((it) => ({ it, f: byId.get(it.food_id) })).filter((r): r is { it: PlanItem; f: Food } => !!r.f && r.it.grams > 0);
  if (!rows.length) return items;
  const contrib = (r: { it: PlanItem; f: Food }) => MAC.map((k) => (Number(r.f[k]) * r.it.grams) / 100);
  // Pick a lever for each macro: the food giving most of it (in calories), one food per macro.
  const levers: number[] = [];
  for (const [mi] of MAC.entries()) {
    let best = -1;
    let bestShare = 0;
    rows.forEach((r, i) => {
      if (levers.includes(i)) return;
      const c = contrib(r);
      const kc = c.map((x, j) => x * KCAL_PER[j]);
      const total = kc.reduce((a, b) => a + b, 0) || 1;
      const share = (kc[mi] / total) * kc[mi];
      if (share > bestShare) {
        bestShare = share;
        best = i;
      }
    });
    if (best >= 0 && bestShare > 4) levers.push(best);
  }
  if (!levers.length) return items;

  const want = MAC.map((k) => Number(target[k] ?? 0));
  let free = [...levers];
  const scale = new Map<number, number>(levers.map((i) => [i, 1]));
  for (let round = 0; round < 4 && free.length; round++) {
    // What the fixed foods give, then least squares (in kcal) for the free levers' scales.
    const fixed = [0, 0, 0];
    rows.forEach((r, i) => {
      if (free.includes(i)) return;
      const c = contrib(r);
      const s = scale.get(i) ?? 1;
      c.forEach((x, j) => (fixed[j] += x * s));
    });
    const A = MAC.map((_, j) => free.map((i) => contrib(rows[i])[j] * KCAL_PER[j]));
    const b = MAC.map((_, j) => (want[j] - fixed[j]) * KCAL_PER[j]);
    // Normal equations with a little pull towards "no change", so a meal missing a macro doesn't go wild.
    const n = free.length;
    const ata = Array.from({ length: n }, (_, x) => Array.from({ length: n }, (_, y) => A.reduce((acc, row) => acc + row[x] * row[y], 0) + (x === y ? 1 : 0)));
    const atb = Array.from({ length: n }, (_, x) => A.reduce((acc, row, j) => acc + row[x] * b[j], 0) + 1);
    const s = solve(ata, atb);
    if (!s) break;
    let clamped = false;
    free.forEach((i, x) => {
      const v = s[x];
      const c = Math.min(3, Math.max(0.25, v));
      if (c !== v) clamped = true;
      scale.set(i, c);
    });
    if (!clamped) break;
    // Hold the clamped ones and solve again for the rest.
    free = free.filter((i) => {
      const v = scale.get(i)!;
      return v > 0.25 && v < 3;
    });
  }
  const out = new Map(rows.map((r, i) => [r.it, Math.max(1, Math.round(r.it.grams * (scale.get(i) ?? 1)))]));
  return items.map((it) => (out.has(it) ? { ...it, grams: out.get(it)! } : it));
}

/** Words used to tell what kind of meal a slot is, so Fill options suggests breakfasts for breakfast. */
export function mealKind(name: string): "breakfast" | "main" | "snack" | "post" | "bed" {
  const n = name.toLowerCase();
  if (/break|morning|meal 1\b/.test(n)) return "breakfast";
  if (/post|pre|workout|shake/.test(n)) return "post";
  if (/bed|supper|evening snack|night/.test(n)) return "bed";
  if (/snack/.test(n)) return "snack";
  return "main";
}

/** A short name from the main foods, e.g. "Oats, whey & blueberries". */
export function optionName(items: PlanItem[], byId: Map<string, Food>) {
  const named = items
    .map((it) => byId.get(it.food_id))
    .filter((f): f is Food => !!f && f.food_group !== "veg" && f.food_group !== "sauce" && f.food_group !== "drink")
    .map((f) => short(f.name));
  const uniq = [...new Set(named)].slice(0, 3);
  if (!uniq.length) return "Option";
  const s = uniq.length > 1 ? `${uniq.slice(0, -1).join(", ")} & ${uniq[uniq.length - 1]}` : uniq[0];
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}
function short(name: string) {
  const first = name.split(",")[0].trim();
  const s = first.replace(/^(per4m|strom|optimum nutrition|myprotein)\s+/i, "").replace(/\b(advanced|isolate zero|protein powder|powder)\b/gi, "").replace(/\s+/g, " ").trim();
  return (s || first).toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

/** A meal from the template library or recipes that Fill options can scale. */
export type Candidate = { key: string; kind: ReturnType<typeof mealKind>; source: "template" | "recipe" | "swap"; name?: string; recipe_id?: string; items: PlanItem[] };

const DIET_OK: Record<Diet, Diet[]> = {
  any: ["vegan", "vegetarian", "pescatarian", "any"],
  pescatarian: ["vegan", "vegetarian", "pescatarian"],
  vegetarian: ["vegan", "vegetarian"],
  vegan: ["vegan"],
};

/** Words in what they told us ("no mushrooms, hate avocado") that rule a food out. Mirrors food_disliked() in SQL 0046. */
const SKIP_WORDS = new Set(
  "protein powder whole fresh cooked grilled plain light lean white brown mixed frozen greek natural semi skimmed full free range reduced unsweetened flavoured advanced isolate zero per4m strom typical large small medium tinned dried boiled baked roasted steamed breast fillet mince sliced chopped extra virgin spray rolled".split(" "),
);
export function disliked(name: string, said: string | null | undefined) {
  const s = (said ?? "").toLowerCase().trim();
  if (!s) return false;
  return name
    .split(",")[0]
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((w) => w.length >= 4 && !SKIP_WORDS.has(w) && new RegExp(`\\b${w}(e?s)?\\b`).test(s));
}

export type FoodRules = { diet: Diet; allergies: string[]; said: string | null; country: string | null };

/** Can this client eat every food in the meal? */
export function suits(items: PlanItem[], byId: Map<string, Food>, rules: FoodRules) {
  const ok = DIET_OK[rules.diet];
  const avoid = new Set(rules.allergies.includes("lactose") ? [...rules.allergies, "dairy"] : rules.allergies);
  return items.every((it) => {
    const f = byId.get(it.food_id);
    if (!f) return false;
    if (f.diet && !ok.includes(f.diet)) return false;
    if (f.allergens?.some((a) => avoid.has(a))) return false;
    if (f.countries?.length && rules.country && !f.countries.includes(rules.country)) return false;
    return !disliked(f.name, rules.said);
  });
}

/**
 * New versions of the meal made by swapping its main foods for others that suit the client (the same swaps the client
 * sees on Swap): the protein source, the carb source, or both.
 */
export function swapVariants(meal: PlanMeal, foods: Food[], byId: Map<string, Food>, rules: FoodRules | null): Candidate[] {
  const kind = mealKind(meal.name);
  const opts = { diet: rules?.diet ?? ("any" as Diet), country: rules?.country ?? null, match: "macro" as const, allergies: rules?.allergies ?? [], max: 4 };
  const main = (g: string | null | undefined) => (g === "carb" ? "carb" : g && ["protein", "dairy", "shake", "legume"].includes(g) ? "protein" : null);
  const slots = meal.items
    .map((it, i) => ({ it, i, f: byId.get(it.food_id) }))
    .filter((x): x is { it: PlanItem; i: number; f: Food } => !!x.f && !!main(x.f.food_group));
  const swapsFor = (x: (typeof slots)[number]) => suggestSwaps(x.f, x.it.grams, foods, opts).filter((s) => !disliked(s.food.name, rules?.said));
  const out: Candidate[] = [];
  const add = (changes: Map<number, PlanItem>) => {
    const items = meal.items.map((it, i) => changes.get(i) ?? it);
    out.push({ key: items.map((i) => i.food_id).sort().join("|"), kind, source: "swap", items });
  };
  const prot = slots.find((x) => main(x.f.food_group) === "protein");
  const carb = slots.find((x) => main(x.f.food_group) === "carb");
  const ps = prot ? swapsFor(prot) : [];
  const cs = carb ? swapsFor(carb) : [];
  ps.forEach((p) => add(new Map([[prot!.i, { food_id: p.food.id, grams: p.grams }]])));
  cs.forEach((c) => add(new Map([[carb!.i, { food_id: c.food.id, grams: c.grams }]])));
  ps.slice(0, 3).forEach((p) =>
    cs.slice(0, 3).forEach((c) =>
      add(
        new Map([
          [prot!.i, { food_id: p.food.id, grams: p.grams }],
          [carb!.i, { food_id: c.food.id, grams: c.grams }],
        ]),
      ),
    ),
  );
  return out;
}

export type Suggestion = { name: string; items: PlanItem[]; totals: Totals; gap: Gap; source: Candidate["source"]; recipe_id?: string };

/**
 * Up to `max` meals from the library, scaled to match `base`, that the client can eat and that aren't already options.
 * Only ones that land within the tolerance are offered, best match first, each built on a different main food where possible.
 */
export function fillSuggestions(
  meal: PlanMeal,
  existing: MealOption[],
  candidates: Candidate[],
  byId: Map<string, Food>,
  rules: FoodRules | null,
  max = 8,
): Suggestion[] {
  const base = totalsOf(meal.items, byId);
  if (base.kcal < 30) return [];
  const kind = mealKind(meal.name);
  const sig = (items: PlanItem[]) => [...new Set(items.map((i) => i.food_id))].sort().join("|");
  const taken = new Set([sig(meal.items), ...existing.map((o) => sig(o.items))]);
  const out: (Suggestion & { score: number; lead: string })[] = [];
  for (const c of candidates) {
    if (c.kind !== kind && !(kind === "bed" && c.kind === "snack") && !(kind === "post" && c.kind === "snack")) continue;
    const key = sig(c.items);
    if (taken.has(key)) continue;
    if (rules && !suits(c.items, byId, rules)) continue;
    const items = matchItems(c.items, base, byId);
    const totals = totalsOf(items, byId);
    const gap = gapFrom(base, totals);
    if (!gap.ok) continue;
    taken.add(key);
    const lead = items.map((it) => byId.get(it.food_id)).find((f) => f?.food_group && ["protein", "dairy", "shake", "legume"].includes(f.food_group))?.id ?? "";
    const score = Math.abs(gap.kcal) + Math.abs(gap.protein_g) * 4 + Math.abs(gap.carbs_g) * 4 + Math.abs(gap.fat_g) * 9 + (c.source === "recipe" ? -8 : c.source === "template" ? -4 : 0);
    out.push({ name: c.name ?? optionName(items, byId), items, totals, gap, source: c.source, recipe_id: c.recipe_id, score, lead });
  }
  out.sort((a, b) => a.score - b.score);
  // Variety first: one per main protein food, then the rest.
  const seen = new Set<string>();
  const first = out.filter((s) => (seen.has(s.lead) ? false : (seen.add(s.lead), true)));
  const rest = out.filter((s) => !first.includes(s));
  return [...first, ...rest].slice(0, max).map(({ score: _s, lead: _l, ...s }) => (void _s, void _l, s));
}

/** The meal as the client will eat it today: option 1, or the option they picked. */
export function pickedMeal(m: PlanMeal, pick: number): PlanMeal {
  if (!pick || !m.options?.[pick - 1]) return m;
  const o = m.options[pick - 1];
  return { ...m, notes: o.notes ?? m.notes, items: o.items, recipe_id: o.recipe_id ?? null, recipe_servings: o.recipe_servings ?? null };
}

/** Which option a logged meal matches (by its foods), so a reload shows the one they ate. */
export function loggedOption(m: PlanMeal, loggedFoodIds: string[]): number | null {
  if (!loggedFoodIds.length || !m.options?.length) return null;
  const has = new Set(loggedFoodIds);
  const all = [m.items, ...m.options.map((o) => o.items)];
  let best: number | null = null;
  let bestHits = 0;
  all.forEach((items, i) => {
    const hits = items.filter((it) => has.has(it.food_id)).length / Math.max(1, items.length);
    if (hits > bestHits) {
      bestHits = hits;
      best = i;
    }
  });
  return bestHits >= 0.5 ? best : null;
}

/** Recipes from the library as Fill options candidates, one serving each (Fill options scales them). */
export function recipeCandidates(recipes: { id: string; title: string; tags: string[]; serves: number; items: PlanItem[] }[]): Candidate[] {
  const kinds = (tags: string[]): Candidate["kind"][] => {
    const k: Candidate["kind"][] = [];
    if (tags.includes("Breakfast")) k.push("breakfast");
    if (tags.includes("Lunch & dinner")) k.push("main");
    if (tags.includes("Snacks")) k.push("snack", "bed", "post");
    return k.length ? k : ["breakfast", "main", "snack"];
  };
  return recipes
    .filter((r) => r.items.length)
    .flatMap((r) =>
      kinds(r.tags).map((kind) => ({
        key: `recipe:${r.id}`,
        kind,
        source: "recipe" as const,
        name: r.title.slice(0, 60),
        recipe_id: r.id,
        items: r.items.map((i) => ({ food_id: i.food_id, grams: i.grams / (r.serves || 1) })),
      })),
    );
}

/** Totals of a whole day of picks (option 1 unless picked), for the coach's day check. */
export const optionsOf = (m: PlanMeal): MealOption[] => [m, ...(m.options ?? [])];
