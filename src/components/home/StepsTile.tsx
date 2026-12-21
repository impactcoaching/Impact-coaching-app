"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setSteps } from "@/app/actions/home";
import { Sheet } from "./Sheet";

const fmt = (n: number) => n.toLocaleString("en-GB");

/** Steps so far today against Adam's target, tap to update. */
export function StepsTile({ date, steps: initial, target, readOnly }: { date: string; steps: number | null; target: number | null; readOnly: boolean }) {
  const [steps, setStepsNow] = useState(initial ?? 0);
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const save = () => {
    const n = parseInt(val.replace(/[^0-9]/g, ""), 10);
    if (!(n >= 0 && n <= 150000)) return setErr("Steps should be a whole number.");
    start(async () => {
      const r = await setSteps({ date, steps: n });
      if (r.error) return setErr(r.error);
      setStepsNow(n);
      setOpen(false);
    });
  };
  const body = (
    <>
      <span className="eyebrow">Steps</span>
      <span className="home-big" style={{ fontSize: 30 }}>
        {fmt(steps)}
      </span>
      {target ? (
        <div className="mbar-track" style={{ height: 6 }}>
          <i style={{ width: `${Math.min(100, (steps / target) * 100)}%` }} />
        </div>
      ) : null}
      <span className="small muted">
        {target ? (steps >= target ? "Target hit, nice one" : `of ${fmt(target)}${readOnly ? "" : " · tap to add"}`) : readOnly ? "today" : "Tap to add"}
      </span>
    </>
  );
  return (
    <>
      {readOnly ? (
        <div className="card home-tile">{body}</div>
      ) : (
        <button
          type="button"
          className="card home-tile"
          onClick={() => {
            setVal(steps ? String(steps) : "");
            setErr("");
            setOpen(true);
          }}
        >
          {body}
        </button>
      )}
      {open ? (
        <Sheet title="Steps today" onClose={() => setOpen(false)}>
          <input className="ctl num home-bignum" inputMode="numeric" aria-label="Steps today" value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
          <p className="muted small" style={{ margin: 0 }}>
            Copy today&apos;s total from your phone&apos;s health app or your watch.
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
    </>
  );
}
