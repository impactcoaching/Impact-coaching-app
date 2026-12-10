"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { readMealPlan, saveImportedMealPlan } from "@/app/actions/plan-import";
import { FoodPicker } from "@/components/FoodPicker";
import { NumField } from "@/components/NumField";
import { canUseOptions, per100, type ImportedFood, type ImportedMealPlan } from "@/lib/meal-import";
import type { Food } from "@/lib/nutrition";
import { ImportStart } from "../../ImportStart";

/** lib: a food from the library. own: a new food made from the plan's own numbers. */
type Fix = { kind: "lib"; id: string; name: string } | { kind: "own" };

const TIPS: { app: string; tip: string }[] = [
  { app: "Kahunas", tip: "No export for meal plans. Open the plan and save it as a PDF (Print, Save as PDF) or take screenshots." },
  { app: "HubFit", tip: "No export for meal plans. Print it to PDF, or screenshot it." },
  { app: "Trainerize", tip: "Open the meal plan, Print, Save as PDF." },
  { app: "Everfit", tip: "Print or screenshot the meal plan." },
  { app: "A PDF you made", tip: "Use it as it is. Plans that show grams and macros per food come over best." },
  { app: "Google Sheets or Excel", tip: "File, Download, PDF or CSV. A CSV can go straight in." },
];

const rowKey = (d: number, m: number, i: number) => `${d}-${m}-${i}`;
const same = (a: ImportedFood, b: ImportedFood) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && (a.brand ?? "").toLowerCase() === (b.brand ?? "").toLowerCase();
const nf = new Intl.NumberFormat("en-GB");

export function ImportMealPlan({ userId, left: leftAtStart, cap, foods: foodsAtStart, country }: { userId: string; left: number; cap: number; foods: Food[]; country: string | null }) {
  const router = useRouter();
  const [left, setLeft] = useState(leftAtStart);
  const [foods, setFoods] = useState(foodsAtStart);
  const [plan, setPlan] = useState<ImportedMealPlan | null>(null);
  const [fixes, setFixes] = useState<Record<string, Fix>>({});
  const [layout, setLayout] = useState<"options" | "days">("options");
  const [picking, setPicking] = useState<{ d: number; m: number; i: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const options = plan ? canUseOptions(plan.days) : false;

  function edit(d: number, m: number, i: number, change: Partial<ImportedFood>) {
    if (!plan) return;
    setPlan({
      ...plan,
      days: plan.days.map((day, a) =>
        a !== d ? day : { ...day, meals: day.meals.map((meal, b) => (b !== m ? meal : { ...meal, items: meal.items.map((it, c) => (c !== i ? it : { ...it, ...change })) })) },
      ),
    });
  }

  /** Fixing one food fixes every unchecked line of the same food, on any day. */
  function fix(d: number, m: number, i: number, f: Fix) {
    if (!plan) return;
    const item = plan.days[d].meals[m].items[i];
    setFixes((now) => {
      const next = { ...now, [rowKey(d, m, i)]: f };
      plan.days.forEach((day, a) =>
        day.meals.forEach((meal, b) =>
          meal.items.forEach((it, c) => {
            const k = rowKey(a, b, c);
            if (!next[k] && same(it, item) && (f.kind === "lib" || it.totals)) next[k] = f;
          }),
        ),
      );
      return next;
    });
  }

  const toCheck = useMemo(() => (plan ? plan.days.reduce((n, d, a) => n + d.meals.reduce((x, m, b) => x + m.items.filter((_, c) => !fixes[rowKey(a, b, c)]).length, 0), 0) : 0), [plan, fixes]);

  function lineKcal(it: ImportedFood, f: Fix | undefined) {
    if (f?.kind === "own" && it.totals) return it.totals.kcal;
    if (f?.kind === "lib") {
      const food = byId.get(f.id);
      return food ? (food.kcal * it.grams) / 100 : 0;
    }
    return 0;
  }
  const dayKcal = (d: number) => (plan ? plan.days[d].meals.reduce((t, m, b) => t + m.items.reduce((x, it, c) => x + lineKcal(it, fixes[rowKey(d, b, c)]), 0), 0) : 0);

  function save() {
    if (!plan) return;
    setError(null);
    startSave(async () => {
      const res = await saveImportedMealPlan({
        name: plan.name,
        notes: plan.notes,
        layout: options ? layout : "days",
        days: plan.days.map((day, a) => ({
          name: day.name,
          weekdays: day.weekdays,
          notes: day.notes,
          meals: day.meals.map((meal, b) => ({
            name: meal.name,
            dish: meal.dish,
            notes: meal.notes,
            items: meal.items.map((it, c) => {
              const f = fixes[rowKey(a, b, c)];
              return {
                grams: it.grams,
                food_id: f?.kind === "lib" ? f.id : null,
                own: f?.kind === "own" && it.totals ? { name: it.name, brand: it.brand, totals: it.totals } : null,
              };
            }),
          })),
        })),
      });
      if (res.error || !res.href) return setError(res.error ?? "Couldn't save. Try again.");
      router.push(res.href);
    });
  }

  if (!plan)
    return (
      <ImportStart
        userId={userId}
        left={left}
        cap={cap}
        what="meal plan"
        tips={TIPS}
        placeholder="Meal 1: 40 g oats, 30 g whey, 100 g blueberries..."
        read={async (input) => {
          const res = await readMealPlan(input);
          if (res.error || !res.plan) return res.error ?? "Couldn't read that. Try again.";
          const start: Record<string, Fix> = {};
          res.plan.days.forEach((d, a) =>
            d.meals.forEach((m, b) =>
              m.items.forEach((it, c) => {
                if (it.status === "matched" && it.match) start[rowKey(a, b, c)] = { kind: "lib", id: it.match.id, name: it.match.name };
                else if (it.status === "new") start[rowKey(a, b, c)] = { kind: "own" };
              }),
            ),
          );
          setFixes(start);
          setLayout(canUseOptions(res.plan.days) ? "options" : "days");
          setPlan(res.plan);
          if (res.left != null) setLeft(res.left);
          return null;
        }}
      />
    );

  const pickItem = picking ? plan.days[picking.d].meals[picking.m].items[picking.i] : null;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ flex: 1, minWidth: 220, display: "grid", gap: 4 }}>
          <span className="small muted">Plan name</span>
          <input value={plan.name} maxLength={80} onChange={(e) => setPlan({ ...plan, name: e.target.value })} />
        </label>
        <b className={toCheck ? "imp-warn" : "imp-ok"}>{toCheck ? `${toCheck} to check` : "All foods matched"}</b>
      </div>

      {options ? (
        <fieldset className="card" style={{ display: "grid", gap: 8, border: 0 }}>
          <legend className="small muted" style={{ padding: 0 }}>
            {plan.days.length} days with the same meals. Save them as:
          </legend>
          <label className="row" style={{ gap: 8, alignItems: "center" }}>
            <input type="radio" name="layout" checked={layout === "options"} onChange={() => setLayout("options")} />
            <span>
              <b>One plan, {plan.days.length} options per meal.</b> <span className="muted small">The client picks each day.</span>
            </span>
          </label>
          <label className="row" style={{ gap: 8, alignItems: "center" }}>
            <input type="radio" name="layout" checked={layout === "days"} onChange={() => setLayout("days")} />
            <span>
              <b>{plan.days.length} separate days.</b> <span className="muted small">Set which weekdays each one is for after saving.</span>
            </span>
          </label>
        </fieldset>
      ) : null}

      {plan.days.map((day, d) => (
        <details key={d} className="card" open={d === 0 || day.meals.some((m, b) => m.items.some((_, c) => !fixes[rowKey(d, b, c)]))}>
          <summary>
            <b>{day.name}</b> <span className="muted small">· {nf.format(Math.round(dayKcal(d)))} kcal</span>
          </summary>
          {day.meals.map((meal, m) => (
            <div key={m} style={{ marginTop: 10 }}>
              <div className="small">
                <b>{meal.name}</b>
                {meal.dish ? <span className="muted"> · {meal.dish}</span> : null}
              </div>
              {meal.items.map((it, i) => {
                const k = rowKey(d, m, i);
                const f = fixes[k];
                const own = it.totals ? per100(it.totals, it.grams) : null;
                return (
                  <div key={k} className="imp-row">
                    <div className="imp-read">
                      <b>{it.read}</b>
                      <span className="row muted small" style={{ gap: 6, alignItems: "center" }}>
                        <NumField value={it.grams} onValue={(g) => g != null && g > 0 && edit(d, m, i, { grams: g })} fallback={it.grams} min={0.1} max={5000} decimal aria-label="Grams" style={{ width: 80 }} />
                        g{it.converted ? ", worked out from the amount. Check it." : ""}
                      </span>
                    </div>
                    <div className="imp-match">
                      {f?.kind === "lib" ? (
                        <>
                          <span className="imp-ok">{f.name}</span>
                          <button type="button" className="linkbtn" onClick={() => setPicking({ d, m, i })}>
                            Change
                          </button>
                          {it.totals ? (
                            <button type="button" className="linkbtn" onClick={() => setFixes({ ...fixes, [k]: { kind: "own" } })}>
                              Use the plan&apos;s numbers
                            </button>
                          ) : null}
                        </>
                      ) : f?.kind === "own" && own ? (
                        <>
                          <span className="imp-ok">
                            New food: {it.brand ? `${it.name} · ${it.brand}` : it.name}, {Math.round(own.kcal)} kcal per 100 g
                          </span>
                          <button type="button" className="linkbtn" onClick={() => setPicking({ d, m, i })}>
                            Pick from library
                          </button>
                        </>
                      ) : it.status === "guess" && it.match ? (
                        <>
                          <span className="imp-warn">Did you mean {it.match.name}?</span>
                          <button type="button" className="btn small" onClick={() => fix(d, m, i, { kind: "lib", id: it.match!.id, name: it.match!.name })}>
                            Yes
                          </button>
                          <button type="button" className="linkbtn" onClick={() => setPicking({ d, m, i })}>
                            Pick another
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="imp-miss">Not found</span>
                          <button type="button" className="btn small" onClick={() => setPicking({ d, m, i })}>
                            Pick a food
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {meal.notes ? <p className="muted small" style={{ margin: "6px 0 0", whiteSpace: "pre-line" }}>{meal.notes}</p> : null}
            </div>
          ))}
        </details>
      ))}

      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className="btn primary" disabled={saving || toCheck > 0 || !plan.name.trim()} onClick={save}>
          {saving ? "Saving..." : "Save as template"}
        </button>
        <button type="button" className="linkbtn" onClick={() => setPlan(null)}>
          Start again
        </button>
        <span className="muted small">You can change foods, amounts and targets after saving.</span>
      </div>

      {picking && pickItem ? (
        <FoodPicker
          title={`Pick a food for "${pickItem.read}"`}
          foods={foods}
          country={country}
          kj={false}
          confirmLabel="Use this"
          startGrams={() => pickItem.grams}
          onSaved={(food) => setFoods((all) => (all.some((x) => x.id === food.id) ? all : [...all, food]))}
          onPick={(food, grams) => {
            setFoods((all) => (all.some((x) => x.id === food.id) ? all : [...all, food]));
            edit(picking.d, picking.m, picking.i, { grams });
            fix(picking.d, picking.m, picking.i, { kind: "lib", id: food.id, name: food.brand ? `${food.name} · ${food.brand}` : food.name });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </div>
  );
}
