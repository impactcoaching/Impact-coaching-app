import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { coachToday } from "@/lib/tasks";
import { addLeadNote, deleteLead, deleteLeadNote, followedUp, setLeadStage } from "@/app/actions/leads";
import { LeadForm } from "@/components/leads/LeadForm";
import { PendingButton, SaveThenGo } from "@/components/leads/LeadButtons";
import { DEFAULT_REMIND, daysAgo, isOpen, LEAD_COLS, LEAD_STAGES, leadDate, LOST_MONTHS, messageLink, monthsBefore, REMIND_IN, sourceLabel, type Lead, type LeadNote } from "@/lib/leads";

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, profile } = await requireCoach();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [today, { data }, { data: noteRows }] = await Promise.all([
    coachToday(profile.time_zone),
    supabase.from("leads").select(LEAD_COLS).eq("id", id).maybeSingle(),
    supabase.from("lead_notes").select("id, noted_on, body").eq("lead_id", id).order("noted_on", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  if (!data) notFound();
  const lead = data as Lead;
  const notes = (noteRows ?? []) as LeadNote[];
  const open = isOpen(lead.stage);
  const due = open && (!lead.next_on || lead.next_on <= today);
  const link = messageLink(lead.contact);
  const message = link ? (
    <a href={link} target={link.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="btn block lead-msg">
      Message {lead.contact}
    </a>
  ) : null;
  return (
    <>
      <Link href="/coach/leads" className="small">
        ← All leads
      </Link>
      <div>
        <h1 style={{ overflowWrap: "anywhere" }}>{lead.name}</h1>
        <span className="muted">{lead.source === "other" ? "Found you another way" : lead.source === "referral" ? "Came from a referral" : `Found you on ${lead.source === "website" ? "your website" : sourceLabel(lead.source)}`}</span>
      </div>
      {sp.error ? <p className="alert error small" role="alert" style={{ margin: 0 }}>That didn&apos;t save. Please try again.</p> : null}
      {/* One small form per choice: a name and value on the button itself don't reach a server action. */}
      <div className="lead-picks stages" role="group" aria-label="Stage">
        {LEAD_STAGES.map((s) => (
          <form key={s.value} action={setLeadStage}>
            <input type="hidden" name="id" value={lead.id} />
            <input type="hidden" name="stage" value={s.value} />
            <PendingButton aria-pressed={lead.stage === s.value}>{s.label}</PendingButton>
          </form>
        ))}
      </div>
      {lead.wants ? (
        <section className="card" style={{ gap: 4 }}>
          <span className="small muted">What they want</span>
          <b style={{ fontSize: 16, fontWeight: 600, overflowWrap: "anywhere" }}>{lead.wants}</b>
        </section>
      ) : null}
      {open ? (
        <section className={`card${due ? " lead due" : ""}`}>
          <h2>{due ? "Follow up today" : `Next follow-up ${leadDate(lead.next_on!, today, true)}`}</h2>
          <span className="muted small">{lead.last_on ? `Last followed up ${leadDate(lead.last_on, today, true)}, ${daysAgo(lead.last_on, today)}` : "Not followed up yet"}</span>
          {message}
          <SaveThenGo action={followedUp} fields={{ id: lead.id, days: DEFAULT_REMIND }} to="/coach/leads" className="btn primary block">
            Done, remind me in a week
          </SaveThenGo>
          <div className="lead-picks">
            {REMIND_IN.filter((r) => r.days !== DEFAULT_REMIND).map((r) => (
              <SaveThenGo key={r.days} action={followedUp} fields={{ id: lead.id, days: r.days }} to="/coach/leads">
                Done, {r.label}
              </SaveThenGo>
            ))}
          </div>
        </section>
      ) : (
        <section className="card">
          <h2>{lead.stage === "won" ? `Won ${leadDate(lead.stage_on, today)}` : `Lost ${leadDate(lead.stage_on, today)}`}</h2>
          {lead.stage === "won" ? (
            <Link href="/coach/clients/onboard" className="btn primary block">
              Onboard as a client
            </Link>
          ) : LOST_MONTHS === null ? null : (
            <span className="muted small">Deleted for good on {leadDate(monthsBefore(lead.stage_on, -LOST_MONTHS), today)}, unless you move them back.</span>
          )}
          {message}
        </section>
      )}
      <section className="card">
        <h2>Notes</h2>
        {/* Keyed on the newest note, so the box empties once one is saved. */}
        <form key={notes[0]?.id ?? "none"} action={addLeadNote} className="lead-note-form">
          <input type="hidden" name="id" value={lead.id} />
          <textarea className="ctl" name="body" required maxLength={1000} rows={2} placeholder="e.g. Sent prices" aria-label="New note" />
          <PendingButton className="btn">Add note</PendingButton>
        </form>
        {notes.map((n) => (
          <div key={n.id} className="lead-note">
            <span className="small muted">{leadDate(n.noted_on, today)}</span>
            <span>{n.body}</span>
            <form action={deleteLeadNote}>
              <input type="hidden" name="id" value={lead.id} />
              <input type="hidden" name="note" value={n.id} />
              <PendingButton className="lead-x" aria-label={`Delete note: ${n.body.slice(0, 40)}`}>
                ×
              </PendingButton>
            </form>
          </div>
        ))}
      </section>
      <details className="card fold">
        <summary>
          <h2>Edit details</h2>
          <span className="sum" />
        </summary>
        <div className="fold-body">
          <LeadForm key={JSON.stringify(lead)} lead={lead} />
        </div>
      </details>
      <details className="lead-delete">
        <summary>Delete this lead</summary>
        <div className="row" style={{ justifyContent: "center", gap: 10 }}>
          <span className="small muted">Deletes them and their notes for good.</span>
          <SaveThenGo action={deleteLead} fields={{ id: lead.id }} to="/coach/leads?deleted=1" className="btn danger small">
            Yes, delete
          </SaveThenGo>
        </div>
      </details>
    </>
  );
}
