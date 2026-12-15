"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { logRecipe, setFavourite } from "@/app/actions/recipes";
import { cookedText, gramsNote, unitsText, type Food } from "@/lib/nutrition";
import { methodSteps, recipeTotals, scaleRecipe, servingsText, type Recipe } from "@/lib/recipes";

/** One recipe: pick the servings, see the shopping amounts and macros change, log it to a meal. */
export function RecipeView({
  recipe,
  foods,
  kj,
  meals,
  startMeal,
  startServings,
  favourite,
  today,
  readOnly,
  editHref,
  back = "/app/food",
  dayText = "today",
}: {
  recipe: Recipe;
  foods: Food[];
  kj: boolean;
  meals: string[];
  startMeal: string | null;
  startServings: number;
  favourite: boolean;
  today: string;
  readOnly: boolean;
  /** A client's own recipe (0093): an Edit button instead of the favourite star. */
  editHref?: string;
  /** Where "See your diary" goes (the diary for the day it was logged). */
  back?: string;
  /** "today", or the day it's being logged to when that's another day. */
  dayText?: string;
}) {
  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const [servings, setServings] = useState(startServings);
  const [fav, setFav] = useState(favourite);
  const [sheet, setSheet] = useState(false);
  const [meal, setMeal] = useState(startMeal ?? meals[0]);
  const [logged, setLogged] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const t = recipeTotals(recipe, servings, byId);
  const items = scaleRecipe(recipe, servings);
  const steps = methodSteps(recipe.method);
  const meta = [recipe.minutes ? `${recipe.minutes} min` : null, `makes ${servingsText(recipe.serves)}`].filter(Boolean).join(" · ");

  function toggleFav() {
    const next = !fav;
    setFav(next);
    start(async () => {
      const r = await setFavourite(recipe.id, next);
      if (r.error) {
        setFav(!next);
        setError(r.error);
      }
    });
  }
  function log() {
    setError(null);
    start(async () => {
      const r = await logRecipe({ recipeId: recipe.id, servings, meal, date: today });
      if (r.error) setError(r.error);
      else {
        setLogged(meal);
        setSheet(false);
      }
    });
  }

  return (
    <>
      <div className="row" style={{ gap: 6 }}>
        <span className="muted small">{meta}</span>
        {recipe.tags.map((x) => (
          <span key={x} className="chip pink">
            {x}
          </span>
        ))}
        {!readOnly && editHref ? (
          <Link href={editHref} className="mini" style={{ marginLeft: "auto" }}>
            ✎ Edit
          </Link>
        ) : !readOnly ? (
          <button className="fav" aria-pressed={fav} onClick={toggleFav} disabled={busy} style={{ marginLeft: "auto" }}>
            {fav ? "★ Favourite" : "☆ Save"}
          </button>
        ) : null}
      </div>

      <div className="card stack" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <b>Your portion</b>
          <div className="stepper">
            <button aria-label="Less" onClick={() => setServings((s) => Math.max(0.5, s - 0.5))} disabled={servings <= 0.5}>
              −
            </button>
            <b className="num">{servingsText(servings)}</b>
            <button aria-label="More" onClick={() => setServings((s) => Math.min(8, s + 0.5))} disabled={servings >= 8}>
              +
            </button>
          </div>
        </div>
        <div className="recipe-macros num">
          <div>
            <b>{Math.round(t.kcal)}</b>
            <span>kcal{kj ? ` · ${Math.round(t.kcal * 4.184)} kJ` : ""}</span>
          </div>
          <div>
            <b>{Math.round(t.protein_g)}g</b>
            <span>protein</span>
          </div>
          <div>
            <b>{Math.round(t.carbs_g)}g</b>
            <span>carbs</span>
          </div>
          <div>
            <b>{Math.round(t.fat_g)}g</b>
            <span>fat</span>
          </div>
        </div>
      </div>

      {logged ? (
        <p className="alert ok small" style={{ margin: 0 }}>
          Logged to {logged} {dayText}. <Link href={back}>See your diary ›</Link>
        </p>
      ) : null}
      {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
      {!readOnly ? (
        <button className="btn primary" onClick={() => setSheet(true)} disabled={busy || !items.length}>
          Log {servingsText(servings)}
        </button>
      ) : null}

      <div className="card stack" style={{ gap: 6 }}>
        <h2>Ingredients</h2>
        <span className="muted small">Weighed raw, for {servingsText(servings)}</span>
        <div>
          {items.map((it, i) => {
            const f = byId.get(it.food_id);
            return (
              <div key={i} className="recipe-ing">
                <span>{f ? f.name : "Food"}</span>
                <b className="num" style={{ whiteSpace: "nowrap" }}>{unitsText(f, it.grams) || `${it.grams} g`}</b>
                {gramsNote(f, it.grams) || cookedText(f, it.grams) ? <span className="cooked">{[gramsNote(f, it.grams), cookedText(f, it.grams)].filter(Boolean).join(" · ")}</span> : null}
              </div>
            );
          })}
        </div>
      </div>

      {steps.length ? (
        <div className="card stack" style={{ gap: 8 }}>
          <h2>Method</h2>
          <ol className="recipe-steps">
            {steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      ) : null}

      {sheet ? (
        <>
          <div className="scrim" onClick={() => setSheet(false)} />
          <aside className="panel sheet" role="dialog" aria-label={`Log ${recipe.title}`}>
            <span className="sheet-grab" aria-hidden />
            <div className="panel-head">
              <h2>Log {recipe.title}</h2>
              <button className="iconbtn" onClick={() => setSheet(false)} aria-label="Close">
                ✕
              </button>
            </div>
            <span className="muted small num">
              {servingsText(servings)} · {Math.round(t.kcal)} kcal · {Math.round(t.protein_g)} g protein
            </span>
            <span className="eyebrow">Which meal?</span>
            <div className="row" style={{ gap: 6 }}>
              {meals.map((m) => (
                <button key={m} className={`mini${meal === m ? " pink" : ""}`} aria-pressed={meal === m} onClick={() => setMeal(m)}>
                  {m}
                </button>
              ))}
            </div>
            <span className="muted small">Each ingredient goes in your diary, so you can change any amount after.</span>
            <button className="btn primary" onClick={log} disabled={busy}>
              {busy ? "Logging…" : `Log to ${meal}`}
            </button>
          </aside>
        </>
      ) : null}
    </>
  );
}
