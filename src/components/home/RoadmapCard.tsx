import Link from "next/link";
import { fmtWeekday, kindLabel, targetText, weeksText, type Milestone, type PhaseSpan } from "@/lib/roadmap";

/** Short names under the bar, so four or five phases fit on a phone. */
const SHORT: Record<string, string> = { offseason: "Off-season", peak: "Peak", reverse: "Reverse", diet_break: "Break", maintenance: "Maint.", build: "Build" };
const shortName = (p: PhaseSpan) => (p.name === kindLabel(p.kind) ? SHORT[p.kind] ?? p.name : p.name);

/** Home: where they are on their roadmap, what's next, and the next milestone. Only shown when Adam turns it on. */
export function RoadmapCard({ spans, milestones, latestKg }: { spans: PhaseSpan[]; milestones: Milestone[]; latestKg: number | null }) {
  const nowIdx = spans.findIndex((p) => p.state === "now");
  const cur = nowIdx >= 0 ? spans[nowIdx] : null;
  const next = spans.find((p) => p.state === "next") ?? null;
  // A window of up to 5 phases around now, so the bar stays readable.
  const from = Math.max(0, Math.min((nowIdx >= 0 ? nowIdx : spans.findIndex((p) => p.state === "next")) - 1, spans.length - 5));
  const shown = spans.slice(from, from + 5);
  const ms = milestones.find((m) => !m.done_at) ?? null;
  const msSub = ms ? targetText(ms, latestKg) ?? (ms.due_on ? fmtWeekday(ms.due_on) : null) : null;
  return (
    <Link href="/app/roadmap" className="card rm-card">
      <span className="eyebrow">Your roadmap</span>
      <h2>{cur ? cur.name : next ? `${next.name} next` : "All done"}</h2>
      {cur ? (
        <span className="small muted">
          Week {cur.week}
          {cur.weeks ? ` of ${cur.weeks}` : ""}
          {cur.ends_on ? ` · until ${fmtWeekday(cur.ends_on)}` : ""}
        </span>
      ) : next ? (
        <span className="small muted">Starts {fmtWeekday(next.starts_on)}</span>
      ) : null}
      <div className="rm-bar" aria-hidden>
        {shown.map((p) => (
          <span key={p.id} className={p.state === "next" ? "" : p.state}>
            {p.state === "now" ? <i style={{ width: `${Math.round((p.progress ?? 0.05) * 100)}%` }} /> : null}
          </span>
        ))}
      </div>
      <div className="rm-bar-labels" aria-hidden>
        {shown.map((p) => (
          <span key={p.id} className={p.state === "now" ? "now" : undefined}>
            {shortName(p)}
          </span>
        ))}
      </div>
      {(cur && next) || ms ? (
        <div className="rm-next">
          {cur && next ? (
            <span>
              <span className="muted">Next:</span> <b>{next.name}</b> from {fmtWeekday(next.starts_on)}
              {next.weeks ? ` (${weeksText(next.weeks)})` : ""}
            </span>
          ) : null}
          {ms ? (
            <span className="rm-ms">
              {ms.title}
              {msSub ? <span className="muted"> · {msSub.replace(/^Now /, "now ")}</span> : null}
            </span>
          ) : null}
        </div>
      ) : null}
      <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
        See the full plan ›
      </span>
    </Link>
  );
}
