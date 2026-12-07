import Link from "next/link";
import { keepSetVideo, markLogSeen } from "@/app/actions/training";
import { partsText } from "@/lib/training";
import type { WarmDone } from "@/lib/warmups";
import type { LoggedSet, LoggedWorkout, WorkoutLogExtras } from "@/lib/workout-logs-server";

const warmText = (d: WarmDone | undefined) =>
  d
    ? (["warmup", "cooldown", "mobility"] as const)
        .filter((k) => d[k])
        .map((k) => `${k === "warmup" ? "Warm-up" : k === "cooldown" ? "Cool-down" : "Mobility"} ${d[k] === "done" ? "✓" : d[k] === "part" ? "partly" : "skipped"}`)
        .join(" · ")
    : "";

const setText = (s: LoggedSet, markAdded: boolean) => {
  const extra = partsText(s.intensifier_parts);
  return `${s.weight_kg != null ? Number(s.weight_kg) : "BW"}×${s.reps ?? "–"}${extra ? ` (⚡ ${extra})` : s.intensifier_done ? "+" : ""}${markAdded && s.added ? " (extra set)" : ""}`;
};

/** One logged workout, as Adam sees it: every exercise with its sets, what was planned, notes and videos. */
export function WorkoutLogCard({
  log: l,
  clientId,
  first,
  tz,
  x,
  highlight,
}: {
  log: LoggedWorkout;
  clientId: string;
  first: string;
  tz: string | null;
  x: WorkoutLogExtras;
  highlight?: boolean;
}) {
  // Exercises in the order they were done, work sets in order, warm-ups kept apart.
  const byEx = new Map<string, { work: LoggedSet[]; warm: LoggedSet[]; planId: string | null }>();
  [...l.set_logs]
    .sort((a, b) => a.set_number - b.set_number)
    .forEach((s) => {
      const e = byEx.get(s.exercise_name) ?? { work: [], warm: [], planId: null };
      (s.set_kind === "work" ? e.work : e.warm).push(s);
      e.planId ??= s.workout_exercise_id;
      byEx.set(s.exercise_name, e);
    });
  const mins = l.finished_at ? Math.max(1, Math.round((+new Date(l.finished_at) - +new Date(l.started_at)) / 60000)) : null;
  let when: string;
  try {
    when = new Date(l.started_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz || "Europe/London" });
  } catch {
    when = l.started_at.slice(0, 16).replace("T", " ");
  }
  const warm = warmText(x.warm.get(l.id));

  return (
    <div id={`log-${l.id}`} className={`bx${highlight ? " bx-hl" : ""}`}>
      <div className="bx-head">
        <div>
          <b>{l.workout_name}</b>
          <div className="muted small">
            {when}
            {mins ? ` · ${mins} min` : l.finished_at ? "" : " · not finished"}
          </div>
          {l.logged_by && l.logged_by !== clientId ? <div className="muted small">Logged by you, with {first}</div> : null}
          {warm ? <div className="muted small">{warm}</div> : null}
        </div>
        {l.coach_seen_at ? (
          <span className="chip">Seen</span>
        ) : (
          <form action={markLogSeen}>
            <input type="hidden" name="log_id" value={l.id} />
            <button className="mini pink">Mark as seen</button>
          </form>
        )}
      </div>
      {l.client_note ? <p className="small" style={{ margin: 0 }}>“{l.client_note}”</p> : null}
      <div className="tbl-wrap">
        <table className="table">
          <tbody>
            {[...byEx.entries()].map(([name, e]) => {
              const sets = e.work.length ? e.work : e.warm;
              const wholeAdded = sets.length > 0 && sets.every((s) => s.added);
              const plan = e.planId ? x.plan.get(e.planId) : undefined;
              return (
                <tr key={name}>
                  <td>
                    {name}
                    {wholeAdded ? <span className="muted small"> · added by {first}</span> : null}
                    {plan ? <div className="muted small">Plan {plan}</div> : null}
                  </td>
                  <td className="num">
                    {e.work.length ? e.work.map((s) => setText(s, !wholeAdded)).join(", ") : <span className="muted">No work sets</span>}
                    {e.warm.length ? <div className="muted small">Warm-up {e.warm.map((s) => setText(s, false)).join(", ")}</div> : null}
                  </td>
                  <td>
                    {[...e.warm, ...e.work]
                      .filter((s) => s.video_path && x.signed[s.video_path])
                      .map((s) => (
                        <span key={`${s.set_kind}-${s.set_number}`} className="row" style={{ gap: 4, flexWrap: "nowrap", display: "inline-flex", marginRight: 6 }}>
                          <a className="mini pink" href={x.signed[s.video_path!]} target="_blank" rel="noopener">
                            ▶ Set {s.set_number}
                          </a>
                          {x.comparable.has(s.video_path!) ? (
                            <Link className="mini pink" href={`/coach/clients/${clientId}/compare?v=${encodeURIComponent(s.video_path!)}&log=${l.id}`} title="Side by side with an earlier video of this exercise">
                              ⇆ Compare
                            </Link>
                          ) : null}
                          {x.canKeep ? (
                            <form action={keepSetVideo}>
                              <input type="hidden" name="path" value={s.video_path!} />
                              <input type="hidden" name="keep" value={x.kept.has(s.video_path!) ? "0" : "1"} />
                              <button className={`mini${x.kept.has(s.video_path!) ? " done" : ""}`} title={x.kept.has(s.video_path!) ? "Kept. Tap to let it clear after 8 weeks" : "Keep this video past 8 weeks"}>
                                {x.kept.has(s.video_path!) ? "Kept ✓" : "Keep"}
                              </button>
                            </form>
                          ) : null}
                        </span>
                      ))}
                  </td>
                </tr>
              );
            })}
            {!byEx.size ? (
              <tr>
                <td className="muted">No sets logged</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
