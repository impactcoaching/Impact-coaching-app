import Link from "next/link";
import { RULES, type Streak } from "@/lib/self-guided";
import { addDays } from "@/lib/nutrition";

const DAY = ["S", "M", "T", "W", "T", "F", "S"];

function Row({ label, s, today, need }: { label: string; s: Streak; today: string; need: number }) {
  return (
    <div className="streak-row">
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontWeight: 700 }}>{label}</span>
        <span className="small muted">
          {s.week} of 7 this week{s.inRow >= 2 ? ` · ${s.inRow} days in a row` : ""}
        </span>
      </div>
      <div className="streak-dots" aria-hidden>
        {s.dots.map((on, i) => (
          <span key={i} className={on ? "on" : ""}>
            <i />
            {DAY[new Date(`${addDays(today, i - 6)}T12:00:00Z`).getUTCDay()]}
          </span>
        ))}
      </div>
      <span className="small muted">
        This fortnight: {s.fortnight} of {need} needed for a fair review{s.fortnight >= need ? " ✓" : ""}
      </span>
    </div>
  );
}

/** Self-guided: weigh-in and food streaks, because the fortnightly review runs on that data (Adam, 1 Dec 2026). */
export function StreakCard({ weigh, food, today }: { weigh: Streak; food: Streak; today: string }) {
  const gap = weigh.last ? Math.round((+new Date(`${today}T12:00:00Z`) - +new Date(`${weigh.last}T12:00:00Z`)) / 86_400_000) : null;
  const nudge =
    gap != null && gap >= 3
      ? `No weigh-in for ${gap} days. Hop on the scales tomorrow morning and you're back on track.`
      : weigh.inRow >= 7 && food.inRow >= 7
        ? "A full week of both. That's what makes your reviews spot on."
        : null;
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <span className="eyebrow">Your streaks</span>
        <Link href="/app/how-it-works" className="small" style={{ fontWeight: 600 }}>
          How this works
        </Link>
      </div>
      <Row label="Weigh-ins" s={weigh} today={today} need={RULES.minWeighIns} />
      <Row label="Food logged" s={food} today={today} need={RULES.minFoodDays} />
      {nudge ? <p className={`alert small${gap != null && gap >= 3 ? "" : " ok"}`} style={{ margin: 0 }}>{nudge}</p> : null}
    </div>
  );
}
