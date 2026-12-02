import type { requireProfile } from "@/lib/auth";
import { addDays, todayIn } from "@/lib/nutrition";
import { average } from "@/lib/home";
import { Fold } from "@/components/Fold";
import { ACCENT_HI } from "@/lib/brand";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

/** Adam's view of a client's weigh-ins: 7 day averages, the change, and the last few weigh-ins. Shows nothing if there are none. */
/** fold: as an opening and closing card on the client Overview (shows a note when there are no weigh-ins). */
export async function CoachWeight({ supabase, clientId, timeZone, fold }: { supabase: Supa; clientId: string; timeZone: string | null; fold?: boolean }) {
  const today = todayIn(timeZone);
  const from = addDays(today, -27);
  const { data } = await supabase.from("weight_logs").select("log_date, weight_kg").eq("client_id", clientId).gte("log_date", from).order("log_date");
  const logs = (data ?? []).map((l) => ({ d: l.log_date as string, kg: Number(l.weight_kg) }));
  if (!logs.length)
    return fold ? (
      <Fold id="ov-weight" title="Weigh-ins" open sum="none in 4 weeks">
        <p className="muted small" style={{ margin: 0 }}>
          No weigh-ins in the last 4 weeks.
        </p>
      </Fold>
    ) : null;
  const avgFor = (end: string) => average(logs.filter((l) => l.d > addDays(end, -7) && l.d <= end).map((l) => l.kg));
  const weeks = [0, 1, 2, 3].map((w) => ({ end: addDays(today, -7 * w), avg: avgFor(addDays(today, -7 * w)) })).reverse();
  const pts = weeks.filter((w): w is { end: string; avg: number } => w.avg != null);
  const lo = Math.min(...logs.map((l) => l.kg)), hi = Math.max(...logs.map((l) => l.kg)), span = hi - lo || 1;
  const W = 600, H = 70, pad = 6;
  const x = (d: string) => pad + ((Date.parse(d) - Date.parse(from)) / (27 * 86400000)) * (W - 2 * pad);
  const y = (v: number) => pad + (H - 2 * pad) * (1 - (v - lo) / span);
  const now = weeks[3].avg, prev = weeks[2].avg;
  const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const inner = (
    <>
      <div className="row" style={{ gap: 18 }}>
        <span>
          7 day average <b className="num">{now != null ? `${now.toFixed(1)} kg` : "–"}</b>
        </span>
        {now != null && prev != null ? (
          <span className={now - prev < -0.05 ? "home-down" : now - prev > 0.05 ? "home-up" : "muted"}>
            {now - prev > 0 ? "+" : ""}
            {(now - prev).toFixed(1)} kg on the week before
          </span>
        ) : null}
      </div>
      <svg className="home-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: 70 }} role="img" aria-label="Weigh-ins over the last 4 weeks">
        <polyline points={logs.map((l) => `${x(l.d).toFixed(1)},${y(l.kg).toFixed(1)}`).join(" ")} fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        {pts.length > 1 ? (
          <polyline points={pts.map((p) => `${x(p.end).toFixed(1)},${y(p.avg).toFixed(1)}`).join(" ")} fill="none" stroke={ACCENT_HI} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        ) : null}
      </svg>
      <div className="coach-weights">
        {logs.slice(-10).reverse().map((l) => (
          <span key={l.d}>
            {short(l.d)} · <b className="num">{l.kg.toFixed(1)}</b>
          </span>
        ))}
      </div>
    </>
  );
  if (fold)
    return (
      <Fold id="ov-weight" title="Weigh-ins" open sum={`${now != null ? `${now.toFixed(1)} kg avg` : `${logs.length} weigh-in${logs.length === 1 ? "" : "s"}`}${now != null && prev != null ? ` · ${now - prev > 0 ? "+" : ""}${(now - prev).toFixed(1)} kg` : ""}`}>
        {inner}
      </Fold>
    );
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Weigh-ins</h2>
        <span className="small muted">Last 4 weeks · {logs.length} weigh-in{logs.length === 1 ? "" : "s"}</span>
      </div>
      {inner}
    </section>
  );
}
