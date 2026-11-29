import { PARTIAL_DAY_KCAL, toKj, type IntakeAverage } from "@/lib/nutrition";

const n = (v: number) => v.toLocaleString("en-GB");
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Coach only: the client's average logged day, so Adam can see where their calories are before he sets targets. */
export function IntakeAverageCard({ a, first, kj, weightKg, hasPlan }: { a: IntakeAverage; first: string; kj: boolean; weightKg: number | null; hasPlan: boolean }) {
  if (!a.logged) {
    return (
      <div className="card">
        <span className="eyebrow">What {first} eats now</span>
        <h2>Nothing logged yet</h2>
        <p className="muted small" style={{ margin: 0 }}>
          {hasPlan
            ? `Nothing logged in the last ${a.window} days. Today doesn't count until it's finished.`
            : `${first} can log food on their Nutrition page without a plan. Once they've logged a few days, their average day shows here. Today doesn't count until it's finished.`}
        </p>
      </div>
    );
  }
  const avg = a.avg;
  const kcalOfMacros = avg ? avg.protein_g * 4 + avg.carbs_g * 4 + avg.fat_g * 9 : 0;
  const pc = (g: number, k: number) => (kcalOfMacros ? `${Math.round(((g * k) / kcalOfMacros) * 100)}%` : "");
  return (
    <div className="card">
      <span className="eyebrow">What {first} eats now · average logged day</span>
      {avg ? (
        <>
          <div className="kleft">
            <b>{n(avg.kcal)}</b>
            <span>kcal a day</span>
            {kj ? <span className="muted small">{n(toKj(avg.kcal))} kJ</span> : null}
          </div>
          <div className="stats3">
            <div>
              <b>{avg.protein_g}</b>
              <span className="muted small">
                g protein{weightKg ? ` · ${(avg.protein_g / weightKg).toFixed(1)} g/kg` : ""}
              </span>
            </div>
            <div>
              <b>{avg.carbs_g}</b>
              <span className="muted small">g carbs · {pc(avg.carbs_g, 4)}</span>
            </div>
            <div>
              <b>{avg.fat_g}</b>
              <span className="muted small">g fat · {pc(avg.fat_g, 9)}</span>
            </div>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            From <b>{a.counted} {a.counted === 1 ? "day" : "days"}</b> logged in the last {a.window}
            {a.counted > 1 && a.low != null && a.high != null ? `, ranging ${n(a.low)} to ${n(a.high)} kcal` : ""}. Fibre {avg.fibre_g} g. Today&apos;s left out until it&apos;s finished.
          </p>
        </>
      ) : (
        <h2>Not enough to go on yet</h2>
      )}
      {a.partial.length ? (
        <p className="muted small" style={{ margin: 0 }}>
          Left out: {a.partial.map(short).join(", ")}. {a.partial.length === 1 ? "It's" : "They're"} under {n(PARTIAL_DAY_KCAL)} kcal, so {a.partial.length === 1 ? "it looks" : "they look"} half logged.
        </p>
      ) : null}
      {a.counted < 5 ? (
        <span className="chip warn" style={{ alignSelf: "flex-start" }}>
          A full week, weekend included, gives a truer picture
        </span>
      ) : null}
    </div>
  );
}
