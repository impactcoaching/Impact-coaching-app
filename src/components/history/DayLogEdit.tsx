"use client";

import { useState, useTransition } from "react";
import { logWeight, setSteps } from "@/app/actions/home";
import { KG_PER_LB, stLb, weightText, type WeightUnit } from "@/lib/home";
import { Sheet } from "@/components/home/Sheet";

const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");

/**
 * Weight and steps rows on the client's History page, for any past day.
 * Tap Add or Change to fill in a day they forgot (or fix a typo).
 */
export function DayLogEdit({
  date,
  label,
  weightKg,
  steps,
  stepTarget,
  unit,
  readOnly,
}: {
  date: string;
  /** "today", "yesterday" or "Mon 7 Dec", for the sheet titles. */
  label: string;
  weightKg: number | null;
  steps: number | null;
  stepTarget: number | null;
  unit: WeightUnit;
  readOnly: boolean;
}) {
  const [w, setW] = useState(weightKg);
  const [s, setS] = useState(steps);
  const [open, setOpen] = useState<"weight" | "steps" | null>(null);
  const [kg, setKg] = useState("");
  const [st, setSt] = useState("");
  const [lb, setLb] = useState("");
  const [stepsVal, setStepsVal] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const openWeight = () => {
    if (w != null) {
      setKg(w.toFixed(1));
      const x = stLb(w);
      setSt(String(x.st));
      setLb(String(x.lb));
    } else {
      setKg("");
      setSt("");
      setLb("");
    }
    setErr("");
    setOpen("weight");
  };
  const openSteps = () => {
    setStepsVal(s != null ? String(s) : "");
    setErr("");
    setOpen("steps");
  };

  const saveWeight = () => {
    const value = unit === "st" ? ((Number(st) || 0) * 14 + (Number(lb.replace(",", ".")) || 0)) * KG_PER_LB : Number(kg.replace(",", "."));
    if (!(value >= 25 && value <= 350)) return setErr("That doesn't look right. Check the number.");
    start(async () => {
      const r = await logWeight({ date, weight_kg: value });
      if (r.error) return setErr(r.error);
      setW(Math.round(value * 10) / 10);
      setOpen(null);
    });
  };
  const saveSteps = () => {
    const n = parseInt(stepsVal.replace(/[^0-9]/g, ""), 10);
    if (!(n >= 0 && n <= 150000)) return setErr("Steps should be a whole number.");
    start(async () => {
      const r = await setSteps({ date, steps: n });
      if (r.error) return setErr(r.error);
      setS(n);
      setOpen(null);
    });
  };

  const edit = (has: boolean, onClick: () => void) =>
    readOnly ? null : (
      <button type="button" className="link small hist-edit" onClick={onClick}>
        {has ? "Change" : "Add"}
      </button>
    );

  const error = err ? (
    <p className="alert error small" role="alert" style={{ margin: 0 }}>
      {err}
    </p>
  ) : null;
  const saveBtn = (onClick: () => void) => (
    <button type="button" className="btn primary block" onClick={onClick} disabled={pending}>
      {pending ? "Saving…" : "Save"}
    </button>
  );

  return (
    <>
      <div className="hist-row">
        <b>Weight</b>
        <span>
          {w != null ? weightText(w, unit) : "Not logged"}
          {edit(w != null, openWeight)}
        </span>
      </div>
      <div className="hist-row">
        <b>Steps</b>
        <span>
          {s != null ? fmt(s) : "Not logged"}
          {s != null && stepTarget ? ` of ${fmt(stepTarget)}` : ""}
          {s != null && stepTarget && s >= stepTarget ? <b className="tick"> ✓</b> : null}
          {edit(s != null, openSteps)}
        </span>
      </div>

      {open === "weight" ? (
        <Sheet title={`Weight, ${label}`} onClose={() => setOpen(null)}>
          {unit === "st" ? (
            <div className="home-inrow">
              <input className="ctl num home-bignum" inputMode="numeric" aria-label="Stones" value={st} onChange={(e) => setSt(e.target.value)} autoFocus />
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
            Only add it if you weighed in that morning. A guess does more harm than a gap.
          </p>
          {error}
          {saveBtn(saveWeight)}
        </Sheet>
      ) : null}

      {open === "steps" ? (
        <Sheet title={`Steps, ${label}`} onClose={() => setOpen(null)}>
          <input className="ctl num home-bignum" inputMode="numeric" aria-label={`Steps, ${label}`} value={stepsVal} onChange={(e) => setStepsVal(e.target.value)} autoFocus />
          <p className="muted small" style={{ margin: 0 }}>
            Your phone&apos;s health app or your watch keeps each day&apos;s total. Tap back to this day there and copy it in.
          </p>
          {error}
          {saveBtn(saveSteps)}
        </Sheet>
      ) : null}
    </>
  );
}
