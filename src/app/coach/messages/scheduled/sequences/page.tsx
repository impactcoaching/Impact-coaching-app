import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadCoachInbox } from "@/lib/messages-server";
import { startsOnShort, STARTS_ON } from "@/lib/scheduled";
import { createSequence } from "@/app/actions/scheduled";
import { MessagesTabs, ScheduledTabs } from "@/components/MessagesTabs";
import { Fold } from "@/components/Fold";

const ERRORS: Record<string, string> = { name: "Give it a name.", save: "That didn't save. If it keeps happening, run 0087_scheduled_messages.sql in Supabase." };

/** The coach's sequences: their own steps, words and timing. */
export default async function CoachSequences({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { supabase, user } = await requireCoach();
  const sp = await searchParams;
  const [{ clientTotal, groupTotal, total }, seqs, steps, people] = await Promise.all([
    loadCoachInbox(supabase, user.id),
    supabase.from("message_sequences").select("id, name, starts_on, active").order("created_at"),
    supabase.from("sequence_steps").select("sequence_id").limit(5000),
    supabase.from("sequence_enrolments").select("sequence_id").is("stopped_at", null).limit(5000),
  ]);
  const count = (rows: { sequence_id: string }[] | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.sequence_id, (m.get(r.sequence_id) ?? 0) + 1);
    return m;
  };
  const nSteps = count(steps.data);
  const nPeople = count(people.data);
  const list = seqs.data ?? [];
  return (
    <>
      <span className="eyebrow">Messages</span>
      <h1>
        Messages<span>{total || "no"} unread</span>
      </h1>
      <MessagesTabs active="scheduled" clients={clientTotal} groups={groupTotal} />
      <ScheduledTabs active="sequences" />
      {seqs.error ? <p className="alert small" style={{ margin: 0 }}>Run 0087_scheduled_messages.sql in Supabase to turn on sequences.</p> : null}
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.err] ?? ERRORS.save}</p> : null}

      <div className="card">
        {!list.length ? <p className="muted small" style={{ margin: 0 }}>No sequences yet. A sequence sends your messages on set days, e.g. Day 3: &ldquo;How&apos;s it going?&rdquo;</p> : null}
        {list.map((q) => (
          <Link key={q.id} href={`/coach/messages/scheduled/sequences/${q.id}`} className="convo">
            <span>
              <b>{q.name}</b>
              <small className="muted">
                {nSteps.get(q.id) ?? 0} message{nSteps.get(q.id) === 1 ? "" : "s"} · {startsOnShort(q.starts_on)} · {nPeople.get(q.id) ?? 0} in it
              </small>
            </span>
            <span className={q.active ? "chip pink" : "chip"}>{q.active ? "On" : "Off"}</span>
          </Link>
        ))}
      </div>

      <Fold id="new-sequence" title="New sequence" open={!list.length && !seqs.error}>
        <form action={createSequence} className="stack" style={{ gap: 12 }}>
          <label className="field">
            Name
            <input className="ctl" name="name" maxLength={60} required placeholder="e.g. New client welcome" />
          </label>
          <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>Starts when</legend>
            <div className="choices tight">
              {STARTS_ON.map((s, i) => (
                <label key={s.value} className="choice">
                  <input type="radio" name="starts_on" value={s.value} defaultChecked={i === 0} />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
          <button className="btn primary">Make sequence</button>
        </form>
        <form action={createSequence} style={{ marginTop: 10 }}>
          <input type="hidden" name="starter" value="1" />
          <button className="btn small">Or start from a welcome example</button>
        </form>
      </Fold>
    </>
  );
}
