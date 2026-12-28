import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { ClientsTabs } from "@/components/leads/ClientsTabs";
import { isOpen, LEAD_COLS, leadDate, sourceLabel, stageLabel, type Lead } from "@/lib/leads";

function meta(l: Lead, today: string) {
  const bits: string[] = [sourceLabel(l.source)];
  if (!isOpen(l.stage)) bits.push(`${l.stage} ${leadDate(l.stage_on, today)}`);
  else if (l.next_on && l.next_on > today) bits.push(`${l.last_on ? "next" : "first"} follow-up ${leadDate(l.next_on, today, true)}`);
  else {
    bits.push(l.last_on ? `last followed up ${leadDate(l.last_on, today)}` : "not followed up yet");
    if (l.next_on && l.next_on < today) bits.push(`due ${leadDate(l.next_on, today)}`);
  }
  return bits.join(" · ");
}

function LeadCard({ l, today, due }: { l: Lead; today: string; due?: boolean }) {
  return (
    <Link href={`/coach/leads/${l.id}`} className={`card lead${due ? " due" : ""}`}>
      <span className="lead-top">
        <b>{l.name}</b>
        <span className={`chip${due ? " pink" : ""}`}>{stageLabel(l, today)}</span>
      </span>
      {l.wants ? <span className="lead-wants">{l.wants}</span> : null}
      <span className="small muted">{meta(l, today)}</span>
    </Link>
  );
}

/** Leads: who needs a follow-up today, then who's coming up. Won and lost are folded away. */
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireCoach();
  const today = await coachToday(profile.time_zone);
  const { data, error } = await supabase.from("leads").select(LEAD_COLS).order("next_on", { ascending: true, nullsFirst: true }).order("created_at");
  const leads = (data ?? []) as Lead[];
  const open = leads.filter((l) => isOpen(l.stage));
  const due = open.filter((l) => !l.next_on || l.next_on <= today);
  const soon = open.filter((l) => l.next_on && l.next_on > today);
  const closed = (stage: "won" | "lost") => leads.filter((l) => l.stage === stage).sort((a, b) => b.stage_on.localeCompare(a.stage_on));
  return (
    <>
      <ClientsTabs active="leads" />
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <h1>
          Leads<span>{leadDate(today, today, true)}</span>
        </h1>
        {error ? null : (
          <Link href="/coach/leads/new" className="btn primary">
            + Add a lead
          </Link>
        )}
      </div>
      {error ? <p className="alert" style={{ margin: 0 }}>Run 0096_leads.sql in Supabase to switch leads on.</p> : null}
      {sp.deleted ? <p className="alert ok small" role="status" style={{ margin: 0 }}>Lead deleted.</p> : null}
      {!error && !leads.length ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>No leads yet. Add the next person who messages you about coaching.</p>
        </div>
      ) : null}
      {open.length ? (
        <section className="lead-group">
          <h2>
            Follow up today <span className="muted small">{due.length}</span>
          </h2>
          {due.length ? due.map((l) => <LeadCard key={l.id} l={l} today={today} due />) : <p className="small muted" style={{ margin: 0 }}>All caught up.</p>}
        </section>
      ) : null}
      {soon.length ? (
        <section className="lead-group">
          <h2>
            Coming up <span className="muted small">{soon.length}</span>
          </h2>
          {soon.map((l) => (
            <LeadCard key={l.id} l={l} today={today} />
          ))}
        </section>
      ) : null}
      {(["won", "lost"] as const).map((stage) => {
        const list = closed(stage);
        return list.length ? (
          <details key={stage} className="card fold">
            <summary>
              <h2>{stage === "won" ? "Won" : "Lost"}</h2>
              <span className="sum">{list.length}</span>
            </summary>
            <div className="fold-body">
              {list.map((l) => (
                <LeadCard key={l.id} l={l} today={today} />
              ))}
            </div>
          </details>
        ) : null;
      })}
    </>
  );
}
