"use client";

import { useMemo, useState, useTransition } from "react";
import { saveNutritionPlan } from "@/app/actions/nutrition";
import { FoodPicker } from "@/components/FoodPicker";
import { NumField } from "@/components/NumField";
import { RecipeThumb } from "@/components/RecipeThumb";
import { recipeTotals, scaleRecipe, servingsText, type Recipe } from "@/lib/recipes";
import {
  cookedText,
  PORTIONS,
  STYLES,
  WEEKDAYS,
  blankDayType,
  dayTypeLabel,
  energyText,
  forGrams,
  kcalFromMacros,
  sum,
  type DayType,
  type Food,
  type Style,
} from "@/lib/nutrition";


export function PlanBuilder({
  planId,
  initialStyle,
  initialNotes,
  initialDays,
  foods: initialFoods,
  clientFirst,
  country,
  kj,
  onSave,
  recipes = [],
}: {
  /** The recipe library (SQL 0067), so a meal can be made from a recipe. Templates leave it out. */
  recipes?: Recipe[];
  planId?: string;
  /** Saves the plan. Defaults to the client's plan; templates pass their own. */
  onSave?: (plan: Omit<Parameters<typeof saveNutritionPlan>[0], "planId">) => Promise<{ error?: string }>;
  initialStyle: Style;
  initialNotes: string | null;
  initialDays: DayType[];
  foods: Food[];
  clientFirst: string;
  country: string | null;
  kj: boolean;
}) {
  const [style, setStyle] = useState<Style>(initialStyle);
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [days, setDays] = useState<DayType[]>(initialDays.length ? initialDays : [blankDayType("Every day", [1, 2, 3, 4, 5, 6, 7])]);
  const [active, setActive] = useState(0);
  const [foods, setFoods] = useState(initialFoods);
  const [picker, setPicker] = useState<number | null>(null); // meal index
  const [recipeFor, setRecipeFor] = useState<number | null>(null); // meal index
  const [recipeServ, setRecipeServ] = useState(1);
  const [dirty, setDirty] = useState(false);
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
    if (days.length <= 1) return;
    setDays((cur) => cur.filter((_, i) => i !== active));
    setActive(0);
    setDirty(true);
  }
  const setMeals = (meals: DayType["meals"]) => patch({ meals });

  const macroKcal = kcalFromMacros(d.protein_g, d.carbs_g, d.fat_g);
  const kcalGap = d.kcal && macroKcal ? Math.abs(macroKcal - d.kcal) / d.kcal : 0;
  const planTotals = sum(d.meals.flatMap((m) => m.items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {}))));

  function save() {
    start(async () => {
      const plan = {
        style,
        notes: notes.trim() || null,
        dayTypes: days.map((x) => ({ ...x, notes: x.notes?.trim() || null, meals: x.meals.map((m) => ({ name: m.name, notes: m.notes, items: m.items, recipe_id: m.recipe_id ?? null, recipe_servings: m.recipe_servings ?? null })) })),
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
    <div className="card">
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
          <a key={i} href="#" aria-current={i === active ? "page" : undefined} onClick={(e) => (e.preventDefault(), setActive(i))}>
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
      </div>

      <div className="bx">
        <div className="bx-head">
          <label className="field" style={{ flex: 1, minWidth: 200 }}>
            <span>Day type name</span>
            <input className="ctl" value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="e.g. Training day" />
          </label>
          {days.length > 1 ? (
            <button className="link small" style={{ color: "var(--muted)" }} onClick={removeDay}>
              Remove this day type
            </button>
          ) : null}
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
          {d.meals.map((m, mi) => {
            const t = sum(m.items.map((it) => (byId.get(it.food_id) ? forGrams(byId.get(it.food_id)!, it.grams) : {})));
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
                {(() => {
                  const r = m.recipe_id ? recipes.find((x) => x.id === m.recipe_id) : null;
                  return r ? (
                    <div className="recipe-line">
                      <RecipeThumb recipe={r} className="recipe-thumb" />
                      <span>
                        <b className="small">{r.title}</b> <span className="chip pink">Recipe</span>
                        <span className="muted small" style={{ display: "block" }}>
                          {servingsText(m.recipe_servings ?? 1)}. Change any grams below just for {clientFirst}; the recipe stays as it is.{" "}
                          <button className="link small" onClick={() => setMeals(d.meals.map((x, j) => (j === mi ? { ...x, recipe_id: null, recipe_servings: null } : x)))}>
                            Unlink
                          </button>
                        </span>
                      </span>
                    </div>
                  ) : null;
                })()}
                {m.items.map((it, ii) => {
                  const f = byId.get(it.food_id);
                  return (
                    <div key={ii} className="frow">
                      <span>
                        <b>{f ? f.name : "Food"}</b>
                        {f?.brand ? <span className="muted small"> · {f.brand}</span> : null}
                        {cookedText(f, it.grams) ? <span className="cooked">{cookedText(f, it.grams)}</span> : null}
                      </span>
                      <NumField
                        className="ctl num"
                        decimal
                        min={0}
                        fallback={0}
                        aria-label="Grams"
                        value={it.grams}
                        onValue={(n) =>
                          setMeals(d.meals.map((x, j) => (j === mi ? { ...x, items: x.items.map((y, k) => (k === ii ? { ...y, grams: n ?? 0 } : y)) } : x)))
                        }
                      />
                      <span className="muted small">g</span>
                      <button className="iconbtn" aria-label="Remove food" onClick={() => setMeals(d.meals.map((x, j) => (j === mi ? { ...x, items: x.items.filter((_, k) => k !== ii) } : x)))}>
                        ✕
                      </button>
                    </div>
                  );
                })}
                <div className="row" style={{ gap: 14 }}>
                  <button className="link small" onClick={() => setPicker(mi)}>
                    + Add food
                  </button>
                  {recipes.length ? (
                    <button
                      className="link small"
                      onClick={() => {
                        setRecipeServ(m.recipe_servings ?? 1);
                        setRecipeFor(mi);
                      }}
                    >
                      {m.recipe_id ? "Change recipe" : "+ Add a recipe"}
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

      {recipeFor !== null && d.meals[recipeFor] ? (
        <>
          <div className="scrim" onClick={() => setRecipeFor(null)} />
          <aside className="panel sheet" role="dialog" aria-label="Add a recipe">
            <span className="sheet-grab" aria-hidden />
            <div className="panel-head">
              <h2>Add a recipe to {d.meals[recipeFor].name}</h2>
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
            {d.meals[recipeFor].items.length ? <span className="muted small">This replaces the foods in the meal.</span> : null}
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
                        setMeals(d.meals.map((x, j) => (j === recipeFor ? { ...x, items, recipe_id: r.id, recipe_servings: recipeServ } : x)));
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
          title="Add food to the meal"
          foods={foods}
          country={country}
          kj={kj}
          onSaved={(f) => setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]))}
          onClose={() => setPicker(null)}
          onPick={(f, g) => {
            setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]));
            setMeals(d.meals.map((x, j) => (j === picker ? { ...x, items: [...x.items, { food_id: f.id, grams: g }] } : x)));
            setPicker(null);
          }}
        />
      ) : null}
    </div>
  );
}
