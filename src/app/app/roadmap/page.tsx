import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { todayIn } from "@/lib/nutrition";
import { loadRoadmap } from "@/lib/roadmap-server";
import { daysToGo, fmtWeekday, spanText, targetText, type Milestone, type PhaseSpan } from "@/lib/roadmap";

type Item = { t: "phase"; p: PhaseSpan } | { t: "ms"; m: Milestone };

export default async function RoadmapPage() {
  const { supabase, user, profile } = await requireClientView();
  const today = todayIn(profile.time_zone);
  const rm = await loadRoadmap(supabase, user.id, today);
  if (!rm.on || (!rm.spans.length && !rm.milestones.length)) redirect("/app");

  // Dated milestones sit on the timeline before the first phase that starts after them; the rest go at the end.
  const dated = rm.milestones.filter((m) => m.due_on).sort((a, b) => a.due_on!.localeCompare(b.due_on!));
  const undated = rm.milestones.filter((m) => !m.due_on);
  const items: Item[] = [];
  let i = 0;
  for (const p of rm.spans) {
    while (i < dated.length && dated[i].due_on! < p.starts_on) items.push({ t: "ms", m: dated[i++] });
    items.push({ t: "phase", p });
  }
  while (i < dated.length) items.push({ t: "ms", m: dated[i++] });
  const switches = rm.spans.some((p) => p.state === "next" && p.auto_switch && (p.programme_id || p.nutrition_plan_id || p.checkin_module));

  const msLine = (m: Milestone) => {
    const bits = [m.done_at ? "Done" : m.due_on ? fmtWeekday(m.due_on) : null, !m.done_at && m.due_on ? daysToGo(m.due_on, today) : null, !m.done_at ? targetText(m, rm.latestKg) : null].filter(Boolean);
    return (
      <div className="rm-ms-line">
        <b>{m.title}</b>
        {bits.length ? <small>{bits.join(" · ")}</small> : null}
      </div>
    );
  };

  return (
    <>
      <Link href="/app" className="small">
        ‹ Home
      </Link>
      <span className="eyebrow">Roadmap</span>
      <h1>
        Your plan<span>the bigger picture</span>
      </h1>
      {items.length ? (
        <ol className="rm-tl">
          {items.map((it) =>
            it.t === "phase" ? (
              <li key={it.p.id} className={it.p.state === "next" ? undefined : it.p.state}>
                <span className="rm-dot" />
                <div className="rm-ph">
                  <h3>
                    {it.p.name}
                    {it.p.state === "now" ? <span className="chip pink">Now</span> : null}
                  </h3>
                  <span className="when">
                    {spanText(it.p)}
                    {it.p.state === "now" ? ` · week ${it.p.week}${it.p.weeks ? ` of ${it.p.weeks}` : ""}` : ""}
                  </span>
                  {it.p.state === "now" && it.p.progress != null ? (
                    <div className="rm-bar" aria-hidden>
                      <span className="now">
                        <i style={{ width: `${Math.round(it.p.progress * 100)}%` }} />
                      </span>
                    </div>
                  ) : null}
                  {it.p.note ? <p className="note">{it.p.note}</p> : null}
                  {it.p.kind === "peak" && it.p.state === "now" ? (
                    <Link href="/app/peak" className="small">
                      See your peak week ›
                    </Link>
                  ) : null}
                </div>
              </li>
            ) : (
              <li key={it.m.id} className={`ms${it.m.done_at ? " done past" : ""}`}>
                <span className="rm-dot" />
                {msLine(it.m)}
              </li>
            ),
          )}
        </ol>
      ) : null}
      {undated.length ? (
        <section className="card">
          <h2 style={{ margin: 0 }}>Along the way</h2>
          <div className="stack" style={{ gap: 10 }}>
            {undated.map((m) => (
              <div key={m.id} className={`rm-ms${m.done_at ? " done" : ""}`} style={{ alignItems: "flex-start" }}>
                {msLine(m)}
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {switches ? (
        <div className="card" style={{ padding: 12 }}>
          <span className="small muted">Your training, food and check-in switch over by themselves when each part starts.</span>
        </div>
      ) : null}
    </>
  );
}
