import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadCoachInbox } from "@/lib/messages-server";
import { loadScheduleClients, loadScheduled, recipients, type Scheduled } from "@/lib/scheduled-server";
import { niceDate, niceTime, SCHEDULE_ERRORS as ERRORS } from "@/lib/scheduled";
import { cancelScheduled, scheduleMessage, sendScheduledNow } from "@/app/actions/scheduled";
import { MessagesTabs, ScheduledTabs } from "@/components/MessagesTabs";
import { ScheduleForm } from "@/components/scheduled/ScheduleForm";
import { Fold } from "@/components/Fold";


const when = (s: Scheduled) => `${niceDate(s.send_on)} · ${niceTime(s.send_time)} ${s.zone ? "your time" : "their time"}`;

/** One-off scheduled messages: what's waiting, what's gone, and a new one. */
export default async function CoachScheduled({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { supabase, user } = await requireCoach();
  const sp = await searchParams;
  const [{ clientTotal, groupTotal, total, groups }, clients, { ready, waiting, sent }] = await Promise.all([
    loadCoachInbox(supabase, user.id),
    loadScheduleClients(supabase),
    loadScheduled(supabase),
  ]);
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  const groupList = groups.map((g) => ({ id: g.id, name: g.name, members: g.members }));
  return (
    <>
      <span className="eyebrow">Messages</span>
      <h1>
        Messages<span>{total || "no"} unread</span>
      </h1>
      <MessagesTabs active="scheduled" clients={clientTotal} groups={groupTotal} />
      <ScheduledTabs active="one" />
      {!ready ? <p className="alert small" style={{ margin: 0 }}>Run 0087_scheduled_messages.sql in Supabase to turn on scheduled messages.</p> : null}
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.err] ?? ERRORS.save}</p> : null}
      {sp.ok ? <p className="alert ok small" style={{ margin: 0 }}>Scheduled.</p> : null}

      <Fold id="new-scheduled" title="Schedule a message" open={!waiting.length || !!sp.err}>
        <ScheduleForm action={scheduleMessage} clients={clients} groups={groupList} />
      </Fold>

      <div className="card stack" style={{ gap: 0 }}>
        <b className="small muted" style={{ paddingBottom: 6 }}>Waiting · {waiting.length}</b>
        {!waiting.length ? <p className="muted small" style={{ margin: 0 }}>Nothing scheduled.</p> : null}
        {waiting.map((s) => (
          <div key={s.id} className="convo" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 220px" }}>
              <small style={{ color: "var(--pink-hi)", fontWeight: 700 }}>{when(s)}</small>
              <b>{recipients(s, names, groupNames)}</b>
              <small className="muted" style={{ whiteSpace: "pre-line" }}>
                {s.body}
                {s.email ? " · + email" : ""}
              </small>
            </span>
            <span className="row" style={{ gap: 6 }}>
              <Link href={`/coach/messages/scheduled/${s.id}`} className="btn small">
                Edit
              </Link>
              <form action={sendScheduledNow}>
                <input type="hidden" name="id" value={s.id} />
                <button className="btn small">Send now</button>
              </form>
              <form action={cancelScheduled}>
                <input type="hidden" name="id" value={s.id} />
                <button className="btn small" style={{ color: "var(--muted)" }}>
                  Cancel
                </button>
              </form>
            </span>
          </div>
        ))}
      </div>

      {sent.length ? (
        <Fold id="sent-scheduled" title="Sent" sum={`Last ${sent.length}`}>
          {sent.map((s) => (
            <div key={s.id} className="convo">
              <span>
                <small className="muted">{s.sent_at ? new Date(s.sent_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : niceDate(s.send_on)}</small>
                <b>{recipients(s, names, groupNames)}</b>
                <small className="muted">{s.body}</small>
              </span>
            </div>
          ))}
        </Fold>
      ) : null}
    </>
  );
}
