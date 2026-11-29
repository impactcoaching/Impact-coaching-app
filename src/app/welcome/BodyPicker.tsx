"use client";

import { FOCUS_AREAS, MAX_FOCUS_AREAS } from "@/lib/options";

type Area = (typeof FOCUS_AREAS)[number]["value"];

/** Front and back figures (female or male); tap a muscle group to pick it. Up to MAX_FOCUS_AREAS. */
export function BodyPicker({ sex, picked, onToggle }: { sex: string; picked: string[]; onToggle: (a: string) => void }) {
  const full = picked.length >= MAX_FOCUS_AREAS;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="bodies">
        {(["front", "back"] as const).map((view) => (
          <div key={view}>
            <Figure female={sex !== "male"} view={view} picked={picked} full={full} onToggle={onToggle} />
            <span>{view === "front" ? "Front" : "Back"}</span>
          </div>
        ))}
      </div>
      {/* The same choices as buttons, for screen readers and anyone who'd rather tap a word. */}
      <div className="chips" role="group" aria-label="Areas to work on most">
        {FOCUS_AREAS.map((a) => {
          const on = picked.includes(a.value);
          return (
            <button key={a.value} type="button" className={`chip${on ? " pink" : ""}`} aria-pressed={on} disabled={!on && full} onClick={() => onToggle(a.value)}>
              {a.label}
              {on ? " ✕" : ""}
            </button>
          );
        })}
      </div>
      {picked.map((a) => (
        <input key={a} type="hidden" name="focus_areas" value={a} />
      ))}
      <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
        {picked.length} of {MAX_FOCUS_AREAS} picked · or skip for an all-round plan
      </span>
    </div>
  );
}

function Figure({ female: f, view, picked, full, onToggle }: { female: boolean; view: "front" | "back"; picked: string[]; full: boolean; onToggle: (a: string) => void }) {
  const sw = f ? 36 : 44; // shoulder half-width
  const hw = f ? 30 : 25; // hip half-width
  const part = (k: Area) => ({
    className: `m${picked.includes(k) ? " on" : ""}${!picked.includes(k) && full ? " off" : ""}`,
    onClick: () => onToggle(k),
  });
  const E = (k: Area, cx: number, cy: number, rx: number, ry: number, rot = 0) => (
    <ellipse key={`${k}${cx}${cy}`} {...part(k)} cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${rot} ${cx} ${cy})`} />
  );
  const P = (k: Area, d: string) => <path key={`${k}${d.slice(0, 12)}`} {...part(k)} d={d} />;
  return (
    <svg viewBox="0 0 200 430" aria-hidden="true">
      <ellipse className="skin" cx={100} cy={32} rx={19} ry={23} />
      <rect className="skin" x={91} y={50} width={18} height={18} rx={6} />
      <ellipse className="skin" cx={100 - sw - 16} cy={236} rx={7} ry={11} />
      <ellipse className="skin" cx={100 + sw + 16} cy={236} rx={7} ry={11} />
      <ellipse className="skin" cx={100 - hw + 8} cy={412} rx={10} ry={7} />
      <ellipse className="skin" cx={100 + hw - 8} cy={412} rx={10} ry={7} />
      {E("shoulders", 100 - sw + 2, 84, 15, 13, -20)}
      {E("shoulders", 100 + sw - 2, 84, 15, 13, 20)}
      {E("arms", 100 - sw - 8, 125, 10, f ? 25 : 27, 8)}
      {E("arms", 100 + sw + 8, 125, 10, f ? 25 : 27, -8)}
      {E("arms", 100 - sw - 13, 186, 8, f ? 26 : 27, 6)}
      {E("arms", 100 + sw + 13, 186, 8, f ? 26 : 27, -6)}
      {view === "front" ? (
        <>
          {P("chest", `M${100 - sw + 14} 82 Q100 74 98 84 L98 ${f ? 118 : 122} Q${100 - sw + 18} ${f ? 126 : 128} ${100 - sw + 12} 104 Z`)}
          {P("chest", `M${100 + sw - 14} 82 Q100 74 102 84 L102 ${f ? 118 : 122} Q${100 + sw - 18} ${f ? 126 : 128} ${100 + sw - 12} 104 Z`)}
          <rect {...part("abs")} x={86} y={f ? 124 : 128} width={28} height={f ? 80 : 78} rx={10} />
          {P("abs", `M${100 - sw + 14} ${f ? 122 : 126} Q84 130 84 160 L${100 - hw + 2} 205 Q${100 - sw + 8} 170 ${100 - sw + 14} ${f ? 122 : 126} Z`)}
          {P("abs", `M${100 + sw - 14} ${f ? 122 : 126} Q116 130 116 160 L${100 + hw - 2} 205 Q${100 + sw - 8} 170 ${100 + sw - 14} ${f ? 122 : 126} Z`)}
          <path className="skin" d={`M${100 - hw} 208 L${100 + hw} 208 L${100 + hw - 2} 232 L100 240 L${100 - hw + 2} 232 Z`} />
          {E("legs", 100 - hw + 12, 285, f ? 17 : 15, 50, 4)}
          {E("legs", 100 + hw - 12, 285, f ? 17 : 15, 50, -4)}
          {E("calves", 100 - hw + 9, 365, 9, f ? 32 : 34, 2)}
          {E("calves", 100 + hw - 9, 365, 9, f ? 32 : 34, -2)}
        </>
      ) : (
        <>
          {P("back", `M88 62 L112 62 L${100 + sw - 10} 80 L100 98 L${100 - sw + 10} 80 Z`)}
          {P("back", `M${100 - sw + 14} 90 L98 100 L98 ${f ? 190 : 196} Q${100 - hw + 6} 186 ${100 - sw + 12} 128 Z`)}
          {P("back", `M${100 + sw - 14} 90 L102 100 L102 ${f ? 190 : 196} Q${100 + hw - 6} 186 ${100 + sw - 12} 128 Z`)}
          <rect className="skin" x={100 - hw + 4} y={194} width={2 * hw - 8} height={20} rx={8} />
          {E("glutes", 100 - (f ? 15 : 13), 236, f ? 17 : 14, f ? 23 : 20)}
          {E("glutes", 100 + (f ? 15 : 13), 236, f ? 17 : 14, f ? 23 : 20)}
          {E("legs", 100 - hw + 12, 300, f ? 16 : 14, 40, 4)}
          {E("legs", 100 + hw - 12, 300, f ? 16 : 14, 40, -4)}
          {E("calves", 100 - hw + 9, 362, f ? 12 : 13, 30, 2)}
          {E("calves", 100 + hw - 9, 362, f ? 12 : 13, 30, -2)}
        </>
      )}
    </svg>
  );
}
