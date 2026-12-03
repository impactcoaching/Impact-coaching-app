"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { addDays, REPEATS, type Task } from "@/lib/tasks-shared";

const TZ_COOKIE = "ic-tz";

/** Remember this device's time zone so "today" on the Tasks screens is the coach's own today. */
export function useZoneCookie() {
  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && !document.cookie.includes(`${TZ_COOKIE}=${encodeURIComponent(tz)}`)) {
        document.cookie = `${TZ_COOKIE}=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
      }
    } catch {}
  }, []);
}

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary small" disabled={pending} aria-busy={pending}>
      {pending ? "Saving…" : label}
    </button>
  );
}

/** Add or edit a task. Pass clients to offer "About a client", or clientId to fix it to one. */
export function TaskForm({
  action,
  back,
  today,
  clients,
  clientId,
  task,
  label = "Add",
  onDelete,
}: {
  action: (f: FormData) => Promise<void>;
  back: string;
  today: string;
  clients?: { id: string; name: string }[];
  clientId?: string;
  task?: Task;
  label?: string;
  onDelete?: (f: FormData) => Promise<void>;
}) {
  useZoneCookie();
  const [due, setDue] = useState(task?.due_on ?? "");
  const [repeat, setRepeat] = useState<string>(task?.repeat ?? "none");
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 Sun .. 6 Sat
  const friday = addDays(today, wd <= 4 ? 5 - wd : 12 - wd);
  const quick = [
    { label: "Today", v: today },
    { label: "Tomorrow", v: addDays(today, 1) },
    { label: "Friday", v: friday },
    { label: "Next week", v: addDays(today, 7) },
    { label: "No date", v: "" },
  ];
  return (
    <form action={action} className="task-form">
      <input type="hidden" name="back" value={back} />
      {task ? <input type="hidden" name="id" value={task.id} /> : null}
      {clientId ? <input type="hidden" name="client_id" value={clientId} /> : null}
      <div className="task-form-top">
        <input className="ctl" name="title" required maxLength={200} defaultValue={task?.title} placeholder={clientId ? "e.g. Check peak week numbers on Friday" : "e.g. Review Sam's peak week"} aria-label="Task" />
        <Submit label={label} />
      </div>
      <div className="row" style={{ gap: 6 }}>
        {quick.map((q) => (
          <button key={q.label} type="button" className={`chip${due === q.v ? " pink" : ""}`} onClick={() => setDue(q.v)}>
            {q.label}
          </button>
        ))}
        <input className="ctl task-date" type="date" name="due_on" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
      </div>
      <div className="row" style={{ gap: 8 }}>
        {clients ? (
          <select className="ctl task-sel" name="client_id" defaultValue={task?.client_id ?? ""} aria-label="About a client">
            <option value="">Not about a client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
        <select className="ctl task-sel" name="repeat" value={due ? repeat : "none"} onChange={(e) => setRepeat(e.target.value)} disabled={!due} aria-label="Repeat">
          {REPEATS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <details className="task-note" open={Boolean(task?.note)}>
        <summary className="small">Add a note</summary>
        <textarea className="ctl" name="note" maxLength={2000} defaultValue={task?.note ?? ""} rows={2} aria-label="Note" />
      </details>
      {task && onDelete ? (
        <button formAction={onDelete} formNoValidate className="link small danger" style={{ alignSelf: "flex-start" }}>
          Delete task
        </button>
      ) : null}
    </form>
  );
}
