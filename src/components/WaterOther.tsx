"use client";

import { useState } from "react";
import { NumField } from "@/components/NumField";

/** Type any amount of water (ml), then add it or take it off. */
export function WaterOther({ onAdd, total }: { onAdd: (ml: number) => void; total: number }) {
  const [ml, setMl] = useState<number | null>(null);
  const ok = ml != null && ml > 0;
  const go = (sign: 1 | -1) => {
    if (!ok) return;
    onAdd(sign * ml);
    setMl(null);
  };
  return (
    <form
      className="water-other"
      onSubmit={(e) => {
        e.preventDefault();
        go(1);
      }}
    >
      <label className="water-other-box">
        <NumField className="ctl" value={ml} onValue={setMl} min={0} max={5000} placeholder="Other amount" aria-label="Water amount in ml" enterKeyHint="done" />
        <span className="small muted">ml</span>
      </label>
      <button type="button" className="mini" onClick={() => go(-1)} disabled={!ok || total <= 0} aria-label="Take this amount off">
        −
      </button>
      <button type="submit" className="mini pink" disabled={!ok}>
        Add
      </button>
    </form>
  );
}
