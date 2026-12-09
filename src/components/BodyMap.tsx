import type { MuscleKey } from "@/lib/muscles";

const BASE = "#3b3b42";
const BONE = "#55555c";
// The coach's accent, from the page's CSS (layout.tsx sets --pink and --pink-rgb).
const MAIN = "var(--pink)";
const ALSO = "rgba(var(--pink-rgb), .38)";

/** Regions each muscle lights up (rotator cuff shows on the back of the shoulder). */
const REGION: Partial<Record<MuscleKey, string>> = { rotatorcuff: "reardelts" };

/** A simple front and back body with the main muscles in pink and the others in soft pink. */
export function BodyMap({ main, also, size = 74 }: { main: MuscleKey[]; also: MuscleKey[]; size?: number }) {
  const m = new Set(main.map((k) => REGION[k] ?? k));
  const a = new Set(also.map((k) => REGION[k] ?? k));
  const f = (id: string) => (m.has(id) ? MAIN : a.has(id) ? ALSO : BASE);
  const pair = (l: string, r: string, id: string) => (
    <>
      <path d={l} style={{ fill: f(id) }} />
      <path d={r} style={{ fill: f(id) }} />
    </>
  );
  const ell = (cx: number, cy: number, rx: number, ry: number, id: string, rot = 0) => (
    <>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} style={{ fill: f(id) }} transform={rot ? `rotate(${rot} ${cx} ${cy})` : undefined} />
      <ellipse cx={100 - cx} cy={cy} rx={rx} ry={ry} style={{ fill: f(id) }} transform={rot ? `rotate(${-rot} ${100 - cx} ${cy})` : undefined} />
    </>
  );
  const style = { width: size, height: size * 2 };
  return (
    <div className="bodymap" aria-hidden="true">
      <div>
        <svg viewBox="0 0 100 200" style={style}>
          <circle cx="50" cy="13" r="9" fill={BONE} />
          <rect x="46" y="21" width="8" height="7" fill={BONE} />
          <path d="M44 26 L35 31 L65 31 L56 26 Z" style={{ fill: f("traps") }} />
          {ell(31, 37, 7, 7, "frontdelts")}
          {ell(24.5, 37, 3.4, 7, "sidedelts")}
          {pair("M49 32 L37 33 Q35 37 36 40 L49 40 Z", "M51 32 L63 33 Q65 37 64 40 L51 40 Z", "upperchest")}
          {pair("M49 41 L36 41 Q35 47 39 50 Q45 52 49 49 Z", "M51 41 L64 41 Q65 47 61 50 Q55 52 51 49 Z", "chest")}
          {ell(27, 53, 4.5, 9, "biceps")}
          {ell(23, 74, 4, 10, "forearms", 8)}
          <circle cx="21" cy="88" r="3" fill={BONE} />
          <circle cx="79" cy="88" r="3" fill={BONE} />
          <rect x="43.5" y="53" width="13" height="30" rx="4" style={{ fill: f("abs") }} />
          {ell(38.5, 67, 4, 11, "obliques")}
          {pair("M38 82 L47 88 L44 94 L36 88 Z", "M62 82 L53 88 L56 94 L64 88 Z", "hipflexors")}
          {ell(40.5, 115, 7.5, 21, "quads")}
          {ell(47, 106, 2.6, 11, "adductors")}
          {ell(41, 158, 4.5, 15, "shins")}
        </svg>
        <span>Front</span>
      </div>
      <div>
        <svg viewBox="0 0 100 200" style={style}>
          <circle cx="50" cy="13" r="9" fill={BONE} />
          <path d="M50 21 L36 31 L44 38 L50 47 L56 38 L64 31 Z" style={{ fill: f("traps") }} />
          {ell(31, 37, 7, 7, "reardelts")}
          {ell(24.5, 37, 3.4, 7, "sidedelts")}
          {ell(42, 44, 5, 4.5, "upperback")}
          {pair("M38 47 Q34 60 42 75 L47 71 L47 51 Z", "M62 47 Q66 60 58 75 L53 71 L53 51 Z", "lats")}
          <rect x="45" y="62" width="10" height="20" rx="3" style={{ fill: f("lowerback") }} />
          {ell(27, 53, 4.5, 9, "triceps")}
          {ell(23, 74, 4, 10, "forearms", 8)}
          <circle cx="21" cy="88" r="3" fill={BONE} />
          <circle cx="79" cy="88" r="3" fill={BONE} />
          {ell(36, 86, 3.6, 6.5, "outerglutes")}
          {ell(43.5, 94, 7.5, 9, "glutes")}
          {ell(42, 123, 7, 17, "hamstrings")}
          {ell(41, 157, 5.5, 13, "calves")}
        </svg>
        <span>Back</span>
      </div>
    </div>
  );
}
