"use client";

import { useMemo, useState, useTransition } from "react";
import { saveOwnDay } from "@/app/actions/own-plans";
import { FoodPicker } from "@/components/FoodPicker";
import { NumField } from "@/components/NumField";
import { dayChecks, type Totals } from "@/lib/own-plans";
import { cookedText, type Food } from "@/lib/nutrition";

export type BuilderMeal = { name: string; items: { food_id: string; grams: number }[] };
export type BaseDay = { id: string; label: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null };

const zero: Totals = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
const r = (n: number) => Math.round(n).toLocaleString("en-GB");

export function OwnDayBuilder({
  id,
  startName,
  startBase,
  bases,
  startMeals,
  foods,
  recent,
  country,
  kj,
  kg,
}: {
  id: string | null;
  startName: string;
  startBase: string;
  bases: BaseDay[];
  startMeals: BuilderMeal[];
  foods: Food[];
  recent: Food[];
  country: string | null;
  kj: boolean;
  kg: number | null;
}) {
  const [name, setName] = useState(startName);
  const [base, setBase] = useState(startBase);
  const [meals, setMeals] = useState<BuilderMeal[]>(startMeals);
  const [known, setKnown] = useState(() => new Map(foods.map((f) => [f.id, f])));
  const [picking, setPicking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const target = bases.find((b) => b.id === base) ?? null;

  const mealTotals = useMemo(
    () =>
      meals.map((m) =>
        m.items.reduce<Totals>((t, it) => {
          const f = known.get(it.food_id);
          if (!f) return t;
          const k = it.grams / 100;
          return { kcal: t.kcal + f.kcal * k, protein_g: t.protein_g + f.protein_g * k, carbs_g: t.carbs_g + f.carbs_g * k, fat_g: t.fat_g + f.fat_g * k };
        }, zero),
      ),
    [meals, known],
  );
  const day = mealTotals.reduce<Totals>((t, m) => ({ kcal: t.kcal + m.kcal, protein_g: t.protein_g + m.protein_g, carbs_g: t.carbs_g + m.carbs_g, fat_g: t.fat_g + m.fat_g }), zero);
  const checks = dayChecks(day, { kcal: target?.kcal ?? undefined, protein_g: target?.protein_g ?? undefined }, kg, meals.map((m, i) => ({ name: m.name, totals: mealTotals[i] })).filter((m) => m.totals.kcal > 0));

  const setMeal = (i: number, p: Partial<BuilderMeal>) => setMeals((ms) => ms.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const bar = (v: number, t: number | null | undefined) => (t ? Math.min(100, (v / t) * 100) : 0);

  function save() {
    setError(null);
    start(async () => {
      const res = await saveOwnDay({ id, name, based_on: base, meals: meals.filter((m) => m.name.trim()).map((m) => ({ name: m.name.trim(), items: m.items })) });
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="stack">
      <label className="field">
        Name
        <input className="ctl" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Work day" />
      </label>
      {bases.length > 1 ? (
        <label className="field">
          Targets from
          <select className="ctl" value={base} onChange={(e) => setBase(e.target.value)}>
            {bases.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label} · {b.kcal?.toLocaleString("en-GB") ?? "–"} kcal
              </option>
            ))}
          </select>
          <span className="hint">Use a training day target for days you train.</span>
        </label>
      ) : null}

      <div className="card stack" style={{ gap: 8, borderColor: "rgba(var(--pink-rgb), 0.5)", position: "sticky", top: 8, zIndex: 2, background: "rgba(12,10,12,0.92)" }}>
        <div className="row small" style={{ justifyContent: "space-between" }}>
          <b className="num">
            {r(day.kcal)} of {target?.kcal ? r(target.kcal) : "–"} kcal
          </b>
          <span className="muted num">{target?.kcal ? `${r(Math.abs(target.kcal - day.kcal))} ${day.kcal > target.kcal ? "over" : "left"}` : ""}</span>
        </div>
        <div className="mbar-track">
          <i style={{ width: `${bar(day.kcal, target?.kcal)}%` }} />
        </div>
        <div className="row small muted num" style={{ justifyContent: "space-between" }}>
          <span>
            Protein {r(day.protein_g)}
            {target?.protein_g ? ` / ${target.protein_g}` : ""}g
          </span>
          <span>
            Carbs {r(day.carbs_g)}
            {target?.carbs_g ? ` / ${target.carbs_g}` : ""}g
          </span>
          <span>
            Fat {r(day.fat_g)}
            {target?.fat_g ? ` / ${target.fat_g}` : ""}g
          </span>
        </div>
      </div>

      {meals.map((m, i) => (
        <div key={i} className="card stack" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: "center" }}>
            <input className="ctl" value={m.name} maxLength={40} onChange={(e) => setMeal(i, { name: e.target.value })} aria-label="Meal name" style={{ fontWeight: 700 }} />
            <span className="muted small num" style={{ whiteSpace: "nowrap" }}>
              {r(mealTotals[i].kcal)} kcal
            </span>
          </div>
          {m.items.map((it, j) => {
            const f = known.get(it.food_id);
            return (
              <div key={`${it.food_id}-${j}`} className="row" style={{ gap: 8, alignItems: "center" }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  {f ? (f.brand ? `${f.name} · ${f.brand}` : f.name) : "Food"}
                  {cookedText(f, it.grams) ? <span className="cooked">{cookedText(f, it.grams)}</span> : null}
                </span>
                <NumField
                  className="ctl num"
                  style={{ width: 84, textAlign: "center" }}
                  value={it.grams}
                  decimal
                  min={1}
                  max={5000}
                  fallback={100}
                  aria-label="Grams"
                  onValue={(g) => setMeal(i, { items: m.items.map((x, k) => (k === j ? { ...x, grams: g ?? 0 } : x)) })}
                />
                <span className="muted small">g</span>
                <button type="button" className="btn small" aria-label="Remove" onClick={() => setMeal(i, { items: m.items.filter((_, k) => k !== j) })}>
                  ✕
                </button>
              </div>
            );
          })}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn small" onClick={() => setPicking(i)}>
              + Add food
            </button>
            {meals.length > 1 ? (
              <button type="button" className="btn small" onClick={() => setMeals((ms) => ms.filter((_, k) => k !== i))}>
                Remove meal
              </button>
            ) : null}
          </div>
        </div>
      ))}
      {meals.length < 8 ? (
        <button type="button" className="btn" onClick={() => setMeals((ms) => [...ms, { name: `Meal ${ms.length + 1}`, items: [] }])}>
          + Add a meal
        </button>
      ) : null}

      {checks.length ? (
        <div className="stack" style={{ gap: 6 }}>
          {checks.map((c) => (
            <p key={c.text} className={c.level === "warn" ? "alert" : "alert ok"} style={{ margin: 0 }}>
              {c.text}
            </p>
          ))}
        </div>
      ) : null}
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="button" className="btn primary" onClick={save} disabled={saving || !name.trim() || !base}>
        {saving ? "Saving…" : "Save this day"}
      </button>

      {picking != null ? (
        <FoodPicker
          title={`Add to ${meals[picking]?.name || "this meal"}`}
          foods={[...known.values()]}
          recent={recent}
          country={country}
          kj={kj}
          onSaved={(f) => setKnown((k) => new Map(k).set(f.id, f))}
          onPick={(f, grams) => {
            setKnown((k) => new Map(k).set(f.id, f));
            setMeal(picking, { items: [...meals[picking].items, { food_id: f.id, grams }] });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </div>
  );
}
