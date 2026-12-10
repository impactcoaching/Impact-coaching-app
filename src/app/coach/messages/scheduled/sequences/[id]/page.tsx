import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { loadScheduleClients } from "@/lib/scheduled-server";
import { niceTime, safeZone, nowIn, STARTS_ON } from "@/lib/scheduled";
import { addStep, addToSequence, deleteSequence, deleteStep, setSequenceOn, stopInSequence, updateSequence, updateStep } from "@/app/actions/scheduled";
import { MemberPicker } from "@/components/MemberPicker";
import { SaveButton } from "@/components/SaveButton";
import { Fold } from "@/components/Fold";

const ERRORS: Record<string, string> = {
  name: "Give it a name.",
  step: "Each message needs a day (0 to 365), a time and some words.",
  save: "That didn't save. Try again.",
};

type Step = { id: string; day_offset: number; send_time: string; body: string; email: boolean };

/** Which day of the sequence a client is on today (Day 0 = the day it started), in their own time. */
function dayOf(startedAt: string, tz: string | null) {
  const z = safeZone(tz);
  const start = new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(startedAt));
  const today = nowIn(z).date;
  return Math.round((+new Date(today + "T12:00:00Z") - +new Date(start + "T12:00:00Z")) / 86_400_000);
}

function StepFields({ s }: { s?: Step }) {
  return (
    <>
      <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
        <label className="field" style={{ width: 90 }}>
          Day
          <input className="ctl" type="number" name="day_offset" min={0} max={365} required defaultValue={s?.day_offset ?? ""} inputMode="numeric" />
        </label>
        <label className="field" style={{ width: 130 }}>
          Time (theirs)
          <input className="ctl" type="time" name="send_time" required defaultValue={s?.send_time.slice(0, 5) ?? "07:00"} />
        </label>
      </div>
      <label className="field">
        Message
        <textarea className="ctl" name="body" rows={3} maxLength={4000} required defaultValue={s?.body ?? ""} placeholder="How's it going, {first name}?" />
      </label>
      <label className="row small" style={{ gap: 8, flexWrap: "nowrap" }}>
        <input type="checkbox" name="email" defaultChecked={s?.email ?? false} style={{ width: 18, height: 18, accentColor: "var(--pink)" }} />
        Email it to them too
      </label>
    </>
  );
}

/** One sequence: its name, when it starts, its messages, and who's in it. */
export default async function CoachSequence({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const { supabase } = await requireCoach();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [{ data: q }, { data: steps }, { data: enrolled }, clients] = await Promise.all([
    supabase.from("message_sequences").select("id, name, starts_on, active").eq("id", id).maybeSingle(),
    supabase.from("sequence_steps").select("id, day_offset, send_time, body, email").eq("sequence_id", id).order("day_offset").order("send_time"),
    supabase.from("sequence_enrolments").select("id, client_id, started_at, stopped_at").eq("sequence_id", id).is("stopped_at", null).order("started_at", { ascending: false }),
    loadScheduleClients(supabase),
  ]);
  if (!q) notFound();
  const list = (steps ?? []) as Step[];
  const byId = new Map(clients.map((c) => [c.id, c]));
  const inIt = (enrolled ?? []).filter((e) => byId.has(e.client_id));
  const lastDay = list.length ? list[list.length - 1].day_offset : 0;
  const notIn = clients.filter((c) => !inIt.some((e) => e.client_id === c.id));

  return (
    <>
      <Link href="/coach/messages/scheduled/sequences" className="small">
        ‹ Sequences
      </Link>
      <h1>
        {q.name}
        <span>{q.active ? "on" : "off"}</span>
      </h1>
      {sp.err ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.err] ?? ERRORS.save}</p> : null}

      <div className="card row" style={{ justifyContent: "space-between" }}>
        <span className="small">
          {q.active ? "On. New clients join it by themselves." : "Off. Nothing is sent until you turn it on."}
          {q.starts_on === "manual" ? " Add clients below." : ""}
        </span>
        <form action={setSequenceOn}>
          <input type="hidden" name="id" value={q.id} />
          <input type="hidden" name="active" value={q.active ? "0" : "1"} />
          <button className={q.active ? "btn small" : "btn small primary"} disabled={!q.active && !list.length}>
            {q.active ? "Turn off" : "Turn on"}
          </button>
        </form>
      </div>

      <div className="card stack" style={{ gap: 10 }}>
        <b className="small muted">Messages · sent at each client&apos;s own time</b>
        {!list.length ? <p className="muted small" style={{ margin: 0 }}>No messages yet. Day 0 is the day it starts.</p> : null}
        {list.map((s) => (
          <Fold key={s.id} id={`step-${s.id}`} title={`Day ${s.day_offset} · ${niceTime(s.send_time)}`} sum={s.body.length > 60 ? s.body.slice(0, 60) + "…" : s.body}>
            <form action={updateStep} className="stack" style={{ gap: 10 }}>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="sequence_id" value={q.id} />
              <StepFields s={s} />
              <SaveButton label="Save" />
            </form>
            <form action={deleteStep} style={{ marginTop: 8 }}>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="sequence_id" value={q.id} />
              <button className="link small" style={{ color: "var(--muted)" }}>
                Delete this message
              </button>
            </form>
          </Fold>
        ))}
        <Fold id={`add-step-${q.id}`} title="+ Add a message" open={!list.length}>
          <form action={addStep} className="stack" style={{ gap: 10 }}>
            <input type="hidden" name="sequence_id" value={q.id} />
            <StepFields />
            <p className="small muted" style={{ margin: 0 }}>
              Write <b>{"{first name}"}</b> to drop their name in.
            </p>
            <button className="btn primary">Add</button>
          </form>
        </Fold>
      </div>

      <div className="card stack" style={{ gap: 8 }}>
        <b className="small muted">In it now · {inIt.length}</b>
        {!inIt.length ? <p className="muted small" style={{ margin: 0 }}>No one yet.</p> : null}
        {inIt.map((e) => {
          const c = byId.get(e.client_id)!;
          const d = dayOf(e.started_at, c.tz);
          const next = list.find((s) => s.day_offset > d);
          return (
            <div key={e.id} className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
              <span>
                <b>{c.name}</b>
                <span className="small muted">
                  {" "}
                  · Day {d}
                  {next ? ` · next Day ${next.day_offset}` : d > lastDay ? " · done" : ""}
                </span>
              </span>
              <form action={stopInSequence}>
                <input type="hidden" name="id" value={e.id} />
                <input type="hidden" name="sequence_id" value={q.id} />
                <button className="btn small" style={{ color: "var(--muted)" }}>
                  Stop
                </button>
              </form>
            </div>
          );
        })}
        {notIn.length ? (
          <Fold id={`add-people-${q.id}`} title="+ Add clients" sum="Their Day 0 is today">
            <form action={addToSequence} className="stack" style={{ gap: 10 }}>
              <input type="hidden" name="sequence_id" value={q.id} />
              <MemberPicker clients={notIn} />
              <button className="btn primary">Start it for them</button>
            </form>
          </Fold>
        ) : null}
      </div>

      <Fold id={`seq-settings-${q.id}`} title="Name and start">
        <form action={updateSequence} className="stack" style={{ gap: 12 }}>
          <input type="hidden" name="id" value={q.id} />
          <label className="field">
            Name
            <input className="ctl" name="name" maxLength={60} required defaultValue={q.name} />
          </label>
          <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>Starts when</legend>
            <div className="choices tight">
              {STARTS_ON.map((s) => (
                <label key={s.value} className="choice">
                  <input type="radio" name="starts_on" value={s.value} defaultChecked={q.starts_on === s.value} />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
          <SaveButton label="Save" />
        </form>
        <form action={deleteSequence} style={{ marginTop: 12 }}>
          <input type="hidden" name="id" value={q.id} />
          <button className="link small" style={{ color: "var(--muted)" }}>
            Delete this sequence
          </button>
        </form>
      </Fold>
    </>
  );
}
