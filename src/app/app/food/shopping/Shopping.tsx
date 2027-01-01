"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NumField } from "@/components/NumField";
import { WEEKDAYS, isoWeekday, type DayType, type Food } from "@/lib/nutrition";
import { AISLES, addUp, aisleOf, dayItems, gramsText, needText, toBuy } from "@/lib/shopping";
import { picksKey } from "@/lib/week-plan";
import { addStock, removeStock, setStock } from "@/app/actions/stock";

export type StockRow = { food_id: string; grams: number };
type Day = { date: string; dayTypeId: string | null };
type Saved = { off: string[]; ticks: string[]; extras: string[]; days: 3 | 7; useStock: boolean };
const EMPTY: Saved = { off: [], ticks: [], extras: [], days: 7, useStock: true };

/** Meal options picked on the Food page for a day (kept on the phone there too). */
function picksFor(userId: string, date: string, dayTypeId: string | null): Record<number, number> {
  try {
    const v = JSON.parse(localStorage.getItem(picksKey(userId, date, dayTypeId)) ?? "{}");
    return v && typeof v === "object" ? (v as Record<number, number>) : {};
  } catch {
    return {};
  }
}

export function Shopping({
  tab,
  userId,
  today,
  days,
  dayTypes,
  foods,
  stock: stockIn,
  stockOn,
  readOnly,
}: {
  tab: "list" | "stock";
  userId: string;
  today: string;
  days: Day[];
  dayTypes: DayType[];
  foods: Food[];
  stock: StockRow[];
  stockOn: boolean;
  readOnly: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const byType = useMemo(() => new Map(dayTypes.map((d) => [d.id ?? "", d])), [dayTypes]);

  // Ticks, days left out and extras live on this phone.
  const key = `impact-shop:${userId}`;
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const [picks, setPicks] = useState<Record<string, Record<number, number>>>({});
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Saved>;
      setSaved({
        off: Array.isArray(v.off) ? v.off.filter((d) => typeof d === "string" && d >= today) : [],
        ticks: Array.isArray(v.ticks) ? v.ticks.filter((t) => typeof t === "string") : [],
        extras: Array.isArray(v.extras) ? v.extras.filter((t) => typeof t === "string").slice(0, 40) : [],
        days: v.days === 3 ? 3 : 7,
        useStock: v.useStock !== false,
      });
    } catch {
      /* nothing saved */
    }
    setPicks(Object.fromEntries(days.map((d) => [d.date, picksFor(userId, d.date, d.dayTypeId)])));
  }, [key, today, days, userId]);
  function save(next: Saved) {
    setSaved(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private browsing: kept until the page closes */
    }
  }

  // What's remaining, kept here so changes show straight away.
  const [stock, setStockState] = useState(() => new Map(stockIn.map((s) => [s.food_id, s.grams])));
  useEffect(() => setStockState(new Map(stockIn.map((s) => [s.food_id, s.grams]))), [stockIn]);

  const itemsOn = (d: Day) => {
    const t = d.dayTypeId ? byType.get(d.dayTypeId) : null;
    return t ? dayItems(t, picks[d.date] ?? {}) : [];
  };
  const shown = days.slice(0, saved.days);
  const need = useMemo(() => addUp(shown.filter((d) => !saved.off.includes(d.date)).map(itemsOn)), [shown, saved.off, picks, byType]);
  const perDay = useMemo(() => {
    const all = addUp(days.map(itemsOn));
    return new Map([...all].map(([id, g]) => [id, g / Math.max(1, days.length)]));
  }, [days, picks, byType]);

  const useStock = stockOn && saved.useStock && stock.size > 0;
  const lines = useMemo(() => {
    const out: { id: string; food: Food; need: number; have: number; buy: { text: string; grams: number } | null }[] = [];
    need.forEach((g, id) => {
      const food = byId.get(id);
      if (!food) return;
      const have = useStock ? stock.get(id) ?? 0 : 0;
      const left = g - have;
      out.push({ id, food, need: g, have, buy: left > 0.5 ? toBuy(food, left) : null });
    });
    return out.sort((a, b) => Number(!a.buy) - Number(!b.buy) || a.food.name.localeCompare(b.food.name));
  }, [need, byId, stock, useStock]);

  function act(fn: () => Promise<{ error?: string }>, done?: string, undo?: () => void) {
    setError(null);
    setNote(null);
    start(async () => {
      const r = await fn();
      if (r.error) {
        setError(r.error);
        undo?.();
      } else {
        if (done) setNote(done);
        router.refresh();
      }
    });
  }

  function addTicked() {
    const items = lines.filter((l) => l.buy && saved.ticks.includes(l.id)).map((l) => ({ food_id: l.id, grams: l.buy!.grams }));
    if (!items.length) return setError("Tick what you bought first.");
    const before = new Map(stock);
    setStockState((cur) => {
      const next = new Map(cur);
      items.forEach((i) => next.set(i.food_id, (next.get(i.food_id) ?? 0) + i.grams));
      return next;
    });
    save({ ...saved, ticks: saved.ticks.filter((t) => t.startsWith("x:")) });
    act(() => addStock(items), `${items.length} ${items.length === 1 ? "food" : "foods"} added to Stock.`, () => setStockState(before));
  }

  async function copy() {
    const text: string[] = [];
    for (const a of AISLES) {
      const these = lines.filter((l) => l.buy && aisleOf(l.food) === a);
      if (!these.length) continue;
      text.push(a.toUpperCase(), ...these.map((l) => `- ${l.food.name}: ${l.buy!.text}`), "");
    }
    saved.extras.forEach((x) => text.push(`- ${x}`));
    try {
      await navigator.clipboard.writeText(text.join("\n").trim());
      setNote("Copied. Paste it into Notes or a message.");
    } catch {
      setError("Your phone wouldn't let us copy. Try again, or take a screenshot.");
    }
  }

  if (tab === "stock") return <StockTab {...{ stock, setStockState, byId, perDay, stockOn, readOnly, busy, error, note, act }} />;

  if (!days.length)
    return (
      <div className="card">
        <p className="muted small" style={{ margin: 0 }}>
          A shopping list needs a plan with meals set out day by day. Yours works on targets, so there&apos;s nothing to add up.
        </p>
        {stockOn ? (
          <Link href="/app/food/shopping?tab=stock" className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
            You can still keep track of your food in Stock ›
          </Link>
        ) : null}
      </div>
    );

  const toggleTick = (id: string) => save({ ...saved, ticks: saved.ticks.includes(id) ? saved.ticks.filter((t) => t !== id) : [...saved.ticks, id] });
  const ticked = lines.filter((l) => l.buy && saved.ticks.includes(l.id)).length;

  return (
    <>
      <div className="card" style={{ gap: 10 }}>
        <div className="seg2" role="group" aria-label="How many days">
          <button type="button" aria-pressed={saved.days === 7} onClick={() => save({ ...saved, days: 7 })}>
            Next 7 days
          </button>
          <button type="button" aria-pressed={saved.days === 3} onClick={() => save({ ...saved, days: 3 })}>
            Next 3 days
          </button>
        </div>
        <div className="shop-days">
          {shown.map((d) => {
            const off = saved.off.includes(d.date);
            const t = d.dayTypeId ? byType.get(d.dayTypeId) : null;
            return (
              <button
                key={d.date}
                type="button"
                className={off ? "off" : ""}
                aria-pressed={!off}
                aria-label={`${WEEKDAYS[isoWeekday(d.date) - 1]}${off ? ", left out" : ""}`}
                onClick={() => save({ ...saved, off: off ? saved.off.filter((x) => x !== d.date) : [...saved.off, d.date] })}
              >
                {d.date === today ? "Today" : WEEKDAYS[isoWeekday(d.date) - 1]}
                <small>{t?.name ?? ""}</small>
              </button>
            );
          })}
        </div>
        <span className="muted small">Tap a day to leave it out, say if you&apos;re eating out.</span>
        {stockOn && stock.size ? (
          <label className="row small" style={{ justifyContent: "space-between", cursor: "pointer" }}>
            <span>Take off what&apos;s remaining</span>
            <input type="checkbox" checked={saved.useStock} onChange={(e) => save({ ...saved, useStock: e.target.checked })} style={{ width: 20, height: 20, accentColor: "var(--pink)" }} />
          </label>
        ) : null}
      </div>

      {AISLES.map((a) => {
        const these = lines.filter((l) => aisleOf(l.food) === a);
        if (!these.length) return null;
        return (
          <section key={a} className="card shop-aisle">
            <span className="eyebrow">{a}</span>
            {these.map((l) =>
              l.buy ? (
                <button key={l.id} type="button" className={`shop-line${saved.ticks.includes(l.id) ? " done" : ""}`} aria-pressed={saved.ticks.includes(l.id)} onClick={() => toggleTick(l.id)}>
                  <span className="shop-box" aria-hidden="true">
                    {saved.ticks.includes(l.id) ? "✓" : ""}
                  </span>
                  <span className="shop-name">
                    {l.food.name}
                    <small>
                      Need {needText(l.food, l.need)}
                      {l.have ? <span className="shop-have"> · {needText(l.food, l.have, false)} remaining</span> : null}
                    </small>
                  </span>
                  <b className="shop-buy">{l.buy.text}</b>
                </button>
              ) : (
                <div key={l.id} className="shop-line done">
                  <span className="shop-box" aria-hidden="true">
                    ✓
                  </span>
                  <span className="shop-name">
                    {l.food.name}
                    <small className="shop-have">Got enough remaining</small>
                  </span>
                  <span className="shop-buy muted small">{needText(l.food, l.need)}</span>
                </div>
              ),
            )}
          </section>
        );
      })}

      <section className="card shop-aisle">
        <span className="eyebrow">Extras</span>
        {saved.extras.map((x, i) => {
          const id = `x:${x}`;
          return (
            <div key={`${x}-${i}`} className={`shop-line${saved.ticks.includes(id) ? " done" : ""}`}>
              <button type="button" className="shop-box" aria-pressed={saved.ticks.includes(id)} aria-label={`Tick ${x}`} onClick={() => toggleTick(id)}>
                {saved.ticks.includes(id) ? "✓" : ""}
              </button>
              <span className="shop-name">{x}</span>
              <button type="button" className="link small" onClick={() => save({ ...saved, extras: saved.extras.filter((_, j) => j !== i), ticks: saved.ticks.filter((t) => t !== id) })}>
                Remove
              </button>
            </div>
          );
        })}
        <ExtraBox onAdd={(x) => save({ ...saved, extras: [...saved.extras, x].slice(0, 40) })} />
      </section>

      {error ? <p className="alert error">{error}</p> : null}
      {note ? <p className="alert ok">{note}</p> : null}
      <div className="grid2">
        <button type="button" className="btn" onClick={copy}>
          Copy list
        </button>
        {stockOn ? (
          <button type="button" className="btn primary" disabled={busy || readOnly || !ticked} onClick={addTicked}>
            {busy ? "Adding…" : ticked ? `Add ${ticked} ticked to Stock` : "Add ticked to Stock"}
          </button>
        ) : null}
      </div>
      <span className="muted small">Raw weights, rounded up to whole packs. {saved.ticks.length ? "" : "Tap items as they go in the trolley."}</span>
      {saved.ticks.length ? (
        <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => save({ ...saved, ticks: [] })}>
          Clear ticks
        </button>
      ) : null}
    </>
  );
}

function ExtraBox({ onAdd }: { onAdd: (x: string) => void }) {
  const [v, setV] = useState("");
  const add = () => {
    const x = v.trim().replace(/\s+/g, " ").slice(0, 60);
    if (x) onAdd(x);
    setV("");
  };
  return (
    <div className="row" style={{ gap: 8 }}>
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className="ctl" placeholder="Add anything else" aria-label="Add anything else" style={{ flex: 1 }} />
      <button type="button" className="mini" onClick={add}>
        Add
      </button>
    </div>
  );
}

function StockTab({
  stock,
  setStockState,
  byId,
  perDay,
  stockOn,
  readOnly,
  busy,
  error,
  note,
  act,
}: {
  stock: Map<string, number>;
  setStockState: (fn: (cur: Map<string, number>) => Map<string, number>) => void;
  byId: Map<string, Food>;
  perDay: Map<string, number>;
  stockOn: boolean;
  readOnly: boolean;
  busy: boolean;
  error: string | null;
  note: string | null;
  act: (fn: () => Promise<{ error?: string }>, done?: string, undo?: () => void) => void;
}) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  if (!stockOn) return <p className="muted small">Stock isn&apos;t ready yet.</p>;

  const daysLeft = (id: string) => {
    const d = perDay.get(id);
    return d ? (stock.get(id) ?? 0) / d : Infinity;
  };
  const rows = [...stock.keys()].filter((id) => byId.has(id)).sort((a, b) => daysLeft(a) - daysLeft(b) || byId.get(a)!.name.localeCompare(byId.get(b)!.name));
  const low = rows.filter((id) => daysLeft(id) < 2).length;

  function put(id: string, grams: number) {
    const g = Math.max(0, Math.min(100000, Math.round(grams)));
    const before = stock.get(id);
    setStockState((cur) => new Map(cur).set(id, g));
    act(() => setStock({ food_id: id, grams: g }), undefined, () => setStockState((cur) => (before == null ? (cur.delete(id), new Map(cur)) : new Map(cur).set(id, before))));
  }
  function drop(id: string) {
    const before = stock.get(id) ?? 0;
    setStockState((cur) => {
      const next = new Map(cur);
      next.delete(id);
      return next;
    });
    act(() => removeStock(id), undefined, () => setStockState((cur) => new Map(cur).set(id, before)));
  }
  const step = (f: Food) => (f.pack_g && f.pack_g <= 200 ? Number(f.pack_g) : 50);

  const planIds = [...perDay.keys()].filter((id) => !stock.has(id) && byId.has(id));
  const term = q.trim().toLowerCase();
  const found = term.length >= 2 ? [...byId.values()].filter((f) => !stock.has(f.id) && f.name.toLowerCase().includes(term)).slice(0, 8) : [];

  return (
    <>
      {rows.length ? (
        <>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <span className="eyebrow">Remaining</span>
            {low ? <span className="chip warn">{low} running low</span> : null}
          </div>
          <section className="card shop-aisle">
            {rows.map((id) => {
              const f = byId.get(id)!;
              const g = stock.get(id) ?? 0;
              const d = daysLeft(id);
              const isLow = d < 2;
              return (
                <div key={id} className={`stock-row${isLow ? " low" : ""}`}>
                  <span className="shop-name">
                    {f.name}
                    <small>
                      {g <= 0 ? "Run out" : d === Infinity ? "Not on your plan" : d < 1 ? "Less than a day" : `About ${Math.floor(d)} ${Math.floor(d) === 1 ? "day" : "days"}`}
                      {g > 0 && isLow ? <span className="stock-low"> · running low</span> : null}
                    </small>
                  </span>
                  <span className="stock-qty">
                    <button type="button" className="mini" disabled={readOnly || busy || g <= 0} aria-label={`Less ${f.name}`} onClick={() => put(id, g - step(f))}>
                      −
                    </button>
                    <NumField value={Math.round(g)} onValue={(n) => n != null && setStockState((cur) => new Map(cur).set(id, n))} onBlur={() => put(id, stock.get(id) ?? 0)} min={0} max={100000} fallback={0} disabled={readOnly} className="ctl" aria-label={`${f.name}, grams remaining`} inputMode="numeric" />
                    <span className="muted small">g</span>
                    <button type="button" className="mini" disabled={readOnly || busy} aria-label={`More ${f.name}`} onClick={() => put(id, g + step(f))}>
                      +
                    </button>
                  </span>
                  {d !== Infinity ? (
                    <span className="stock-bar" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, (d / 7) * 100)}%` }} />
                    </span>
                  ) : null}
                  {g <= 0 && !readOnly ? (
                    <button type="button" className="link small" style={{ gridColumn: "1 / -1", justifySelf: "start" }} onClick={() => drop(id)}>
                      Stop keeping track of this
                    </button>
                  ) : null}
                </div>
              );
            })}
          </section>
          <span className="muted small">Each time you log a food here, it comes off. Bars show roughly how long it lasts on your plan.</span>
        </>
      ) : (
        <div className="card">
          <b>Keep track of what you&apos;ve got</b>
          <span className="muted small">Add the food you have at home. Each time you log it, it comes off, so you can see what&apos;s running low. After a shop, tick items on the Shopping list and add them here in one go.</span>
        </div>
      )}

      {error ? <p className="alert error">{error}</p> : null}
      {note ? <p className="alert ok">{note}</p> : null}

      {readOnly ? null : adding || !rows.length ? (
        <section className="card" style={{ gap: 10 }}>
          <span className="eyebrow">Add food</span>
          {planIds.length ? (
            <>
              <span className="muted small">From your plan</span>
              <div className="chips">
                {planIds.slice(0, 24).map((id) => {
                  const f = byId.get(id)!;
                  return (
                    <button key={id} type="button" className="chip" disabled={busy} onClick={() => put(id, Number(f.pack_g) || 100)}>
                      + {f.name}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
          <input className="ctl" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search foods" aria-label="Search foods" />
          {found.map((f) => (
            <button key={f.id} type="button" className="shop-line" disabled={busy} onClick={() => (put(f.id, Number(f.pack_g) || 100), setQ(""))}>
              <span className="shop-box" aria-hidden="true">
                +
              </span>
              <span className="shop-name">
                {f.name}
                {f.brand ? <small>{f.brand}</small> : null}
              </span>
              <span className="muted small">{f.pack_g ? gramsText(Number(f.pack_g)) : "100 g"}</span>
            </button>
          ))}
          <span className="muted small">Added foods start at one pack (or 100 g). Change the amount after.</span>
          {rows.length ? (
            <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setAdding(false)}>
              Done
            </button>
          ) : null}
        </section>
      ) : (
        <button type="button" className="btn" onClick={() => setAdding(true)}>
          + Add food
        </button>
      )}
    </>
  );
}
