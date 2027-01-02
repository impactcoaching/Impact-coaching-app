"use client";

import { guideHref } from "@/lib/new-client-guide";
import { createPortal } from "react-dom";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteFoodLog, deleteSavedMeal, logFoods, saveDay, saveMeal, sendEatingOut, updateFoodLog } from "@/app/actions/nutrition";
import { logRestaurantEstimate, suggestFromMenu, type MenuPick } from "@/app/actions/ai";
import { logRecipe } from "@/app/actions/recipes";
import { FoodPicker } from "@/components/FoodPicker";
import { WaterOther } from "@/components/WaterOther";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_MEALS,
  PORTIONS,
  addDays,
  dayLabel,
  dayTypeLabel,
  dayTypesForWeek,
  energyText,
  forGrams,
  planDiet,
  sum,
  swapGrams,
  cookedGrams,
  cookedText,
  amountText,
  unitsText,
  type DayType,
  type Food,
  type PortionKey,
  type Style,
  type Totals,
} from "@/lib/nutrition";
import { useBrand } from "@/components/BrandProvider";
import { loggedOption, optionName, pickedMeal } from "@/lib/meal-options";
import { picksKey as dayPicksKey } from "@/lib/week-plan";
import { RecipeThumb } from "@/components/RecipeThumb";
import { recipeTotals, recipesThatFit, servingsText, type Recipe } from "@/lib/recipes";

export type LogRow = Totals & { id: string; meal: string; name: string; grams: number | null; eating_out: boolean; food_id?: string | null };
export type SavedMeal = { id: string; name: string; items: { food_id: string; grams: number }[] };
type Out = { id: string; note: string | null; coach_reply: string | null; replied_at: string | null; created_at: string };

const EATING_OUT = "Eating out";

function Bar({ label, value, target, unit, note }: { label: string; value: number; target: number | null; unit: string; note?: string }) {
  const p = target ? Math.min(100, (value / target) * 100) : 0;
  const over = !!target && value > target * 1.05;
  return (
    <div className="mbar">
      <div className="mbar-top">
        <span>
          {label}
          {note ? <span className="muted"> · {note}</span> : null}
        </span>
        <span className="num">
          <b>{Math.round(value)}</b>
          {target ? ` / ${target}` : ""} {unit}
        </span>
      </div>
      {target ? (
        <div className={`mbar-track${over ? " over" : ""}`}>
          <i style={{ width: `${p}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export function Diary({
  userId,
  date,
  today,
  country,
  kj,
  style,
  planNotes,
  dayTypes,
  current,
  menu = null,
  logs,
  water: initialWater,
  portions: initialPortions,
  foods: initialFoods,
  recent,
  outs,
  aiOn,
  trial = false,
  dietaryNeeds = null,
  eats = null,
  allergies = [],
  loggedDays = [],
  saved = [],
  yesterday = {},
  recipes = [],
  myRecipes = [],
  showWater = true,
  guide = false,
}: {
  /** Link to the new client guide's spices and sauces page from the meals card. */
  guide?: boolean;
  /** Recipes this client can see (SQL 0067): shown on plan meals made from one, and offered by Swap meal. */
  recipes?: Recipe[];
  /** The client's own recipes (0093), logged from the My recipes button on each meal. */
  myRecipes?: Recipe[];
  /** Water switched on in the coach's feature switches (0075). */
  showWater?: boolean;
  userId: string;
  date: string;
  today: string;
  country: string | null;
  kj: boolean;
  style: Style | null;
  planNotes: string | null;
  dayTypes: DayType[];
  current: DayType | null;
  /** This week's menu in a plan that rotates weekly. */
  menu?: { week: number; of: number } | null;
  logs: LogRow[];
  water: number;
  portions: Record<string, number>;
  foods: Food[];
  recent: Food[];
  outs: Out[];
  aiOn: boolean;
  trial?: boolean;
  dietaryNeeds?: string | null;
  eats?: string | null;
  allergies?: string[];
  /** Days logged in the last 7, shown while there's no plan yet. */
  loggedDays?: string[];
  /** The client's saved meals, newest first. */
  saved?: SavedMeal[];
  /** Yesterday's foods by meal, for "Same as yesterday". */
  yesterday?: Record<string, SavedMeal["items"]>;
}) {
  const { COACH_NAME, HE, HIS } = useBrand();
  const [foods, setFoods] = useState(initialFoods);
  const [water, setWater] = useState(initialWater);
  const [portions, setPortions] = useState(initialPortions);
  const [picker, setPicker] = useState<{ meal: string; eatingOut?: boolean } | null>(null);
  const [swap, setSwap] = useState<{ meal: number; item: number } | null>(null);
  const [swaps, setSwaps] = useState<Record<string, { food_id: string; grams: number }>>({});
  // A whole meal swapped for a recipe, by meal index (for today only, like single-food swaps).
  const [mealSwaps, setMealSwaps] = useState<Record<number, { recipe_id: string; servings: number; items: { food_id: string; grams: number }[] }>>({});
  const [mealSwap, setMealSwap] = useState<number | null>(null);
  const [showPlan, setShowPlan] = useState<number[]>([]);
  const [outPanel, setOutPanel] = useState(false);
  const [edit, setEdit] = useState<{ id: string; grams: string; meal: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const mealsKey = `impact-meals:${userId}`;
  const [myMeals, setMyMeals] = useState<string[]>([]);
  const [newMeal, setNewMeal] = useState<string | null>(null);
  const [saveFor, setSaveFor] = useState<{ meal: string; name: string } | null>(null);
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const [recipesFor, setRecipesFor] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(mealsKey) ?? "[]");
      if (Array.isArray(v)) setMyMeals(v.filter((x): x is string => typeof x === "string").slice(0, 12));
    } catch {
      /* nothing saved */
    }
  }, [mealsKey]);

  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const diet = useMemo(
    () => planDiet(eats, dietaryNeeds, dayTypes.flatMap((d) => d.meals.flatMap((m) => m.items.map((it) => byId.get(it.food_id))))),
    [eats, dietaryNeeds, dayTypes, byId],
  );
  const totals = sum(logs);
  // Meal options (0070): which option they're having for each meal today. What they logged wins; else what they tapped (kept on this phone).
  const picksKey = dayPicksKey(userId, date, current?.id);
  const [tapped, setTapped] = useState<Record<number, number>>({});
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(picksKey) ?? "{}");
      if (v && typeof v === "object") setTapped(v as Record<number, number>);
    } catch {
      /* nothing saved */
    }
  }, [picksKey]);
  const picks = useMemo(() => {
    const out: Record<number, number> = {};
    current?.meals.forEach((m, mi) => {
      if (!m.options?.length) return;
      const logged = loggedOption(m, logs.filter((l) => l.meal === m.name && l.food_id).map((l) => l.food_id as string));
      out[mi] = Math.min(logged ?? tapped[mi] ?? 0, m.options.length);
    });
    return out;
  }, [current, logs, tapped]);
  function pick(mi: number, n: number) {
    setMealSwaps((cur) => Object.fromEntries(Object.entries(cur).filter(([key]) => key !== String(mi))));
    const next = { ...tapped, [mi]: n };
    setTapped(next);
    try {
      localStorage.setItem(picksKey, JSON.stringify(next));
    } catch {
      /* private browsing */
    }
  }
  const t = useMemo(() => (current ? { ...current, meals: current.meals.map((m, mi) => pickedMeal(m, picks[mi] ?? 0)) } : null), [current, picks]);
  const left = t?.kcal ? t.kcal - totals.kcal : null;
  const base = style === "plan" && t?.meals.length ? t.meals.map((m) => m.name) : DEFAULT_MEALS;
  // Extra meals the client added (e.g. Meal 5, Meal 6), kept on this phone so they show every day. They go before Snacks.
  const mine = myMeals.filter((m) => !base.includes(m));
  const snackAt = base[base.length - 1] === "Snacks" ? base.length - 1 : base.length;
  const sections = [...base.slice(0, snackAt), ...mine, ...base.slice(snackAt)];
  const extra = [...new Set(logs.map((l) => l.meal))].filter((m) => !sections.includes(m));
  const allMeals = [...sections, ...extra];

  function saveMyMeals(next: string[]) {
    setMyMeals(next);
    try {
      localStorage.setItem(mealsKey, JSON.stringify(next));
    } catch {
      /* private mode: they still show until the page is closed */
    }
  }
  function addMeal() {
    const name = (newMeal ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!name) return setNewMeal(null);
    if (allMeals.some((m) => m.toLowerCase() === name.toLowerCase())) return setError(`You've already got ${name}.`);
    saveMyMeals([...myMeals, name]);
    setNewMeal(null);
  }
  function nextMealName() {
    const nums = allMeals.map((m) => /^Meal (\d+)$/i.exec(m)?.[1]).filter(Boolean).map(Number);
    return `Meal ${nums.length ? Math.max(...nums) + 1 : allMeals.filter((m) => m !== "Snacks" && m !== EATING_OUT).length + 1}`;
  }

  function run(fn: () => Promise<{ error?: string } | void>) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (r && r.error) setError(r.error);
    });
  }
  const remember = (f: Food) => setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]));

  function addWater(ml: number) {
    const next = Math.max(0, Math.min(20000, water + ml));
    setWater(next);
    run(() => saveDay({ date, water_ml: next }));
  }
  function bump(k: PortionKey, d: number) {
    const next = { ...portions, [k]: Math.max(0, (portions[k] ?? 0) + d) };
    setPortions(next);
    run(() => saveDay({ date, portions: next }));
  }

  const mealBase = (mi: number) => mealSwaps[mi]?.items ?? t!.meals[mi].items;
  const itemFor = (mi: number, ii: number) => {
    const base = mealBase(mi)[ii];
    return swaps[`${mi}.${picks[mi] ?? 0}:${ii}`] ?? base;
  };
  /** A starting name for a saved meal: its first two foods, e.g. "Greek yoghurt and Granola". */
  const mealName = (rows: LogRow[]) =>
    rows
      .slice(0, 2)
      .map((r) => r.name.replace(/\s*\(.*\)$/, ""))
      .join(" and ")
      .slice(0, 60);

  return (
    <>
      <span className="eyebrow">Nutrition</span>
      <h1>
        Food<span>{dayLabel(date, today)}</span>
      </h1>

      <div className="daybar" data-tour="daybar">
        <Link className="iconbtn" href={`/app/food?d=${addDays(date, -1)}`} aria-label="Previous day">
          ‹
        </Link>
        <span>{dayLabel(date, today)}</span>
        {date < today ? (
          <Link className="iconbtn" href={`/app/food?d=${addDays(date, 1)}`} aria-label="Next day">
            ›
          </Link>
        ) : (
          <span className="iconbtn" aria-hidden style={{ opacity: 0.3 }}>
            ›
          </span>
        )}
      </div>

      {dayTypes.length ? (
        <Link href="/app/food/week" className="shop-link">
          <span>See my week ahead</span>
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}

      {outs.filter((o) => o.coach_reply).slice(0, 1).map((o) => (
        <p key={o.id} className="alert ok">
          <b>{COACH_NAME} on eating out:</b> {o.coach_reply}
        </p>
      ))}

      {!style && trial ? (
        <Link href="/app/join-coaching" className="card locked no-play">
          <span className="eyebrow">Comes with coaching</span>
          <b>Calorie and macro targets</b>
          <span className="muted small">
            I set your targets from your answers, your training and how your body responds, then adjust them each week. A calculator can&apos;t do that bit, so I&apos;d rather not guess. Keep logging for now, it all carries over if you join.
          </span>
        </Link>
      ) : !style ? (
        <div className="card" data-tour="log-first">
          <span className="eyebrow">Before your plan</span>
          <h2>Log what you normally eat</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {COACH_NAME} wants to see where your calories are now, before {HE} sets your targets. Log everything for a normal week, weekends, drinks and snacks too, and don&apos;t change a thing for {HIS} sake. Weigh food if you can; a good guess is fine if you can&apos;t.
          </p>
          <div className="logdots" aria-label={`${loggedDays.length} of the last 7 days logged`}>
            {Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => (
              <span key={d} className={loggedDays.includes(d) ? "on" : ""} title={dayLabel(d, today)}>
                {new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}
              </span>
            ))}
          </div>
          <span className="small">
            <b>{loggedDays.length} of the last 7 days</b> logged{loggedDays.length >= 7 ? ". Brilliant, that's a full week." : "."}
          </span>
        </div>
      ) : planNotes ? (
        <p className="alert">{planNotes}</p>
      ) : null}

      <div className="card" data-tour="targets">
        {menu ? (
          <span className="muted small">
            <b style={{ color: "var(--pink-hi)" }}>
              Week {menu.week} menu
            </b>{" "}
            of {menu.of}. Your meals change each Monday, with the same targets. Fancy another week's menu today? Pick it below.
          </span>
        ) : null}
        {dayTypes.length > 1 ? (
          <label className="field">
            <span>Today is a</span>
            <select className="ctl" value={t?.id ?? ""} onChange={(e) => run(() => saveDay({ date, day_type_id: e.target.value || null }))}>
              {menu ? (
                <>
                  <optgroup label={`This week (week ${menu.week})`}>
                    {dayTypesForWeek(dayTypes, menu.week).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Other weeks">
                    {dayTypes
                      .filter((d) => d.week && d.week !== menu.week)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {dayTypeLabel(d)}
                        </option>
                      ))}
                  </optgroup>
                </>
              ) : (
                dayTypes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))
              )}
            </select>
          </label>
        ) : t ? (
          <span className="eyebrow">{t.name}</span>
        ) : null}

        <div className="kleft">
          <b>{left != null ? Math.abs(Math.round(left)).toLocaleString("en-GB") : Math.round(totals.kcal).toLocaleString("en-GB")}</b>
          <span>{left != null ? (left >= 0 ? "kcal left" : "kcal over") : "kcal so far"}</span>
          {kj ? <span className="muted small">{left != null ? `${Math.abs(Math.round(left * 4.184)).toLocaleString("en-GB")} kJ` : `${Math.round(totals.kcal * 4.184)} kJ`}</span> : null}
        </div>
        <Bar label="Energy" value={totals.kcal} target={t?.kcal ?? null} unit="kcal" />
        <Bar label="Protein" value={totals.protein_g} target={t?.protein_g ?? null} unit="g" />
        <Bar label="Carbs" value={totals.carbs_g} target={t?.carbs_g ?? null} unit="g" />
        <Bar label="Fat" value={totals.fat_g} target={t?.fat_g ?? null} unit="g" />
        {t?.fibre_g ? <Bar label="Fibre" value={totals.fibre_g} target={t.fibre_g} unit="g" /> : null}
        {t?.sodium_mg ? <Bar label="Sodium" value={totals.sodium_mg} target={t.sodium_mg} unit="mg" note={`set by ${COACH_NAME}`} /> : null}
        {t?.notes ? <p className="muted small" style={{ margin: 0 }}>{t.notes}</p> : null}
      </div>

      {showWater ? (
      <div className="card" data-tour="water">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Water</h2>
          <span className="num">
            <b>{(water / 1000).toFixed(2).replace(/0$/, "")} L</b>
            {t?.water_ml ? ` / ${t.water_ml / 1000} L` : ""}
          </span>
        </div>
        {t?.water_ml ? (
          <div className="mbar-track">
            <i style={{ width: `${Math.min(100, (water / t.water_ml) * 100)}%` }} />
          </div>
        ) : null}
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button className="mini" onClick={() => addWater(-250)} disabled={water <= 0}>
            − 250 ml
          </button>
          <button className="mini pink" onClick={() => addWater(250)}>
            + 250 ml
          </button>
          <button className="mini pink" onClick={() => addWater(500)}>
            + 500 ml
          </button>
          <button className="mini pink" onClick={() => addWater(750)}>
            + 750 ml
          </button>
        </div>
        <WaterOther onAdd={addWater} total={water} />
      </div>
      ) : null}

      {style === "portions" && t ? (
        <div className="card" data-tour="portions">
          <h2>Hand portions</h2>
          {PORTIONS.map((p) => {
            const target = t[p.key];
            const done = portions[p.key] ?? 0;
            return (
              <div key={p.key} className="prow">
                <span>
                  <span aria-hidden>{p.icon}</span> <b>{p.label}</b> <span className="muted small">{p.what}</span>
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <button className="iconbtn" onClick={() => bump(p.key, -1)} disabled={!done} aria-label={`One less ${p.label}`}>
                    −
                  </button>
                  <span className="num" style={{ minWidth: 54, textAlign: "center" }}>
                    <b>{done}</b>
                    {target ? ` / ${target}` : ""}
                  </span>
                  <button className="iconbtn" onClick={() => bump(p.key, 1)} aria-label={`One more ${p.label}`}>
                    +
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}

      {style === "plan" && t?.meals.length ? (
        <div className="card" data-tour="meals">
          <h2>Your meals</h2>
          {guide ? (
            <Link href={guideHref("flavour")} className="mini pink" style={{ alignSelf: "flex-start", textDecoration: "none" }}>
              Spices and sauces: what can I add?
            </Link>
          ) : null}
          {t.meals.some((_, mi) => current?.meals[mi]?.options?.length) ? (
            (() => {
              const pt = sum(t.meals.flatMap((m, mi) => m.items.map((_, ii) => itemFor(mi, ii))).map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {})));
              return (
                <span className="muted small">
                  Pick one of each. Today&apos;s picks come to <b style={{ color: "var(--fg)" }}>{energyText(pt.kcal, kj)}</b> · P {Math.round(pt.protein_g)} · C {Math.round(pt.carbs_g)} · F {Math.round(pt.fat_g)}
                  {t.kcal ? `, against ${t.kcal.toLocaleString("en-GB")} kcal` : ""}.
                </span>
              );
            })()
          ) : null}
          {t.meals.map((m, mi) => {
            const items = mealBase(mi).map((_, ii) => itemFor(mi, ii));
            const recipeId = mealSwaps[mi]?.recipe_id ?? m.recipe_id ?? null;
            const recipe = recipeId ? recipes.find((r) => r.id === recipeId) : null;
            const servings = mealSwaps[mi]?.servings ?? m.recipe_servings ?? 1;
            const mt = sum(items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {})));
            const rows = logs.filter((l) => l.meal === m.name);
            // Logged the plan (every planned food is in the diary), or had their own instead.
            const done = rows.length > 0 && items.length > 0 && items.every((it) => rows.some((l) => l.food_id === it.food_id));
            const own = rows.length > 0 && !done;
            const folded = own && !showPlan.includes(mi);
            const ot = sum(rows);
            return (
              <div key={mi} className="bx">
                <div className="bx-head">
                  <div>
                    <b>{m.name}</b>
                    <div className="muted small">
                      {own ? "Your own: " : ""}
                      {energyText(own ? ot.kcal : mt.kcal, kj)} · P {own ? ot.protein_g : mt.protein_g} · C {own ? ot.carbs_g : mt.carbs_g} · F{" "}
                      {own ? ot.fat_g : mt.fat_g}
                    </div>
                  </div>
                  {own ? (
                    <button className="mini done" disabled>
                      Own meal ✓
                    </button>
                  ) : done ? (
                    <button className="mini done" data-tour="ate-this" disabled>
                      Logged ✓
                    </button>
                  ) : (
                    <div className="meal-acts">
                      <button
                        className="mini pink"
                        data-tour="ate-this"
                        disabled={busy || !items.length}
                        onClick={() => run(() => logFoods({ date, meal: m.name, entries: items.map((it) => ({ food_id: it.food_id, grams: it.grams })) }))}
                      >
                        Ate this
                      </button>
                      <button className="link small" onClick={() => setPicker({ meal: m.name })} disabled={busy}>
                        Had my own
                      </button>
                      {recipes.length && !rows.length ? (
                        <button className="link small" onClick={() => setMealSwap(mi)} disabled={busy}>
                          Swap meal
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
                {current?.meals[mi]?.options?.length && !own ? (
                  <div className="otabs" role="group" aria-label={`${m.name} options`}>
                    {[current.meals[mi], ...current.meals[mi].options!].map((op, k) => (
                      <button
                        key={k}
                        className="mini"
                        aria-pressed={(picks[mi] ?? 0) === k}
                        disabled={busy || (done && (picks[mi] ?? 0) !== k)}
                        onClick={() => pick(mi, k)}
                      >
                        {k === 0 ? optionName(current.meals[mi].items, byId) : (op as { name: string }).name}
                      </button>
                    ))}
                  </div>
                ) : null}
                {own ? (
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span className="muted small">Plan was {energyText(mt.kcal, kj)}</span>
                    <button
                      className="link small"
                      onClick={() => setShowPlan((cur) => (folded ? [...cur, mi] : cur.filter((x) => x !== mi)))}
                    >
                      {folded ? "Show plan" : "Hide plan"}
                    </button>
                  </div>
                ) : null}
                {!folded && recipe ? (
                  <Link href={`/app/vault/recipes/${recipe.id}?s=${servings}&meal=${encodeURIComponent(m.name)}`} className="recipe-line">
                    <RecipeThumb recipe={recipe} className="recipe-thumb" />
                    <span>
                      <b className="small">{recipe.title}</b>
                      {mealSwaps[mi] ? <span className="chip pink" style={{ marginLeft: 6 }}>swapped</span> : null}
                      <span className="muted small" style={{ display: "block" }}>
                        {servingsText(servings)} · <span style={{ color: "var(--pink-hi)", fontWeight: 600 }}>View recipe ›</span>
                      </span>
                    </span>
                  </Link>
                ) : null}
                {!folded && m.notes ? <span className="muted small">{m.notes}</span> : null}
                {folded
                  ? null
                  : items.map((it, ii) => {
                      const f = byId.get(it.food_id);
                      const swapped = !!swaps[`${mi}.${picks[mi] ?? 0}:${ii}`];
                      return (
                        <div key={ii} className="frow">
                          <span>
                            {f?.name ?? "Food"}
                            {swapped ? <span className="chip pink" style={{ marginLeft: 6 }}>swapped</span> : null}
                            {cookedText(f, it.grams) ? <span className="cooked">{cookedText(f, it.grams)}</span> : null}
                          </span>
                          <span className="num muted small" style={unitsText(f, it.grams) ? { textAlign: "right" } : undefined}>
                            {unitsText(f, it.grams) ? (
                              <>
                                <b style={{ color: "var(--fg)", fontWeight: 600 }}>{unitsText(f, it.grams)}</b>
                                <br />
                                {Math.round(it.grams)} g
                              </>
                            ) : (
                              `${Math.round(it.grams)} g`
                            )}
                          </span>
                          <button className="mini" data-tour="swap" onClick={() => setSwap({ meal: mi, item: ii })} disabled={busy}>
                            Swap
                          </button>
                        </div>
                      );
                    })}
              </div>
            );
          })}
          {t.meals.some((m) => m.items.some((it) => cookedGrams(byId.get(it.food_id), it.grams))) ? (
            <span className="muted small">Weights are raw, before cooking. The cooked amount is a rough guide.</span>
          ) : null}
          <span className="muted small">Ate something different? Tap Had my own, or add it below.</span>
        </div>
      ) : null}

      <div className="card" data-tour="diary">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Diary</h2>
          <button className="mini pink" data-tour="eat-out" onClick={() => setOutPanel(true)}>
            🍽 Eating out?
          </button>
        </div>
        {allMeals.map((meal) => {
          const rows = logs.filter((l) => l.meal === meal);
          const mt = sum(rows);
          return (
            <div key={meal} className="dsec">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <b>{meal}</b>
                <span className="muted small">{rows.length ? energyText(mt.kcal, kj) : ""}</span>
              </div>
              {rows.map((l) =>
                edit?.id === l.id ? (
                  <div key={l.id} className="fedit">
                    <b>{l.name}</b>
                    <div className="fedit-row">
                      <label className="field">
                        <span>Amount (g)</span>
                        <input className="ctl" inputMode="decimal" value={edit.grams} autoFocus onChange={(e) => setEdit({ ...edit, grams: e.target.value })} />
                        {l.food_id && unitsText(byId.get(l.food_id), Number(edit.grams.replace(",", ".")) || 0) ? (
                          <span className="muted small">{unitsText(byId.get(l.food_id), Number(edit.grams.replace(",", ".")))}</span>
                        ) : null}
                      </label>
                      <label className="field">
                        <span>Meal</span>
                        <select className="ctl" value={edit.meal} onChange={(e) => setEdit({ ...edit, meal: e.target.value })}>
                          {allMeals.map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <button
                        className="btn primary small"
                        disabled={busy}
                        onClick={() => {
                          const g = Number(edit.grams.replace(",", "."));
                          if (!(g >= 1 && g <= 5000)) return setError("Amounts are 1 to 5000 g.");
                          run(async () => {
                            const r = await updateFoodLog({ id: l.id, grams: g, meal: edit.meal });
                            if (!r.error) setEdit(null);
                            return r;
                          });
                        }}
                      >
                        Save
                      </button>
                      <button className="btn small" onClick={() => setEdit(null)} disabled={busy}>
                        Cancel
                      </button>
                      <button
                        className="link small danger"
                        style={{ marginLeft: "auto" }}
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const r = await deleteFoodLog(l.id);
                            if (!r.error) setEdit(null);
                            return r;
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div key={l.id} className="frow">
                    <span>
                      {l.name}
                      <span className="muted small">
                        {" "}
                        {l.grams != null ? `${amountText(l.food_id ? byId.get(l.food_id) : null, Number(l.grams))} · ` : ""}P {Number(l.protein_g)} · C {Number(l.carbs_g)} · F {Number(l.fat_g)}
                      </span>
                    </span>
                    <span className="num small">{Math.round(Number(l.kcal))}</span>
                    <button
                      className="iconbtn"
                      aria-label={`Change or remove ${l.name}`}
                      onClick={() => setEdit({ id: l.id, grams: l.grams != null ? String(Math.round(Number(l.grams) * 10) / 10) : "100", meal: l.meal })}
                      disabled={busy}
                    >
                      ✎
                    </button>
                  </div>
                ),
              )}
              <div className="row" style={{ justifyContent: "space-between" }}>
                <button className="link small" data-tour="add-food" onClick={() => setPicker({ meal })}>
                  + Add food
                </button>
                {mine.includes(meal) && !rows.length ? (
                  <button className="link small" style={{ color: "var(--muted)" }} onClick={() => saveMyMeals(myMeals.filter((m) => m !== meal))} aria-label={`Remove ${meal}`}>
                    Remove meal
                  </button>
                ) : rows.some((r) => r.food_id && r.grams) && saveFor?.meal !== meal ? (
                  justSaved === meal ? (
                    <span className="small muted">Saved ✓</span>
                  ) : (
                    <button className="link small" onClick={() => setSaveFor({ meal, name: mealName(rows) })}>
                      ☆ Save as a meal
                    </button>
                  )
                ) : null}
              </div>
              {saveFor?.meal === meal ? (
                <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
                  <label className="field" style={{ flex: 1, margin: 0 }}>
                    <span>Name this meal</span>
                    <input className="ctl" value={saveFor.name} maxLength={60} autoFocus onChange={(e) => setSaveFor({ meal, name: e.target.value })} />
                  </label>
                  <button
                    className="btn primary small"
                    disabled={busy || !saveFor.name.trim()}
                    onClick={() =>
                      run(async () => {
                        const items = rows.filter((r) => r.food_id && r.grams).map((r) => ({ food_id: r.food_id as string, grams: Number(r.grams) }));
                        const r = await saveMeal({ name: saveFor.name, items });
                        if (!r.error) {
                          setSaveFor(null);
                          setJustSaved(meal);
                        }
                        return r;
                      })
                    }
                  >
                    Save
                  </button>
                  <button className="btn small" onClick={() => setSaveFor(null)}>
                    Cancel
                  </button>
                </div>
              ) : null}
              {saved.length || myRecipes.length || (!rows.length && yesterday[meal]?.length) ? (
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  {saved.length ? (
                    <button className="mini pink" onClick={() => setSavedFor(meal)}>
                      ★ Saved meals
                    </button>
                  ) : null}
                  {myRecipes.length ? (
                    <button className="mini pink" onClick={() => setRecipesFor(meal)}>
                      My recipes
                    </button>
                  ) : null}
                  {!rows.length && yesterday[meal]?.length ? (
                    <button className="mini" disabled={busy} onClick={() => run(() => logFoods({ date, meal, entries: yesterday[meal].slice(0, 30) }))}>
                      ↺ Same as yesterday
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
        <div className="dsec">
          {newMeal != null ? (
            <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
              <label className="field" style={{ flex: 1, margin: 0 }}>
                <span>Meal name</span>
                <input
                  className="ctl"
                  value={newMeal}
                  maxLength={40}
                  autoFocus
                  onChange={(e) => setNewMeal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addMeal();
                  }}
                />
              </label>
              <button className="btn primary small" onClick={addMeal}>
                Add
              </button>
              <button className="btn small" onClick={() => setNewMeal(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="mini" style={{ alignSelf: "flex-start" }} onClick={() => setNewMeal(nextMealName())}>
              + Add a meal
            </button>
          )}
        </div>
      </div>

      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}

      {picker ? (
        <FoodPicker
          title={`Add to ${picker.meal}`}
          foods={foods}
          recent={recent}
          country={country}
          kj={kj}
          onSaved={remember}
          onClose={() => setPicker(null)}
          onPick={async (f, g) => {
            remember(f);
            const r = await logFoods({ date, meal: picker.meal, eatingOut: !!picker.eatingOut, entries: [{ food_id: f.id, grams: g }] });
            if (!r.error) setPicker(null);
            return r;
          }}
        />
      ) : null}

      {swap && t ? (
        <FoodPicker
          title={`Swap ${byId.get(itemFor(swap.meal, swap.item).food_id)?.name ?? "food"}`}
          foods={foods}
          recent={recent}
          country={country}
          kj={kj}
          confirmLabel="Swap"
          startGrams={(to) => {
            const it = itemFor(swap.meal, swap.item);
            const from = byId.get(it.food_id);
            return from ? swapGrams(from, it.grams, to) : 100;
          }}
          swapFrom={(() => {
            const it = itemFor(swap.meal, swap.item);
            const from = byId.get(it.food_id);
            return from ? { food: from, grams: it.grams, diet, allergies } : undefined;
          })()}
          onSaved={remember}
          onClose={() => setSwap(null)}
          onPick={async (f, g) => {
            remember(f);
            // Already logged this meal? Swap the food in the diary too, so the totals follow.
            const meal = t.meals[swap.meal].name;
            const from = itemFor(swap.meal, swap.item).food_id;
            const row = logs.find((l) => l.meal === meal && l.food_id === from);
            if (row) {
              const r = await updateFoodLog({ id: row.id, grams: g, meal, food_id: f.id });
              if (r.error) return r;
            }
            setSwaps((cur) => ({ ...cur, [`${swap.meal}.${picks[swap.meal] ?? 0}:${swap.item}`]: { food_id: f.id, grams: g } }));
            setSwap(null);
          }}
        />
      ) : null}

      {mealSwap !== null && t?.meals[mealSwap] ? (
        <>
          <div className="scrim" onClick={() => setMealSwap(null)} />
          <aside className="panel sheet" role="dialog" aria-label={`Swap ${t.meals[mealSwap].name}`}>
            <span className="sheet-grab" aria-hidden />
            <div className="panel-head">
              <h2>Swap {t.meals[mealSwap].name}</h2>
              <button className="iconbtn" onClick={() => setMealSwap(null)} aria-label="Close">
                ✕
              </button>
            </div>
            {(() => {
              const mi = mealSwap;
              const plan = t.meals[mi];
              const target = sum(plan.items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {})));
              // Only recipes that suit how they eat, with nothing they've said they're allergic to.
              const RANK = { vegan: 0, vegetarian: 1, pescatarian: 2, any: 3 } as const;
              const allowed = eats === "vegan" || eats === "vegetarian" || eats === "pescatarian" ? RANK[eats] : 3;
              const suits = recipes.filter((r) => {
                const fs = r.items.map((it) => byId.get(it.food_id));
                if (fs.some((f) => (f?.allergens ?? []).some((x) => allergies.includes(x)))) return false;
                if (fs.some((f) => f?.diet && RANK[f.diet] > allowed)) return false;
                // A food we don't know the diet of: trust the recipe's tags for vegans and vegetarians.
                if (allowed < 2 && fs.some((f) => !f?.diet)) return r.tags.includes("Vegan") || (allowed === 1 && r.tags.includes("Vegetarian"));
                return true;
              });
              const fits = recipesThatFit(suits, target, byId, mealSwaps[mi]?.recipe_id ?? plan.recipe_id);
              return (
                <>
                  <span className="eyebrow">{COACH_NAME}&apos;s recipes that fit</span>
                  <span className="muted small">
                    About {Math.round(target.kcal)} kcal and {Math.round(target.protein_g)} g protein. Servings worked out for you.
                  </span>
                  {fits.length ? (
                    <div className="picker-list">
                      {fits.map((x) => (
                        <button
                          key={x.recipe.id}
                          className="recipe-fit"
                          onClick={() => {
                            const k = x.servings / (x.recipe.serves || 1);
                            const items = x.recipe.items.map((it) => ({ food_id: it.food_id, grams: Math.max(1, Math.round(it.grams * k)) }));
                            setMealSwaps((cur) => ({ ...cur, [mi]: { recipe_id: x.recipe.id, servings: x.servings, items } }));
                            setSwaps((cur) => Object.fromEntries(Object.entries(cur).filter(([key]) => !key.startsWith(`${mi}:`))));
                            setMealSwap(null);
                          }}
                        >
                          <RecipeThumb recipe={x.recipe} className="recipe-thumb" />
                          <span>
                            <b className="small">{x.recipe.title}</b>
                            <small className="num">
                              {servingsText(x.servings)} · {energyText(x.totals.kcal, kj)} · {Math.round(x.totals.protein_g)} g protein
                            </small>
                          </span>
                          <span className={`chip${Math.abs(x.off) <= 25 ? " pink" : ""}`}>
                            {Math.abs(x.off) <= 25 ? "About the same" : `${x.off > 0 ? "+" : "−"}${Math.round(Math.abs(x.off))} kcal`}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="muted small">None of the recipes fit this meal&apos;s numbers. You can still swap single foods with the Swap buttons.</span>
                  )}
                  {mealSwaps[mi] ? (
                    <button
                      className="btn"
                      onClick={() => {
                        setMealSwaps((cur) => Object.fromEntries(Object.entries(cur).filter(([key]) => key !== String(mi))));
                        setSwaps((cur) => Object.fromEntries(Object.entries(cur).filter(([key]) => !key.startsWith(`${mi}:`))));
                        setMealSwap(null);
                      }}
                    >
                      Back to the planned meal
                    </button>
                  ) : null}
                </>
              );
            })()}
          </aside>
        </>
      ) : null}

      {savedFor ? (
        <SavedMeals
          meal={savedFor}
          saved={saved}
          byId={byId}
          kj={kj}
          busy={busy}
          onLog={(m) =>
            run(async () => {
              const r = await logFoods({ date, meal: savedFor, entries: m.items });
              if (!r.error) setSavedFor(null);
              return r;
            })
          }
          onDelete={(m) => run(() => deleteSavedMeal(m.id))}
          onClose={() => setSavedFor(null)}
        />
      ) : null}

      {recipesFor ? (
        <MyRecipes
          meal={recipesFor}
          recipes={myRecipes}
          byId={byId}
          kj={kj}
          busy={busy}
          onLog={(r, servings) =>
            run(async () => {
              const res = await logRecipe({ recipeId: r.id, servings, meal: recipesFor, date });
              if (!res.error) setRecipesFor(null);
              return res;
            })
          }
          onClose={() => setRecipesFor(null)}
        />
      ) : null}

      {outPanel ? (
        <EatingOut
          userId={userId}
          date={date}
          aiOn={aiOn}
          left={t ? { kcal: Math.round((t.kcal ?? 0) - totals.kcal), protein_g: Math.round((t.protein_g ?? 0) - totals.protein_g), carbs_g: Math.round((t.carbs_g ?? 0) - totals.carbs_g), fat_g: Math.round((t.fat_g ?? 0) - totals.fat_g) } : null}
          kj={kj}
          outs={outs}
          onLog={() => {
            setOutPanel(false);
            setPicker({ meal: EATING_OUT, eatingOut: true });
          }}
          onClose={() => setOutPanel(false)}
        />
      ) : null}
    </>
  );
}

function EatingOut({
  userId,
  date,
  aiOn,
  left,
  kj,
  outs,
  onLog,
  onClose,
}: {
  userId: string;
  date: string;
  aiOn: boolean;
  left: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
  kj: boolean;
  outs: Out[];
  onLog: () => void;
  onClose: () => void;
}) {
  const { COACH_NAME, HIM } = useBrand();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, start] = useTransition();
  const [uploaded, setUploaded] = useState<{ file: File; path: string } | null>(null);
  const [picks, setPicks] = useState<{ picks: MenuPick[]; tip?: string } | null>(null);
  const [logged, setLogged] = useState<string[]>([]);
  // The menu is saved once per photo, so Adam can look back over it later. He isn't expected to reply.
  const [savedPath, setSavedPath] = useState<string | null>(null);

  /** Upload the photo once, and reuse it for suggestions and for Adam. */
  async function upload(): Promise<string | null | { error: string }> {
    if (!file) return null;
    if (uploaded?.file === file) return uploaded.path;
    if (file.size > 15 * 1024 * 1024) return { error: "That photo is too big. Try a screenshot instead." };
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from("menu-photos").upload(path, file, { contentType: file.type || "image/jpeg" });
    if (error) return { error: "The photo didn't upload. Check your signal and try again." };
    setUploaded({ file, path });
    return path;
  }

  function help() {
    setMsg(null);
    setPicks(null);
    start(async () => {
      const up = await upload();
      if (up && typeof up === "object") return setMsg({ error: up.error });
      if (!up) return setMsg({ error: "Add a photo of the menu first." });
      if (savedPath !== up) {
        const saved = await sendEatingOut({ photo_path: up, note: note.trim() || null, remaining: left ?? {} });
        if (!saved.error) setSavedPath(up);
      }
      if (!aiOn) return setMsg({ ok: `Suggestions aren't switched on yet. Your menu's saved, so ${COACH_NAME} can look over it at your next check-in.` });
      const r = await suggestFromMenu({ photo_path: up, note: note.trim() || null, remaining: left ?? {} });
      if (r.error || !r.picks) return setMsg({ error: r.error ?? "No suggestions came back." });
      setPicks({ picks: r.picks, tip: r.tip });
    });
  }

  function logPick(p: MenuPick) {
    setMsg(null);
    start(async () => {
      const r = await logRestaurantEstimate({ date, meal: EATING_OUT, name: p.name, kcal: p.kcal, protein_g: p.protein_g, carbs_g: p.carbs_g, fat_g: p.fat_g });
      if (r.error) setMsg({ error: r.error });
      else setLogged((l) => [...l, p.name]);
    });
  }

  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel" role="dialog" aria-label="Eating out">
        <div className="panel-head">
          <div>
            <span className="eyebrow">Eating out</span>
            <h2>Get help choosing</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Snap the menu and you&apos;ll get the dishes that fit the rest of your day best, with a simple tweak to ask for.
        </p>
        {left ? (
          <p className="alert ok small" style={{ margin: 0 }}>
            You&apos;ve got <b>{energyText(Math.max(0, left.kcal), kj)}</b> left today · P {Math.max(0, left.protein_g)} g · C {Math.max(0, left.carbs_g)} g · F {Math.max(0, left.fat_g)} g.
          </p>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setPicks(null);
          }}
        />
        <button className="btn" onClick={() => fileRef.current?.click()}>
          {file ? `📷 ${file.name.slice(0, 30)}` : "📷 Take or choose a photo"}
        </button>
        <label className="field">
          <span>
            Anything to go on? <span className="hint">(optional)</span>
          </span>
          <textarea className="ctl" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Italian place, I fancy pasta" />
        </label>
        <button className="btn primary" onClick={help} disabled={busy || !file}>
          {busy && !picks ? "Reading the menu…" : "✨ Get help choosing"}
        </button>
        {picks ? (
          <div className="stack" style={{ gap: 8 }}>
            <span className="muted small">Best fit first. Numbers are estimates for a normal portion, so treat them as a guide.</span>
            {picks.picks.map((p, i) => (
              <div key={i} className="menupick">
                <div className="row" style={{ justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                  <b>
                    {i + 1}. {p.name}
                  </b>
                  <span className="num small">{energyText(p.kcal, kj)}</span>
                </div>
                <span className="small">{p.why}</span>
                {p.ask_for ? <span className="small muted">Ask for: {p.ask_for}</span> : null}
                <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                  <span className="muted small">
                    P {p.protein_g} · C {p.carbs_g} · F {p.fat_g}
                  </span>
                  <button className="mini" onClick={() => logPick(p)} disabled={busy || logged.includes(p.name)}>
                    {logged.includes(p.name) ? "Logged ✓" : "I had this"}
                  </button>
                </div>
              </div>
            ))}
            {picks.tip ? <p className="small" style={{ margin: 0 }}>{picks.tip}</p> : null}
          </div>
        ) : null}
        {msg?.error ? <p className="alert error small">{msg.error}</p> : null}
        {msg?.ok ? <p className="alert ok small">{msg.ok}</p> : null}
        <span className="muted small">Your menu is saved so {COACH_NAME} can look back over it at your check-in. No need to wait for {HIM}.</span>
        <hr className="sep" />
        <button className="btn" onClick={onLog}>
          + Log what you had
        </button>
      </aside>
    </>,
    document.body,
  );
}

function SavedMeals({
  meal,
  saved,
  byId,
  kj,
  busy,
  onLog,
  onDelete,
  onClose,
}: {
  meal: string;
  saved: SavedMeal[];
  byId: Map<string, Food>;
  kj: boolean;
  busy: boolean;
  onLog: (m: SavedMeal) => void;
  onDelete: (m: SavedMeal) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel sheet" role="dialog" aria-label="Saved meals">
        <div className="sheet-grab" aria-hidden="true" />
        <div className="panel-head">
          <div>
            <span className="eyebrow">Add to {meal}</span>
            <h2>Your saved meals</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {saved.map((m) => {
          const t = sum(m.items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {})));
          return (
            <div key={m.id} className="bx">
              <div className="bx-head">
                <div>
                  <b>{m.name}</b>
                  <div className="muted small">
                    {m.items.length} {m.items.length === 1 ? "food" : "foods"} · {energyText(t.kcal, kj)} · P {Math.round(t.protein_g)} · C {Math.round(t.carbs_g)} · F {Math.round(t.fat_g)}
                  </div>
                </div>
                {editing ? (
                  <button className="mini" disabled={busy} onClick={() => onDelete(m)} aria-label={`Delete ${m.name}`}>
                    Delete
                  </button>
                ) : (
                  <button className="mini pink" disabled={busy} onClick={() => onLog(m)}>
                    Log it
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <span className="muted small">Logging a saved meal adds each food on its own, so you can change any amount after.</span>
        <button className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setEditing((e) => !e)}>
          {editing ? "Done" : "Edit saved meals"}
        </button>
      </aside>
    </>,
    document.body,
  );
}

/** The client's own recipes (0093): pick a portion and log it to this meal. */
function MyRecipes({
  meal,
  recipes,
  byId,
  kj,
  busy,
  onLog,
  onClose,
}: {
  meal: string;
  recipes: Recipe[];
  byId: Map<string, Food>;
  kj: boolean;
  busy: boolean;
  onLog: (r: Recipe, servings: number) => void;
  onClose: () => void;
}) {
  const [portions, setPortions] = useState<Record<string, number>>({});
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel sheet" role="dialog" aria-label="My recipes">
        <div className="sheet-grab" aria-hidden="true" />
        <div className="panel-head">
          <div>
            <span className="eyebrow">Add to {meal}</span>
            <h2>My recipes</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {recipes.map((r) => {
          const n = portions[r.id] ?? 1;
          const t = recipeTotals(r, n, byId);
          return (
            <div key={r.id} className="bx">
              <div className="bx-head">
                <div>
                  <b>{r.title}</b>
                  <div className="muted small num">
                    {energyText(t.kcal, kj)} · P {Math.round(t.protein_g)} · C {Math.round(t.carbs_g)} · F {Math.round(t.fat_g)}
                  </div>
                </div>
                <button className="mini pink" disabled={busy || !r.items.length} onClick={() => onLog(r, n)}>
                  Log it
                </button>
              </div>
              <div className="stepper" style={{ alignSelf: "flex-start" }}>
                <button aria-label={`Less ${r.title}`} onClick={() => setPortions((p) => ({ ...p, [r.id]: Math.max(0.5, n - 0.5) }))} disabled={n <= 0.5}>
                  −
                </button>
                <b className="num small">{servingsText(n)}</b>
                <button aria-label={`More ${r.title}`} onClick={() => setPortions((p) => ({ ...p, [r.id]: Math.min(8, n + 0.5) }))} disabled={n >= 8}>
                  +
                </button>
              </div>
            </div>
          );
        })}
        <span className="muted small">Each ingredient goes in your diary, so you can change any amount after.</span>
        <Link href="/app/food/recipes" className="link small" style={{ alignSelf: "flex-start" }}>
          Make or change a recipe ›
        </Link>
      </aside>
    </>,
    document.body,
  );
}
