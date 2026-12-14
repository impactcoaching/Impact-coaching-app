"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { logWeight, saveHomePrefs } from "@/app/actions/home";
import { KG_PER_LB, average, stLb, weightDiffText, weightText, type WeightUnit } from "@/lib/home";
import { Sheet } from "./Sheet";
import { useBrand } from "@/components/BrandProvider";

type Log = { log_date: string; weight_kg: number };

/** Days as yyyy-mm-dd, counting back from today. */
function back(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function Spark({ days, logs }: { days: string[]; logs: Map<string, number> }) {
  const { ACCENT, ACCENT_HI } = useBrand();
  const pts = days.map((d, i) => ({ i, v: logs.get(d) })).filter((p): p is { i: number; v: number } => p.v != null);
  if (pts.length < 2) return null;
  const avg = days.map((d, i) => {
    const win = days.slice(Math.max(0, i - 6), i + 1).map((x) => logs.get(x)).filter((v): v is number => v != null);
    return { i, v: average(win) };
  }).filter((p): p is { i: number; v: number } => p.v != null);
  const all = [...pts.map((p) => p.v), ...avg.map((p) => p.v)];
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const W = 300, H = 54, pad = 5;
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (days.length - 1);
  const y = (v: number) => pad + (H - 2 * pad) * (1 - (v - lo) / span);
  const line = (ps: { i: number; v: number }[]) => ps.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const last = avg[avg.length - 1];
  return (
    <svg className="home-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Your weight over the last two weeks, with the 7 day average">
      <polyline points={line(pts)} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <polyline points={line(avg)} fill="none" stroke={ACCENT_HI} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {last ? <circle cx={x(last.i)} cy={y(last.v)} r="4" fill={ACCENT} /> : null}
    </svg>
  );
}

/** Morning weigh-in on Home. Leads with the 7 day average so one heavy day doesn't spoil anyone's morning. */
export function WeighInCard({ date, logs: initial, unit: initialUnit, readOnly }: { date: string; logs: Log[]; unit: WeightUnit; readOnly: boolean }) {
  const [logs, setLogs] = useState(() => new Map(initial.map((l) => [l.log_date, Number(l.weight_kg)])));
  const [unit, setUnit] = useState<WeightUnit>(initialUnit);
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState("");
  const [st, setSt] = useState("");
  const [lb, setLb] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const days = Array.from({ length: 14 }, (_, i) => back(date, 13 - i));
  const today = logs.get(date);
  const avgOf = (ds: string[]) => average(ds.map((d) => logs.get(d)).filter((v): v is number => v != null));
  const a7 = avgOf(days.slice(7));
  const prev = avgOf(days.slice(0, 7));
  const diff = a7 != null && prev != null ? a7 - prev : null;
  const latest = [...days].reverse().map((d) => logs.get(d)).find((v) => v != null);

  const openSheet = () => {
    const seed = today ?? latest;
    if (seed != null) {
      setKg(seed.toFixed(1));
      const s = stLb(seed);
      setSt(String(s.st));
      setLb(String(s.lb));
    }
    setErr("");
    setOpen(true);
  };

  const save = () => {
    const value = unit === "st" ? ((Number(st) || 0) * 14 + (Number(lb.replace(",", ".")) || 0)) * KG_PER_LB : Number(kg.replace(",", "."));
    if (!(value >= 25 && value <= 350)) return setErr("That doesn't look right. Check the number.");
    start(async () => {
      const r = await logWeight({ date, weight_kg: value });
      if (r.error) return setErr(r.error);
      setLogs((m) => new Map(m).set(date, Math.round(value * 10) / 10));
      setOpen(false);
    });
  };

  const switchUnit = (u: WeightUnit) => {
    setUnit(u);
    if (!readOnly) start(async () => void (await saveHomePrefs({ weight_unit: u })));
  };

  const trend =
    a7 != null ? (
      <div className="home-wstats small">
        <span>
          7 day average <b>{weightText(a7, unit)}</b>
        </span>
        {diff != null ? (
          <span className={diff < -0.05 ? "home-down" : diff > 0.05 ? "home-up" : "muted"}>
            {diff < -0.05 ? "▼" : diff > 0.05 ? "▲" : "●"} {weightDiffText(diff, unit)} on last week
          </span>
        ) : null}
      </div>
    ) : null;

  return (
    <section className={`card${today == null ? " home-hot" : ""}`} data-tour="home-weigh">
      <div className="home-head">
        <span className="eyebrow">{today == null ? "Morning weigh-in" : "Today's weigh-in"}</span>
        {!readOnly ? (
          <button type="button" className="link small" onClick={openSheet}>
            {today == null ? "Log ›" : "Edit"}
          </button>
        ) : null}
      </div>
      {today == null ? (
        <>
          <h2>Not weighed in yet</h2>
          <span className="small muted">First thing, after the loo, before food or drink.</span>
          {!readOnly ? (
            <button type="button" className="btn primary block" onClick={openSheet}>
              Add today&apos;s weight
            </button>
          ) : null}
          <Spark days={days} logs={logs} />
        </>
      ) : (
        <div className="home-wrow">
          <span className="home-big home-wnum">
            {unit === "st" ? (
              <>
                {stLb(today).st}
                <small>st</small> {stLb(today).lb}
                <small>lb</small>
              </>
            ) : (
              <>
                {today.toFixed(1)}
                <small>kg</small>
              </>
            )}
          </span>
          <Spark days={days} logs={logs} />
        </div>
      )}
      {trend}

      {open ? (
        <Sheet title="Today's weight" onClose={() => setOpen(false)}>
          <div className="modeswitch" role="group" aria-label="Units">
            {(["kg", "st"] as const).map((u) =>
              u === unit ? (
                <span key={u}>{u === "kg" ? "kg" : "stones and pounds"}</span>
              ) : (
                <button key={u} type="button" onClick={() => switchUnit(u)}>
                  {u === "kg" ? "kg" : "stones and pounds"}
                </button>
              ),
            )}
          </div>
          {unit === "st" ? (
            <div className="home-inrow">
              <input className="ctl num home-bignum" inputMode="numeric" aria-label="Stones" value={st} onChange={(e) => setSt(e.target.value)} />
              <b className="muted">st</b>
              <input className="ctl num home-bignum" inputMode="decimal" aria-label="Pounds" value={lb} onChange={(e) => setLb(e.target.value)} />
              <b className="muted">lb</b>
            </div>
          ) : (
            <div className="home-inrow">
              <input className="ctl num home-bignum" inputMode="decimal" aria-label="Weight in kg" value={kg} onChange={(e) => setKg(e.target.value)} autoFocus />
              <b className="muted">kg</b>
            </div>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            Day to day it&apos;ll bounce about with water, salt and sleep. The 7 day average is the number that matters.
          </p>
          <Link href="/app/history" className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
            Forgot an earlier day? Add it in History ›
          </Link>
          {err ? (
            <p className="alert error small" role="alert" style={{ margin: 0 }}>
              {err}
            </p>
          ) : null}
          <button type="button" className="btn primary block" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </Sheet>
      ) : null}
    </section>
  );
}
