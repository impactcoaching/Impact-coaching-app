import { addDays } from "@/lib/nutrition";
import { recoveryWeekStart, type RecoveryPlan } from "@/lib/stage";
import { FeelCheck } from "./FeelCheck";
import { getBrand } from "@/lib/brand-server";

type W = { log_date: string; weight_kg: number };
const dayN = (d: string, from: string) => Math.round((Date.parse(d + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86_400_000);

/** Recovery after a show: this week's calories from Adam, weight since the show against his expected range, and a weekly feel check. */
export async function RecoveryCard(props: {
  plan: RecoveryPlan;
  week: number;
  today: string;
  weights: W[];
  check: { hunger: number; energy: number; mood: number; sleep: number; period: string | null } | null;
  askPeriod: boolean;
  readOnly: boolean;
}) {
  const { COACH_NAME } = await getBrand();
  const { plan, week, today } = props;
  const step = plan.steps[week - 1];
  const prev = week > 1 ? plan.steps[week - 2]?.kcal : null;
  const diff = step?.kcal != null && prev != null ? step.kcal - prev : null;
  const upcoming = plan.steps.slice(week, week + 2).map((s, i) => ({ ...s, week: week + 1 + i }));

  return (
    <>
      <section className="card home-hot">
        <span className="eyebrow">After your show · week {week} of {plan.weeks}</span>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>This week&apos;s food</h2>
          <span className="chip pink">Set by {COACH_NAME}</span>
        </div>
        {step?.kcal ? (
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
            <span>
              <span className="home-big" style={{ fontSize: 44 }}>
                {step.kcal.toLocaleString("en-GB")}
              </span>
              <span className="muted"> kcal a day</span>
            </span>
            {diff ? <span className="chip">{diff > 0 ? `+${diff}` : diff} from last week</span> : null}
          </div>
        ) : null}
        <span className="small muted">{step?.note || "Small steps up each week so your body settles at a healthy weight you can hold."}</span>
        {upcoming.length ? (
          <div className="st-steps">
            {upcoming.map((u) => (
              <div key={u.week} className="st-step">
                <span className="muted">Week {u.week}</span>
                <span className="small">{u.note ?? ""}</span>
                <b>{u.kcal ? u.kcal.toLocaleString("en-GB") : "–"}</b>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      <WeightSinceShow plan={plan} today={today} weights={props.weights} />
      <FeelCheck weekStart={recoveryWeekStart(plan, week)} saved={props.check} askPeriod={props.askPeriod} readOnly={props.readOnly} />
    </>
  );
}

async function WeightSinceShow({ plan, today, weights }: { plan: RecoveryPlan; today: string; weights: W[] }) {
  const { COACH_NAME } = await getBrand();
  const start = plan.start_date;
  const span = plan.weeks * 7;
  // 7 day average for each day with a weigh-in, from the show onwards.
  const pts = weights
    .filter((w) => w.log_date >= start && w.log_date <= today)
    .map((w) => {
      const from = addDays(w.log_date, -6);
      const win = weights.filter((x) => x.log_date >= from && x.log_date <= w.log_date);
      return { x: dayN(w.log_date, start), y: win.reduce((a, b) => a + b.weight_kg, 0) / win.length };
    });
  const before = weights.filter((w) => w.log_date < start).slice(-7);
  const w0 = before.length ? before.reduce((a, b) => a + b.weight_kg, 0) / before.length : pts[0]?.y ?? null;
  if (pts.length < 2 && w0 == null) {
    return (
      <section className="card">
        <h2 style={{ margin: 0 }}>Weight since the show</h2>
        <span className="small muted">Weigh in on Home each morning and your trend shows here.</span>
      </section>
    );
  }
  const hasBand = plan.expected_low != null && plan.expected_high != null && w0 != null;
  const ys = [...pts.map((p) => p.y), ...(w0 != null ? [w0] : []), ...(hasBand ? [plan.expected_low!, plan.expected_high!] : [])];
  const min = Math.floor(Math.min(...ys) - 0.5);
  const max = Math.ceil(Math.max(...ys) + 0.5);
  const W = 320;
  const H = 120;
  const x = (d: number) => 10 + (Math.min(d, span) / span) * (W - 20);
  const y = (v: number) => H - 16 - ((v - min) / (max - min || 1)) * (H - 30);
  const band = hasBand ? `M${x(0)},${y(w0!)} L${x(span)},${y(plan.expected_low!)} L${x(span)},${y(plan.expected_high!)} L${x(0)},${y(w0! + 1)} Z` : null;
  const last = pts[pts.length - 1];
  const tday = dayN(today, start);

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Weight since the show</h2>
        <span className="muted small">7 day average</span>
      </div>
      <svg className="st-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight since the show">
        {band ? <path d={band} style={{ fill: "rgba(var(--pink-rgb), 0.14)" }} /> : null}
        {pts.length > 1 ? <polyline fill="none" style={{ stroke: "var(--pink-hi)" }} strokeWidth={2.5} strokeLinejoin="round" points={pts.map((p) => `${x(p.x)},${y(p.y)}`).join(" ")} /> : null}
        {last ? <circle cx={x(last.x)} cy={y(last.y)} r={4} style={{ fill: "var(--pink-hi)" }} /> : null}
        <line x1={x(tday)} x2={x(tday)} y1={8} y2={H - 16} stroke="rgba(255,255,255,0.15)" strokeDasharray="3 3" />
        <text x={x(0)} y={H - 2} fill="#a8a0a6" fontSize={10}>
          Show
        </text>
        <text x={W - 10} y={H - 2} fill="#a8a0a6" fontSize={10} textAnchor="end">
          Week {plan.weeks}
        </text>
        {last ? (
          <text x={Math.min(x(last.x) + 6, W - 40)} y={Math.max(12, y(last.y) - 8)} fill="#ffffff" fontSize={11} fontWeight={700}>
            {last.y.toFixed(1)} kg
          </text>
        ) : null}
      </svg>
      <div className="st-legend">
        <span>
          <i style={{ background: "var(--pink-hi)" }} />
          You
        </span>
        {band ? (
          <span>
            <i style={{ background: "rgba(var(--pink-rgb), 0.3)" }} />
            {COACH_NAME}&apos;s expected range
          </span>
        ) : null}
      </div>
      <p className="alert ok small" style={{ margin: 0 }}>
        Going up after a show is normal and expected. Most of it is food and glycogen back in your muscles, not fat.
      </p>
    </section>
  );
}
