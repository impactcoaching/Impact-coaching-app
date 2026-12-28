"use client";

import { AmountField } from "@/components/AmountField";
import { useMemo, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { saveNutritionPlan } from "@/app/actions/nutrition";
import { FoodPicker } from "@/components/FoodPicker";
import { NumField } from "@/components/NumField";
import { RecipeThumb } from "@/components/RecipeThumb";
import { recipeTotals, scaleRecipe, servingsText, type Recipe } from "@/lib/recipes";
import {
  amountText,
  cookedText,
  gramsNote,
  PORTIONS,
  STYLES,
  WEEKDAYS,
  blankDayType,
  dayTypeLabel,
  energyText,
  forGrams,
  kcalFromMacros,
  sum,
  swapGrams,
  type DayType,
  type Food,
  type Style,
  planDiet,
  type MealOption,
  type PlanItem,
} from "@/lib/nutrition";
import { MAX_OPTIONS, fillSuggestions, gapFrom, gapText, matchItems, optionName, swapVariants, totalsOf, type Candidate, type FoodRules, type Suggestion } from "@/lib/meal-options";
import { macroTarget, matchDay, sameMeal, sourceOf, type LoggedMeal } from "@/lib/logged-plan";


export function PlanBuilder({
  planId,
  initialStyle,
  initialNotes,
  initialDays,
  foods: initialFoods,
  candidates = [],
  rules = null,
  clientFirst,
  country,
  kj,
  onSave,
  recipes = [],
  logged = [],
  from = null,
}: {
  /** What the client logged lately, meal by meal, for From their diary. Templates have none. */
  logged?: LoggedMeal[];
  /** The logged day this draft was made from, and which day type it went into. */
  from?: { date: string; day: number } | null;
  /** The recipe library (SQL 0067), so a meal can be made from a recipe. Templates leave it out. */
  recipes?: Recipe[];
  planId?: string;
  /** Saves the plan. Defaults to the client's plan; templates pass their own. */
  onSave?: (plan: Omit<Parameters<typeof saveNutritionPlan>[0], "planId">) => Promise<{ error?: string }>;
  initialStyle: Style;
  initialNotes: string | null;
  initialDays: DayType[];
  foods: Food[];
  /** Meals from the template library for Fill options. */
  candidates?: Candidate[];
  /** The client's food rules, so Fill options only suggests what they can eat. Templates have none. */
  rules?: { eats: string | null; dietaryNeeds: string | null; allergies: string[]; country: string | null } | null;
  clientFirst: string;
  country: string | null;
  kj: boolean;
}) {
  const [style, setStyle] = useState<Style>(initialStyle);
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [days, setDays] = useState<DayType[]>(initialDays.length ? initialDays : [blankDayType("Every day", [1, 2, 3, 4, 5, 6, 7])]);
  const [active, setActive] = useState(from && from.day > 0 && from.day < initialDays.length ? from.day : 0);
  const [foods, setFoods] = useState(initialFoods);
  const [picker, setPicker] = useState<{ mi: number; sel: number; ii?: number } | null>(null); // meal index and option (0 = option 1), and the food being swapped
  const [sel, setSel] = useState<Record<string, number>>({}); // open option per `${day}:${meal}`
  const [fill, setFill] = useState<number | null>(null); // meal index with Fill options open
  const [recipeFor, setRecipeFor] = useState<{ mi: number; o: number } | null>(null); // meal index and option
  const [recipeServ, setRecipeServ] = useState(1);
  const [diary, setDiary] = useState<Record<string, boolean>>({}); // From their diary open per `${day}:${meal}`
  const [beforeMatch, setBeforeMatch] = useState<{ was: DayType["meals"]; now: DayType["meals"] } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [saving, start] = useTransition();

  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const d = days[Math.min(active, days.length - 1)];

  function patch(p: Partial<DayType>) {
    setDays((cur) => cur.map((x, i) => (i === active ? { ...x, ...p } : x)));
    setDirty(true);
    setMsg(null);
  }
  function toggleDay(n: number) {
    // A weekday belongs to one day type only (within the same menu week).
    const wk = days[active]?.week ?? null;
    setDays((cur) =>
      cur.map((x, i) =>
        i === active
          ? { ...x, weekdays: x.weekdays.includes(n) ? x.weekdays.filter((w) => w !== n) : [...x.weekdays, n].sort() }
          : (x.week ?? null) === wk || !wk || !x.week
            ? { ...x, weekdays: x.weekdays.filter((w) => w !== n) }
            : x,
      ),
    );
    setDirty(true);
  }
  function addDay(copy: boolean) {
    if (days.length >= 12) return;
    const base = copy ? { ...d, id: undefined, name: `${d.name} copy`, weekdays: [], meals: d.meals.map((m) => ({ ...m, id: undefined, items: [...m.items] })) } : blankDayType(`Day ${days.length + 1}`);
    setDays((cur) => [...cur, base]);
    setActive(days.length);
    setDirty(true);
  }
  function removeDay() {
    setAskDelete(false);
    if (days.length <= 1) return;
    // Saved logs stay safe: on save the day type row goes, its meals and options go with it,
    // and any logged day that used it just loses the label (food logs are untouched).
    setDays((cur) => cur.filter((_, i) => i !== active));
    setActive(Math.max(0, active - 1));
    setSel({});
    setFill(null);
    setPicker(null);
    setRecipeFor(null);
    setDiary({});
    setDirty(true);
  }
  const setMeals = (meals: DayType["meals"]) => patch({ meals });
  const selOf = (mi: number) => Math.min(sel[`${active}:${mi}`] ?? 0, d.meals[mi]?.options?.length ?? 0);
  const openOpt = (mi: number, n: number) => setSel((cur) => ({ ...cur, [`${active}:${mi}`]: n }));
  /** The foods of option `o` (0 = the meal itself). */
  const itemsOf = (mi: number, o: number) => (o === 0 ? d.meals[mi].items : (d.meals[mi].options?.[o - 1]?.items ?? []));
  /** Option `o` of a meal (0 = the meal itself): its foods and any recipe it came from. */
  const optOf = (mi: number, o: number): MealOption => (o === 0 ? d.meals[mi] : (d.meals[mi].options?.[o - 1] ?? { name: "", notes: null, items: [] }));
  function patchOpt(mi: number, o: number, p: Partial<MealOption>) {
    setMeals(d.meals.map((x, j) => (j !== mi ? x : o === 0 ? { ...x, ...p } : { ...x, options: (x.options ?? []).map((op, k) => (k === o - 1 ? { ...op, ...p } : op)) })));
  }
  const setItems = (mi: number, o: number, items: PlanItem[]) => patchOpt(mi, o, { items });
  function addOption(mi: number, opt: { name: string; items: PlanItem[] }) {
    const m = d.meals[mi];
    if ((m.options?.length ?? 0) >= MAX_OPTIONS - 1) return;
    setMeals(d.meals.map((x, j) => (j === mi ? { ...x, options: [...(x.options ?? []), { name: opt.name, notes: null, items: opt.items }] } : x)));
    openOpt(mi, (m.options?.length ?? 0) + 1);
  }
  function removeOption(mi: number, o: number) {
    setMeals(d.meals.map((x, j) => (j === mi ? { ...x, options: (x.options ?? []).filter((_, k) => k !== o - 1) } : x)));
    openOpt(mi, 0);
  }
  /** Rescale an option's protein, carb and fat sources to match option 1. */
  function matchOption(mi: number, o: number) {
    setItems(mi, o, matchItems(itemsOf(mi, o), totalsOf(d.meals[mi].items, byId), byId));
  }
  /** Change the grams across the whole day so option 1 of every meal adds up to the day's targets. */
  function matchToTargets() {
    const target = macroTarget(d);
    if (!target) return;
    const grams = matchDay(d.meals.map((m) => m.items), target, byId);
    const now = d.meals.map((m, i) => ({ ...m, items: grams[i] }));
    setBeforeMatch({ was: d.meals, now });
    setMeals(now);
  }
  const foodRules: FoodRules | null = useMemo(
    () =>
      rules
        ? {
            diet: planDiet(rules.eats, rules.dietaryNeeds, days.flatMap((x) => x.meals.flatMap((m) => m.items.map((it) => byId.get(it.food_id))))),
            allergies: rules.allergies,
            said: rules.dietaryNeeds,
            country: rules.country,
          }
        : null,
    [rules, days, byId],
  );

  // The food being swapped, when the food picker was opened with Swap.
  const swapItem = picker?.ii != null && d.meals[picker.mi] ? itemsOf(picker.mi, picker.sel)[picker.ii] : undefined;
  const swapFood = swapItem ? byId.get(swapItem.food_id) : undefined;
  const swapping = swapItem && swapFood ? { food: swapFood, grams: swapItem.grams } : null;

  const macroKcal = kcalFromMacros(d.protein_g, d.carbs_g, d.fat_g);
  const kcalGap = d.kcal && macroKcal ? Math.abs(macroKcal - d.kcal) / d.kcal : 0;
  const planTotals = sum(d.meals.flatMap((m) => m.items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {}))));
  // The furthest any mix of picks can land from option 1's day (sum of each meal's worst option), so the coach knows the day holds.
  const worstMix = d.meals.reduce(
    (acc, m) => {
      const base = totalsOf(m.items, byId);
      const gaps = (m.options ?? []).map((o) => gapFrom(base, totalsOf(o.items, byId)));
      return { kcal: acc.kcal + Math.max(0, ...gaps.map((g) => Math.abs(g.kcal))), off: acc.off + gaps.filter((g) => !g.ok).length, any: acc.any || gaps.length > 0 };
    },
    { kcal: 0, off: 0, any: false },
  );

  function save() {
    start(async () => {
      const plan = {
        style,
        notes: notes.trim() || null,
        dayTypes: days.map((x) => ({
          ...x,
          notes: x.notes?.trim() || null,
          meals: x.meals.map((m) => ({
            name: m.name,
            notes: m.notes,
            items: m.items,
            recipe_id: m.recipe_id ?? null,
            recipe_servings: m.recipe_servings ?? null,
            options: (m.options ?? [])
              .filter((o) => o.items.length)
              .map((o) => ({ name: o.name.trim() || "Option", notes: o.notes, items: o.items, recipe_id: o.recipe_id ?? null, recipe_servings: o.recipe_servings ?? null })),
          })),
        })),
      };
      const r = onSave ? await onSave(plan) : await saveNutritionPlan({ ...plan, planId: planId ?? "" });
      if (r.error) setMsg({ error: r.error });
      else {
        setMsg({ ok: "Saved." });
        setDirty(false);
      }
    });
  }

  const field = (label: string, key: keyof DayType, unit?: string, hint?: string) => (
    <label>
      {label}
      {unit ? ` (${unit})` : ""}
      <NumField
        className="ctl num"
        min={0}
        decimal={key === "palms" || key === "fists" || key === "cupped" || key === "thumbs"}
        value={d[key] as number | null}
        placeholder={hint}
        onValue={(n) => patch({ [key]: n } as Partial<DayType>)}
      />
    </label>
  );

  return (
    <div className="card" id="plan">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <h2>The plan</h2>
        <button className="btn primary" onClick={save} disabled={saving || !dirty}>
          {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
        </button>
      </div>
      {msg?.error ? <p className="alert error">{msg.error}</p> : null}

      <div className="choices" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        {(Object.keys(STYLES) as Style[]).map((s) => (
          <label key={s} className="choice">
            <input
              type="radio"
              checked={style === s}
              onChange={() => {
                setStyle(s);
                setDirty(true);
              }}
            />
            <span>
              <b>{STYLES[s].label}</b>
              <br />
              <span className="muted small">{STYLES[s].sub}</span>
            </span>
          </label>
        ))}
      </div>

      <label className="field">
        <span>
          Notes for {clientFirst} <span className="hint">(optional)</span>
        </span>
        <textarea className="ctl" rows={2} value={notes} placeholder="e.g. Hit protein first. Keep veg high on rest days." onChange={(e) => (setNotes(e.target.value), setDirty(true))} />
      </label>

      <div className="wtabs">
        {days.map((x, i) => (
          <a key={i} href="#" aria-current={i === active ? "page" : undefined} onClick={(e) => (e.preventDefault(), setActive(i), setAskDelete(false))}>
            {x.name ? dayTypeLabel(x) : "Untitled"}
          </a>
        ))}
        {days.length < 12 ? (
          <>
            <button className="link" onClick={() => addDay(false)}>
              + Day type
            </button>
            <button className="link" onClick={() => addDay(true)}>
              Copy this one
            </button>
          </>
        ) : null}
        {days.length > 1 ? (
          askDelete ? (
            <span className="row" style={{ gap: 10, alignItems: "center" }}>
              <span className="muted small">Delete {d.name || "this day"}?</span>
              <button className="link" onClick={removeDay}>
                Yes, delete
              </button>
              <button className="link" style={{ color: "var(--muted)" }} onClick={() => setAskDelete(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button className="link" style={{ color: "var(--muted)" }} onClick={() => setAskDelete(true)}>
              Delete this day
            </button>
          )
        ) : null}
      </div>

      <div className="bx">
        <div className="bx-head">
          <label className="field" style={{ flex: 1, minWidth: 200 }}>
            <span>Day type name</span>
            <input className="ctl" value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="e.g. Training day" />
          </label>
        </div>
        <div>
          <span className="muted small">Used on</span>
          <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            {WEEKDAYS.map((w, i) => (
              <button key={w} className={`mini${d.weekdays.includes(i + 1) ? " done" : ""}`} aria-pressed={d.weekdays.includes(i + 1)} onClick={() => toggleDay(i + 1)}>
                {w}
              </button>
            ))}
          </div>
          <span className="muted small">{clientFirst} can switch the day type in their diary if their week changes.</span>
        </div>
        <div>
          <label className="field" style={{ maxWidth: 260 }}>
            <span>
              Menu week <span className="hint">(for menus that change each Monday)</span>
            </span>
            <select className="ctl" value={d.week ?? ""} onChange={(e) => patch({ week: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Every week</option>
              {[1, 2, 3, 4].map((w) => (
                <option key={w} value={w}>
                  Week {w}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="bx-grid">
          {field("Calories", "kcal", "kcal")}
          {field("Protein", "protein_g", "g")}
          {field("Carbs", "carbs_g", "g")}
          {field("Fat", "fat_g", "g")}
          {field("Fibre", "fibre_g", "g")}
          {field("Sodium", "sodium_mg", "mg")}
          <label>
            Water (litres)
            <NumField
              className="ctl num"
              decimal
              min={0}
              value={d.water_ml != null ? d.water_ml / 1000 : null}
              onValue={(l) => patch({ water_ml: l == null ? null : Math.round(l * 1000) })}
            />
          </label>
        </div>
        {macroKcal ? (
          <span className={kcalGap > 0.05 ? "warnline" : "muted small"}>
            Macros add up to {energyText(macroKcal, kj)}.
            {kcalGap > 0.05 ? (
              <>
                {" "}
                That&apos;s {Math.round(kcalGap * 100)}% off the calorie target.{" "}
                <button className="link small" onClick={() => patch({ kcal: macroKcal })}>
                  Use {macroKcal}
                </button>
              </>
            ) : null}
          </span>
        ) : null}
        {kj && d.kcal ? <span className="muted small">{clientFirst} sees this as {energyText(d.kcal, true)}.</span> : null}

        {style === "portions" ? (
          <>
            <span className="eyebrow">Hand portions per day</span>
            <div className="bx-grid">
              {PORTIONS.map((p) => (
                <span key={p.key}>{field(`${p.icon} ${p.label} (${p.what})`, p.key)}</span>
              ))}
            </div>
          </>
        ) : null}

        <label className="field">
          <span>
            Notes for this day <span className="hint">(optional)</span>
          </span>
          <input className="ctl" value={d.notes ?? ""} onChange={(e) => patch({ notes: e.target.value || null })} />
        </label>
      </div>

      {style === "plan" ? (
        <div className="stack" style={{ gap: 12 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Meals for {d.name || "this day"}</h2>
            <span className="muted small">
              {energyText(planTotals.kcal, kj)} · P {planTotals.protein_g} · C {planTotals.carbs_g} · F {planTotals.fat_g} · sodium {planTotals.sodium_mg} mg
            </span>
          </div>
          {d.kcal ? (
            <span className={Math.abs(planTotals.kcal - d.kcal) > d.kcal * 0.05 ? "warnline" : "muted small"}>
              The meals come to {Math.round(planTotals.kcal)} of {d.kcal} kcal
              {d.protein_g ? `, ${planTotals.protein_g} of ${d.protein_g} g protein` : ""}.
            </span>
          ) : null}
          {macroTarget(d) && d.meals.some((m) => m.items.length) ? (
            <div className="row" style={{ gap: 14 }}>
              <button className="btn" onClick={matchToTargets} disabled={d.meals.some((m) => !m.items.length)}>
                Match amounts to targets
              </button>
              {beforeMatch?.now === d.meals ? (
                <button className="link small" onClick={() => setMeals(beforeMatch.was)}>
                  Undo
                </button>
              ) : null}
              {d.meals.some((m) => !m.items.length) ? <span className="muted small">Add food to {d.meals.filter((m) => !m.items.length).map((m) => m.name).join(" and ")} first.</span> : null}
            </div>
          ) : null}
          {worstMix.any ? (
            <span className={worstMix.off ? "warnline" : "okline"}>
              {worstMix.off
                ? `${worstMix.off} ${worstMix.off === 1 ? "option doesn't" : "options don't"} match option 1 closely. Tap Match on ${worstMix.off === 1 ? "it" : "each"} so any mix of picks keeps the day on target.`
                : `Every option matches option 1, so any mix of picks stays within ${worstMix.kcal} kcal of the day.`}
            </span>
          ) : null}
          {d.meals.map((m, mi) => {
            const o = selOf(mi);
            const items = itemsOf(mi, o);
            const t = totalsOf(items, byId);
            const base = o === 0 ? t : totalsOf(m.items, byId);
            const gap = o === 0 ? null : gapFrom(base, t);
            const opts = m.options ?? [];
            const had = logged.filter((l) => sameMeal(l.meal, m.name)).sort((a, b) => b.date.localeCompare(a.date));
            const showDiary = had.length > 0 && (diary[`${active}:${mi}`] ?? (!!from && active === from.day));
            const src = showDiary ? sourceOf(items, had, from?.date) : null;
            return (
              <div key={mi} className="bx">
                <div className="bx-head">
                  <input
                    className="ctl"
                    style={{ flex: 1, minWidth: 160 }}
                    value={m.name}
                    onChange={(e) => setMeals(d.meals.map((x, j) => (j === mi ? { ...x, name: e.target.value } : x)))}
                    aria-label="Meal name"
                  />
                  <span className="muted small">
                    {energyText(t.kcal, kj)} · P {t.protein_g} · C {t.carbs_g} · F {t.fat_g}
                  </span>
                  <button className="iconbtn" aria-label="Remove meal" onClick={() => setMeals(d.meals.filter((_, j) => j !== mi))}>
                    ✕
                  </button>
                </div>
                <div className="otabs" role="group" aria-label={`${m.name} options`}>
                  <button className="mini" aria-pressed={o === 0} onClick={() => openOpt(mi, 0)}>
                    1{opts.length ? ` ${optionName(m.items, byId)}` : " Option 1"}
                  </button>
                  {opts.map((op, k) => (
                    <button
                      key={k}
                      className={`mini${gapFrom(totalsOf(m.items, byId), totalsOf(op.items, byId)).ok ? "" : " off"}`}
                      aria-pressed={o === k + 1}
                      onClick={() => openOpt(mi, k + 1)}
                    >
                      {k + 2} {op.name}
                    </button>
                  ))}
                  {opts.length < MAX_OPTIONS - 1 && m.items.length ? (
                    <>
                      <button className="mini add" onClick={() => addOption(mi, { name: `Option ${opts.length + 2}`, items: [] })}>
                        + Option
                      </button>
                      <button className="mini pink" onClick={() => setFill(mi)}>
                        Fill options
                      </button>
                    </>
                  ) : null}
                </div>
                {o > 0 ? (
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <input
                      className="ctl"
                      style={{ flex: 1, minWidth: 160 }}
                      value={opts[o - 1]?.name ?? ""}
                      maxLength={60}
                      aria-label="Option name"
                      onChange={(e) => setMeals(d.meals.map((x, j) => (j === mi ? { ...x, options: opts.map((op, k) => (k === o - 1 ? { ...op, name: e.target.value } : op)) } : x)))}
                    />
                    <button className="link small" style={{ color: "var(--muted)" }} onClick={() => removeOption(mi, o)}>
                      Remove option
                    </button>
                  </div>
                ) : null}
                {gap && items.length ? (
                  <span className={gap.ok ? "okline" : "warnline"}>
                    {gap.ok ? "Matches option 1" : `Off option 1 by ${gapText(gap)}`}
                    {!gap.ok ? (
                      <>
                        {" "}
                        <button className="link small" onClick={() => matchOption(mi, o)}>
                          Match
                        </button>
                      </>
                    ) : null}
                  </span>
                ) : null}
                {(() => {
                  const cur = optOf(mi, o);
                  const r = cur.recipe_id ? recipes.find((x) => x.id === cur.recipe_id) : null;
                  return r ? (
                    <div className="recipe-line">
                      <RecipeThumb recipe={r} className="recipe-thumb" />
                      <span>
                        <b className="small">{r.title}</b> <span className="chip pink">Recipe</span>
                        <span className="muted small" style={{ display: "block" }}>
                          {servingsText(cur.recipe_servings ?? 1)}. Change any grams below just for {clientFirst}; the recipe stays as it is.{" "}
                          <button className="link small" onClick={() => patchOpt(mi, o, { recipe_id: null, recipe_servings: null })}>
                            Unlink
                          </button>
                        </span>
                      </span>
                    </div>
                  ) : null;
                })()}
                {showDiary ? (
                  <div className="otabs lp-days" role="group" aria-label={`What ${clientFirst} had for ${m.name}`}>
                    <span className="muted small">What they had on</span>
                    {had.slice(0, 8).map((l) => (
                      <button key={l.date} className="mini" aria-pressed={src?.date === l.date} disabled={!l.items.length} onClick={() => patchOpt(mi, o, { items: l.items.slice(0, 30).map((x) => ({ ...x })), recipe_id: null, recipe_servings: null })}>
                        {new Date(`${l.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" })}
                      </button>
                    ))}
                  </div>
                ) : null}
                {src?.leftOut.length ? (
                  <span className="warnline">Logged but not brought over: {src.leftOut.map((x) => `${x.name} (${x.out ? "ate out, " : ""}about ${x.kcal} kcal)`).join(", ")}.</span>
                ) : null}
                {items.map((it, ii) => {
                  const f = byId.get(it.food_id);
                  const was = src?.items.find((x) => x.food_id === it.food_id)?.grams;
                  return (
                    <div key={ii} className="frow swaps">
                      <span>
                        <b>{f ? f.name : "Food"}</b>
                        {f?.brand ? <span className="muted small"> · {f.brand}</span> : null}
                        {gramsNote(f, it.grams) || cookedText(f, it.grams) ? <span className="cooked">{[gramsNote(f, it.grams), cookedText(f, it.grams)].filter(Boolean).join(" · ")}</span> : null}
                        {was != null && Math.abs(was - it.grams) >= 1 ? <span className="cooked">Logged {amountText(f, was)}</span> : null}
                      </span>
                      <AmountField food={f} grams={it.grams} onGrams={(g) => setItems(mi, o, items.map((y, k) => (k === ii ? { ...y, grams: g } : y)))} />
                      {f ? (
                        <button className="mini" aria-label={`Swap ${f.name}`} onClick={() => setPicker({ mi, sel: o, ii })}>
                          Swap
                        </button>
                      ) : null}
                      <button className="iconbtn" aria-label="Remove food" onClick={() => setItems(mi, o, items.filter((_, k) => k !== ii))}>
                        ✕
                      </button>
                    </div>
                  );
                })}
                <div className="row" style={{ gap: 14 }}>
                  <button className="link small" onClick={() => setPicker({ mi, sel: o })}>
                    + Add food
                  </button>
                  {had.length && !showDiary ? (
                    <button className="link small" onClick={() => setDiary((cur) => ({ ...cur, [`${active}:${mi}`]: true }))}>
                      From their diary
                    </button>
                  ) : null}
                  {recipes.length ? (
                    <button
                      className="link small"
                      onClick={() => {
                        setRecipeServ(optOf(mi, o).recipe_servings ?? 1);
                        setRecipeFor({ mi, o });
                      }}
                    >
                      {optOf(mi, o).recipe_id ? "Change recipe" : "+ Add a recipe"}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
          {d.meals.length < 10 ? (
            <button className="btn" onClick={() => setMeals([...d.meals, { name: `Meal ${d.meals.length + 1}`, notes: null, items: [] }])}>
              + Add a meal
            </button>
          ) : null}
          <span className="muted small">{clientFirst} can swap any food for another and the app works out the grams to match its protein, carbs or fat.</span>
        </div>
      ) : null}

      {msg?.ok && !dirty ? <p className="alert ok small">{msg.ok}</p> : null}

      {fill !== null && d.meals[fill] ? (
        <FillOptions
          meal={d.meals[fill]}
          suggestions={fillSuggestions(
            d.meals[fill],
            d.meals[fill].options ?? [],
            [...candidates, ...swapVariants(d.meals[fill], foods, byId, foodRules)],
            byId,
            foodRules,
          )}
          room={MAX_OPTIONS - 1 - (d.meals[fill].options?.length ?? 0)}
          clientFirst={rules ? clientFirst : null}
          kj={kj}
          byId={byId}
          onClose={() => setFill(null)}
          onAdd={(picked) => {
            const mi = fill;
            const m = d.meals[mi];
            const room = MAX_OPTIONS - 1 - (m.options?.length ?? 0);
            setMeals(d.meals.map((x, j) => (j === mi ? { ...x, options: [...(x.options ?? []), ...picked.slice(0, room).map((p) => ({ name: p.name, notes: null, items: p.items, recipe_id: p.recipe_id ?? null, recipe_servings: p.recipe_id ? 1 : null }))] } : x)));
            openOpt(mi, (m.options?.length ?? 0) + 1);
            setFill(null);
          }}
        />
      ) : null}

      {recipeFor !== null && d.meals[recipeFor.mi] ? (
        <>
          <div className="scrim" onClick={() => setRecipeFor(null)} />
          <aside className="panel sheet" role="dialog" aria-label="Add a recipe">
            <span className="sheet-grab" aria-hidden />
            <div className="panel-head">
              <h2>Add a recipe to {d.meals[recipeFor.mi].name}{recipeFor.o ? `, option ${recipeFor.o + 1}` : ""}</h2>
              <button className="iconbtn" onClick={() => setRecipeFor(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="small">Servings</span>
              <div className="stepper">
                <button aria-label="Fewer" onClick={() => setRecipeServ((v) => Math.max(0.5, v - 0.5))}>
                  −
                </button>
                <b className="num">{servingsText(recipeServ)}</b>
                <button aria-label="More" onClick={() => setRecipeServ((v) => Math.min(8, v + 0.5))}>
                  +
                </button>
              </div>
            </div>
            {itemsOf(recipeFor.mi, recipeFor.o).length ? <span className="muted small">This replaces the foods in the meal.</span> : null}
            <div className="picker-list">
              {recipes
                .filter((r) => r.items.length)
                .map((r) => {
                  const t = recipeTotals(r, recipeServ, byId);
                  return (
                    <button
                      key={r.id}
                      className="recipe-fit"
                      onClick={() => {
                        const items = scaleRecipe(r, recipeServ).filter((it) => it.grams >= 1);
                        patchOpt(recipeFor.mi, recipeFor.o, recipeFor.o ? { items, recipe_id: r.id, recipe_servings: recipeServ, name: r.title.slice(0, 60) } : { items, recipe_id: r.id, recipe_servings: recipeServ });
                        setRecipeFor(null);
                      }}
                    >
                      <RecipeThumb recipe={r} className="recipe-thumb" />
                      <span>
                        <b className="small">{r.title}</b>
                        <small className="num">
                          {energyText(t.kcal, kj)} · P {t.protein_g} · C {t.carbs_g} · F {t.fat_g}
                        </small>
                      </span>
                      <span className="chip pink">Add</span>
                    </button>
                  );
                })}
            </div>
          </aside>
        </>
      ) : null}

      {picker !== null ? (
        <FoodPicker
          title={swapping ? `Swap ${swapping.food.name}` : "Add food to the meal"}
          {...(swapping ? { confirmLabel: "Swap", startGrams: (to: Food) => swapGrams(swapping.food, swapping.grams, to), swapFrom: { ...swapping, diet: foodRules?.diet ?? "any", allergies: foodRules?.allergies } } : {})}
          foods={foods}
          country={country}
          kj={kj}
          onSaved={(f) => setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]))}
          onClose={() => setPicker(null)}
          onPick={(f, g) => {
            setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]));
            setItems(picker.mi, picker.sel, swapping ? itemsOf(picker.mi, picker.sel).map((y, k) => (k === picker.ii ? { food_id: f.id, grams: g } : y)) : [...itemsOf(picker.mi, picker.sel), { food_id: f.id, grams: g }]);
            setPicker(null);
          }}
        />
      ) : null}
    </div>
  );
}

const SOURCES = { all: "All", template: "Your templates", swap: "Swapped foods", recipe: "Recipes" } as const;

/** Meals from the template library (and swaps of this meal), scaled to option 1, that the client can eat. Tick the ones to keep. */
function FillOptions({
  meal,
  suggestions,
  room,
  clientFirst,
  kj,
  byId,
  onClose,
  onAdd,
}: {
  meal: DayType["meals"][number];
  suggestions: Suggestion[];
  room: number;
  clientFirst: string | null;
  kj: boolean;
  byId: Map<string, Food>;
  onClose: () => void;
  onAdd: (picked: Suggestion[]) => void;
}) {
  const [src, setSrc] = useState<keyof typeof SOURCES>("all");
  const [picked, setPicked] = useState<Set<number>>(() => new Set(suggestions.slice(0, room).map((_, i) => i)));
  const base = totalsOf(meal.items, byId);
  const shown = suggestions.map((s, i) => ({ s, i })).filter(({ s }) => src === "all" || s.source === src);
  const has = new Set(suggestions.map((s) => s.source));
  const n = picked.size;
  const toggle = (i: number) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else if (next.size < room) next.add(i);
      return next;
    });
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel sheet wide" role="dialog" aria-label={`Fill options for ${meal.name}`}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="panel-head">
          <div>
            <span className="eyebrow">Fill options</span>
            <h2>{meal.name}</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <span className="muted small">
          Matching option 1: <b style={{ color: "var(--fg)" }}>{energyText(base.kcal, kj)} · P {Math.round(base.protein_g)} · C {Math.round(base.carbs_g)} · F {Math.round(base.fat_g)}</b>
          {clientFirst ? ` · only foods that suit ${clientFirst}'s food rules` : ""}
        </span>
        {has.size > 1 ? (
          <div className="otabs">
            {(Object.keys(SOURCES) as (keyof typeof SOURCES)[])
              .filter((k) => k === "all" || has.has(k as Suggestion["source"]))
              .map((k) => (
                <button key={k} className="mini" aria-pressed={src === k} onClick={() => setSrc(k)}>
                  {SOURCES[k]}
                </button>
              ))}
          </div>
        ) : null}
        {shown.length ? (
          shown.map(({ s, i }) => (
            <button key={i} type="button" className="sug" aria-pressed={picked.has(i)} onClick={() => toggle(i)}>
              <span className="tick">{picked.has(i) ? "✓" : ""}</span>
              <span>
                <b>{s.name}</b>
                <span className="muted small" style={{ display: "block" }}>
                  {s.items
                    .map((it) => `${byId.get(it.food_id)?.name.split(",")[0] ?? "Food"} ${Math.round(it.grams)} g`)
                    .join(" · ")}
                </span>
              </span>
              <span className="muted small num" style={{ textAlign: "right" }}>
                {gapText(s.gap).split(" · ")[0]}
                <br />P {Math.round(s.totals.protein_g)} · C {Math.round(s.totals.carbs_g)} · F {Math.round(s.totals.fat_g)}
              </span>
            </button>
          ))
        ) : (
          <p className="muted small">Nothing in the library matches this meal closely enough. Add an option and pick the foods yourself, then tap Match.</p>
        )}
        <button className="btn primary" disabled={!n} onClick={() => onAdd([...picked].sort((a, b) => a - b).map((i) => suggestions[i]))}>
          {n ? `Add ${n} option${n > 1 ? "s" : ""}` : room ? "Pick at least one" : "This meal has 5 options"}
        </button>
      </aside>
    </>,
    document.body,
  );
}
