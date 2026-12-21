"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { MemberPicker, type PickClient } from "@/components/MemberPicker";
import { useZoneCookie } from "@/components/tasks/TaskForm";
import { TourLinkButton } from "@/components/TourLinkButton";
import { FIRST_NAME, niceMoment, niceTime, nowIn, safeZone, zonedMoment, zonePlace } from "@/lib/scheduled";

export type ZonedClient = PickClient & { tz: string | null };

type Initial = {
  id?: string;
  to: "clients" | "group";
  client_ids: string[];
  group_id: string | null;
  body: string;
  send_on: string;
  send_time: string;
  mine: boolean;
  email: boolean;
};

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary" disabled={pending}>
      {pending ? "Saving…" : label}
    </button>
  );
}

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** New or edit a one-off scheduled message. */
export function ScheduleForm({
  action,
  clients,
  groups,
  initial,
  label = "Schedule",
}: {
  action: (form: FormData) => void | Promise<void>;
  clients: ZonedClient[];
  groups: { id: string; name: string; members: number }[];
  initial?: Initial;
  label?: string;
}) {
  useZoneCookie();
  const [myZone, setMyZone] = useState("Europe/London");
  const [today, setToday] = useState("");
  useEffect(() => {
    const z = safeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setMyZone(z);
    setToday(nowIn(z).date);
  }, []);

  const [to, setTo] = useState<"clients" | "group">(initial?.to ?? "clients");
  const [picked, setPicked] = useState<string[]>(initial?.client_ids ?? []);
  const [body, setBody] = useState(initial?.body ?? "");
  const [date, setDate] = useState(initial?.send_on ?? "");
  const [time, setTime] = useState(initial?.send_time?.slice(0, 5) ?? "07:00");
  const [mine, setMine] = useState(initial?.mine ?? false);
  const [email, setEmail] = useState(initial?.email ?? false);
  const text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!date && today) setDate(addDays(today, 1));
  }, [date, today]);

  const zoneMode = to === "group" ? "mine" : mine ? "mine" : "their";
  const quick = today
    ? [
        { label: "Tomorrow 7 am", d: addDays(today, 1), t: "07:00" },
        { label: "Monday 7 am", d: addDays(today, ((8 - new Date(today + "T12:00:00Z").getUTCDay()) % 7) || 7), t: "07:00" },
      ]
    : [];

  const insertName = () => {
    const el = text.current;
    if (!el) return setBody((b) => b + FIRST_NAME);
    const s = el.selectionStart ?? body.length;
    const e = el.selectionEnd ?? body.length;
    const next = body.slice(0, s) + FIRST_NAME + body.slice(e);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + FIRST_NAME.length, s + FIRST_NAME.length);
    });
  };

  // When does it land? One line, so the time difference is never a surprise.
  let hint = "";
  if (date && time) {
    if (zoneMode === "mine") {
      const at = zonedMoment(date, time, myZone);
      const others = [...new Set(clients.filter((c) => picked.includes(c.id)).map((c) => safeZone(c.tz)))].filter((z) => z !== myZone);
      hint = `Goes at ${niceTime(time)} your time.` + (to === "clients" && others.length === 1 ? ` That's ${niceMoment(at, others[0])} in ${zonePlace(others[0])}.` : "");
    } else {
      const chosen = clients.filter((c) => picked.includes(c.id));
      if (chosen.length === 1) {
        const z = safeZone(chosen[0].tz);
        const at = zonedMoment(date, time, z);
        hint = `Lands ${niceTime(time)} for ${chosen[0].name.split(" ")[0]} in ${zonePlace(z)}` + (z !== myZone ? ` (${niceMoment(at, myZone)} for you).` : ".");
      } else hint = `Each person gets it at ${niceTime(time)} where they live.`;
    }
  }

  return (
    <form
      action={action}
      className="stack"
      style={{ gap: 14 }}
      onChange={(e) => {
        const f = e.currentTarget;
        setPicked(new FormData(f).getAll("member").map(String));
      }}
    >
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="to" value={to} />
      <div className="stack" style={{ gap: 6 }}>
        <b className="small">To</b>
        <div className="seg" role="group" aria-label="Send to">
          <button type="button" className={to === "clients" ? "on" : undefined} aria-pressed={to === "clients"} onClick={() => setTo("clients")}>
            Clients
          </button>
          <button type="button" className={to === "group" ? "on" : undefined} aria-pressed={to === "group"} onClick={() => setTo("group")}>
            A group chat
          </button>
        </div>
        {to === "clients" ? (
          <>
            <MemberPicker clients={clients} initial={initial?.client_ids ?? []} />
            <span className="small muted">Each person gets their own copy in their chat with you.</span>
          </>
        ) : groups.length ? (
          <select name="group_id" className="ctl" defaultValue={initial?.group_id ?? groups[0].id}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.members})
              </option>
            ))}
          </select>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>No group chats yet. Make one on Groups.</p>
        )}
      </div>

      <label className="stack" style={{ gap: 4 }}>
        <span className="row" style={{ justifyContent: "space-between" }}>
          <b className="small">Message</b>
          <span className="row" style={{ gap: 6 }}>
            <button type="button" className="btn small" onClick={insertName}>
              + first name
            </button>
            <TourLinkButton className="btn small" onInsert={(t) => setBody((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n${t}` : t))} />
          </span>
        </span>
        <textarea ref={text} className="ctl" name="body" rows={4} maxLength={4000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Morning {first name}! Big leg day today…" />
      </label>

      <div className="stack" style={{ gap: 6 }}>
        <b className="small">When</b>
        {quick.length ? (
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                className="btn small"
                aria-pressed={date === q.d && time === q.t}
                onClick={() => {
                  setDate(q.d);
                  setTime(q.t);
                }}
              >
                {q.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input type="date" className="ctl" name="send_on" required value={date} min={initial?.id ? undefined : today || undefined} onChange={(e) => setDate(e.target.value)} aria-label="Date" style={{ flex: 1 }} />
          <input type="time" className="ctl" name="send_time" required value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" style={{ width: 130 }} />
        </div>
        {to === "clients" ? (
          <div className="seg" role="group" aria-label="Whose time">
            <button type="button" className={!mine ? "on" : undefined} aria-pressed={!mine} onClick={() => setMine(false)}>
              Their time
            </button>
            <button type="button" className={mine ? "on" : undefined} aria-pressed={mine} onClick={() => setMine(true)}>
              My time
            </button>
          </div>
        ) : null}
        <input type="hidden" name="zone" value={zoneMode} />
        {hint ? <span className="small muted">{hint}</span> : null}
      </div>

      {to === "clients" ? (
        <label className="row small" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input type="checkbox" name="email" checked={email} onChange={(e) => setEmail(e.target.checked)} style={{ width: 18, height: 18, accentColor: "var(--pink)" }} />
          Email it to them too
        </label>
      ) : null}

      <Submit label={label} />
    </form>
  );
}
