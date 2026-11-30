import Link from "next/link";
import { addDays } from "@/lib/nutrition";
import { HOLIDAY_FOOD, HOLIDAY_TRAIN, fmtShort, type Holiday } from "@/lib/stage";

/** Shown on Home while holiday mode is on, or in the week before it starts. */
export function HolidayBanner({ holiday, away }: { holiday: Holiday; away: boolean }) {
  return (
    <Link href="/app/holiday" className="st-banner">
      <b>{away ? `Holiday mode until ${fmtShort(holiday.ends_on)}` : `Holiday mode from ${fmtShort(holiday.starts_on)}`}</b>
      <small>
        {HOLIDAY_TRAIN[holiday.train].label} · {HOLIDAY_FOOD[holiday.food].label}
        {away ? ` · check-ins paused, back to normal ${fmtShort(addDays(holiday.ends_on, 1))}` : ""}
      </small>
      <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600, marginTop: 2 }}>
        Change or end early ›
      </span>
    </Link>
  );
}

/** "Keep it simple" on holiday: just protein and steps. */
export function HolidayFoodCard({ protein, proteinTarget, steps, stepsTarget }: { protein: number; proteinTarget: number | null; steps: number | null; stepsTarget: number | null }) {
  return (
    <section className="card">
      <span className="eyebrow">Holiday</span>
      <h2 style={{ margin: 0 }}>{stepsTarget ? "Two things a day" : "Keep it simple"}</h2>
      <div className="stack" style={{ gap: 8 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span>Protein</span>
          <b className="num">{proteinTarget ? `${Math.round(protein)} of ${proteinTarget} g` : "Some at every meal"}</b>
        </div>
        {stepsTarget ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Steps</span>
            <b className="num">
              {(steps ?? 0).toLocaleString("en-GB")} of {stepsTarget.toLocaleString("en-GB")}
            </b>
          </div>
        ) : null}
      </div>
      <span className="small muted">Everything else, enjoy. Log protein foods on the Food page if you like.</span>
    </section>
  );
}

/** Competitors: link to My prep with the checklist count and the next thing to do. */
export function PrepCard({ done, total, next }: { done: number; total: number; next: { title: string; late: boolean } | null }) {
  return (
    <Link href="/app/prep" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <span className="eyebrow">My prep</span>
        {total ? (
          <span className="muted small num">
            {done} of {total} done
          </span>
        ) : null}
      </div>
      <h2 style={{ margin: 0 }}>{next ? next.title : total ? "Checklist all done" : "Your show checklist"}</h2>
      <span className="small" style={{ color: next?.late ? "var(--warn)" : "var(--pink-hi)", fontWeight: 600 }}>
        {next?.late ? "Due now ›" : "Timeline and checklist ›"}
      </span>
    </Link>
  );
}
