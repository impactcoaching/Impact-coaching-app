"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { saveDay } from "@/app/actions/nutrition";
import { PdfDownload } from "@/components/PdfDownload";
import { noMealsText, packPicks, picksKey, weekView, type WeekMenu, type WeekPicks } from "@/lib/week-plan";
import type { WeekPlan } from "@/lib/week-plan-server";

export function WeekAhead({ userId, today, range, plan, kj, readOnly }: { userId: string; today: string; range: string; plan: WeekPlan; kj: boolean; readOnly: boolean }) {
  // The kind of day they've tapped for a date. Saved to their diary, so Food, the shopping list and the download all follow.
  const [tapped, setTapped] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const days = useMemo(() => plan.days.map((d) => ({ ...d, typeId: tapped[d.date] ?? d.typeId })), [plan.days, tapped]);
  // The buttons stay live while it saves, so they can tap straight through the week. Saves go one after another, in order.
  async function choose(date: string, typeId: string) {
    setError(null);
    setTapped((cur) => ({ ...cur, [date]: typeId }));
    const r = await saveDay({ date, day_type_id: typeId }).catch(() => ({ error: "Couldn't save that. Check your signal and try again." }));
    if (r?.error) {
      // Put that day back to what's saved, unless they've tapped something else since.
      setTapped((cur) => (cur[date] === typeId ? Object.fromEntries(Object.entries(cur).filter(([d]) => d !== date)) : cur));
      setError(r.error);
    }
  }

  // Meal options picked for each day live on this phone, shared with the Food page and the shopping list.
  const [picks, setPicks] = useState<WeekPicks>({});
  useEffect(() => {
    const out: WeekPicks = {};
    for (const d of days) {
      try {
        const v = JSON.parse(localStorage.getItem(picksKey(userId, d.date, d.typeId)) ?? "{}");
        if (v && typeof v === "object") out[d.date] = v as Record<number, number>;
      } catch {
        /* nothing saved */
      }
    }
    setPicks(out);
  }, [days, userId]);
  function pick(date: string, typeId: string | null, meal: number, option: number) {
    const next = { ...picks[date], [meal]: option };
    setPicks({ ...picks, [date]: next });
    try {
      localStorage.setItem(picksKey(userId, date, typeId), JSON.stringify(next));
    } catch {
      /* private browsing: kept until the page closes */
    }
  }

  const week = useMemo(() => weekView(days, plan.types, plan.foods, picks, kj), [days, plan, picks, kj]);
  const menus = [...week.days.flatMap((d) => (d.menu ? [d.menu] : [])), ...week.toPick.map((x) => x.menu)];
  const hasOptions = menus.some((d) => d.meals.some((m) => m.options.length));
  const raw = menus.some((d) => d.meals.some((m) => m.items.some((it) => it.cooked)));
  const packed = packPicks(picks);
  const href = `/api/pdf?client=${userId}&kind=week&from=${today}${packed ? `&picks=${packed}` : ""}`;
  const portions = plan.style === "portions";

  return (
    <>
      <div className="title-row">
        <h1>
          Your week<span>ahead</span>
        </h1>
        <PdfDownload href={href} label="Download my week" title="Save my week" />
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        {range}.{week.toPick.length ? " Tap what kind of day each one is and the food fills in. Change it any time." : ""}
        {hasOptions ? " Where a meal has options, tap the one you fancy." : ""}
        {raw ? " Weights are raw, before cooking." : ""}
      </p>
      {plan.notes ? <p className="alert">{plan.notes}</p> : null}
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}

      <nav className="wk-strip" aria-label="Jump to a day">
        {week.days.map((d) => (
          <a key={d.date} href={`#day-${d.date}`} aria-label={`${d.weekday} ${d.day}`}>
            {d.weekday.slice(0, 3)}
            <b>{d.day.split(" ")[0]}</b>
          </a>
        ))}
      </nav>

      {week.days.map((d, di) => {
        const { typeId, choices } = days[di];
        return (
          <section key={d.date} id={`day-${d.date}`} className="card wk-day">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <h2>{d.date === today ? "Today" : d.weekday}</h2>
              <span className="muted small">{d.date === today ? `${d.weekday} ${d.day}` : d.day}</span>
            </div>
            {choices.length > 1 ? (
              <div className="otabs wk-kind" role="group" aria-label={`What kind of day is ${d.weekday}?`}>
                {choices.map((c) => (
                  <button key={c.id} type="button" className="mini" aria-pressed={typeId === c.id} disabled={readOnly} onClick={() => typeId !== c.id && choose(d.date, c.id)}>
                    {c.name}
                  </button>
                ))}
              </div>
            ) : d.menu ? (
              <span className="eyebrow">{d.menu.type}</span>
            ) : null}
            {d.peak ? (
              <Link href="/app/peak" className="alert ok small" style={{ textDecoration: "none", color: "var(--fg)" }}>
                <b>Peak week: {d.peak.toLowerCase()}.</b> Follow your peak week plan for carbs, water and sodium →
              </Link>
            ) : null}
            {d.menu ? <Menu menu={d.menu} day={d.weekday} portions={portions} readOnly={readOnly} onPick={(meal, option) => pick(d.date, typeId, meal, option)} /> : null}
          </section>
        );
      })}

      {week.toPick.length ? (
        <>
          <h2 style={{ marginTop: 6 }}>Your menus</h2>
          <p className="muted small" style={{ margin: 0 }}>
            For the days you haven&apos;t picked yet.
          </p>
          {week.toPick.map(({ menu: m, when }, i) => (
            <section key={i} className="card">
              <span className="eyebrow">{m.type}</span>
              {when ? <span className="muted small">For {when}</span> : null}
              <Menu menu={m} day={m.type} portions={portions} readOnly />
            </section>
          ))}
        </>
      ) : null}
    </>
  );
}

function Menu({ menu, day, portions, readOnly, onPick }: { menu: WeekMenu; day: string; portions: boolean; readOnly: boolean; onPick?: (meal: number, option: number) => void }) {
  const figures = [...menu.targets, ...menu.portions];
  return (
    <>
      {figures.length ? (
        <p className="wk-targets">
          {figures.map((t) => (
            <span key={t.label}>
              {t.label} <b>{t.value}</b>
            </span>
          ))}
        </p>
      ) : null}
      {menu.notes ? <p className="muted small" style={{ margin: 0 }}>{menu.notes}</p> : null}
      {menu.meals.map((m, mi) => (
        <div key={mi} className="wk-meal">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h3>{m.name}</h3>
            {m.kcal ? <span className="muted small">{m.kcal.toLocaleString("en-GB")} kcal</span> : null}
          </div>
          {m.options.length ? (
            <div className="otabs" role="group" aria-label={`${m.name} options, ${day}`}>
              {m.options.map((o, k) => (
                <button key={k} type="button" className="mini" aria-pressed={m.pick === k} disabled={readOnly} onClick={() => onPick?.(mi, k)}>
                  {o}
                </button>
              ))}
            </div>
          ) : null}
          <ul>
            {m.items.map((it, k) => (
              <li key={k}>
                <span>
                  {it.food}
                  {it.cooked ? <small>{it.cooked}</small> : null}
                </span>
                <span>{it.amount}</span>
              </li>
            ))}
          </ul>
          {m.notes ? <p className="muted small" style={{ margin: 0 }}>{m.notes}</p> : null}
        </div>
      ))}
      {!menu.meals.length ? (
        <p className="muted small" style={{ margin: 0 }}>
          {noMealsText(portions)}
        </p>
      ) : null}
    </>
  );
}
