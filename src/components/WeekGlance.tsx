import type { WeekSummary } from "@/lib/checkin-summary";

/** The client's week at a glance, straight after they send a check-in. Their own numbers, worked out by rules. */
export function WeekGlance({ s }: { s: WeekSummary }) {
  const tiles = [
    s.weight ? { big: s.weight.now, small: s.weight.change } : null,
    { big: s.sessions.planned ? `${s.sessions.done} of ${s.sessions.planned}` : `${s.sessions.done}`, small: s.sessions.planned ? "sessions done" : s.sessions.done === 1 ? "workout logged" : "workouts logged" },
    s.dailyDays ? { big: `${s.dailyDays}`, small: s.dailyDays === 1 ? "daily check-in" : "daily check-ins" } : null,
    s.steps ? { big: s.steps.average.toLocaleString("en-GB"), small: s.steps.target ? `steps a day (target ${s.steps.target.toLocaleString("en-GB")})` : "steps a day" } : null,
  ].filter((t): t is { big: string; small: string } => !!t);
  return (
    <div className="week-glance">
      <span className="eyebrow">Your week at a glance</span>
      <div className="wg-tiles">
        {tiles.map((t) => (
          <div key={t.small}>
            <b className="num">{t.big}</b>
            <span className="muted small">{t.small}</span>
          </div>
        ))}
      </div>
      {s.scores.length ? (
        <dl className="wg-scores">
          {s.scores.map((x) => (
            <div key={x.label}>
              <dt>{x.label}</dt>
              <dd className={x.tone}>{x.text}</dd>
            </div>
          ))}
        </dl>
      ) : s.scoresSame ? (
        <p className="muted small" style={{ margin: 0 }}>Your scores are the same as last time.</p>
      ) : null}
      {s.best ? (
        <p className="small" style={{ margin: 0 }}>
          <b>Best bit:</b> {s.best}
        </p>
      ) : null}
    </div>
  );
}
