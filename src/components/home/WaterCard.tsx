"use client";

import { useState, useTransition } from "react";
import { setWater } from "@/app/actions/home";
import { useBrand } from "@/components/BrandProvider";
import { WaterOther } from "@/components/WaterOther";

const L = (ml: number) => (ml / 1000).toFixed(2).replace(/0$/, "");

/** Water on Home: quick add buttons, or type any amount. The target only ever comes from Adam. */
export function WaterCard({ date, ml: initial, target, peak, readOnly }: { date: string; ml: number; target: number | null; peak: boolean; readOnly: boolean }) {
  const { COACH_NAME } = useBrand();
  const [ml, setMl] = useState(initial);
  const [err, setErr] = useState("");
  const [, start] = useTransition();
  const add = (d: number) => {
    const next = Math.max(0, Math.min(20000, ml + d));
    const before = ml;
    setMl(next);
    setErr("");
    start(async () => {
      const r = await setWater({ date, water_ml: next });
      if (r.error) {
        setMl(before);
        setErr(r.error);
      }
    });
  };
  return (
    <section className="card" data-tour="home-water">
      <div className="home-head">
        <span className="eyebrow">Water</span>
        <span className="small muted">{peak ? `Peak week: follow ${COACH_NAME}'s plan` : target ? `Target ${L(target)} L from ${COACH_NAME}` : "No target set"}</span>
      </div>
      <div className="home-head" style={{ alignItems: "baseline" }}>
        <span className="home-big" style={{ fontSize: 34 }}>
          {L(ml)} L
        </span>
        {target && !peak ? <span className="small muted">{ml >= target ? "Target hit" : `${L(target - ml)} L to go`}</span> : null}
      </div>
      {target && !peak ? (
        <div className="mbar-track">
          <i style={{ width: `${Math.min(100, (ml / target) * 100)}%` }} />
        </div>
      ) : null}
      {!readOnly ? (
        <div className="home-wbtns">
          <button type="button" className="mini" onClick={() => add(-250)} disabled={ml <= 0} aria-label="Take off 250 ml">
            −
          </button>
          {[250, 500, 750].map((n) => (
            <button key={n} type="button" className="mini pink" onClick={() => add(n)}>
              + {n} ml
            </button>
          ))}
        </div>
      ) : null}
      {!readOnly ? <WaterOther onAdd={add} total={ml} /> : null}
      {err ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {err}
        </p>
      ) : null}
    </section>
  );
}
