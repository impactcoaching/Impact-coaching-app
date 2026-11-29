"use client";

import { useState, useTransition } from "react";
import { addPrepTask, deletePrepTask, togglePrepTask } from "@/app/actions/stage";
import type { PrepTask } from "@/lib/stage";

/** The show checklist. Clients tick items and add their own; coach=true adds weeks-out and lets Adam remove any item. */
export function PrepChecklist({ clientId, tasks, weeksOut, readOnly, coach }: { clientId: string; tasks: PrepTask[]; weeksOut: number | null; readOnly?: boolean; coach?: boolean }) {
  const [busy, start] = useTransition();
  const [title, setTitle] = useState("");
  const [wk, setWk] = useState("");
  const [error, setError] = useState<string | null>(null);
  const done = tasks.filter((t) => t.done_at).length;

  function add() {
    if (!title.trim()) return;
    setError(null);
    start(async () => {
      const r = await addPrepTask({ client_id: clientId, title, weeks_out: coach ? wk : null });
      if (r.error) setError(r.error);
      else {
        setTitle("");
        setWk("");
      }
    });
  }

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>Show checklist</h2>
        <span className="muted small num">
          {done} of {tasks.length} done
        </span>
      </div>
      {tasks.length ? (
        <div className="mbar-track">
          <i style={{ width: `${(done / tasks.length) * 100}%` }} />
        </div>
      ) : null}
      <div>
        {tasks.map((t) => {
          const late = !t.done_at && t.weeks_out != null && weeksOut != null && t.weeks_out >= weeksOut;
          const canDelete = coach || t.source === "client";
          return (
            <div key={t.id} className={`st-task${t.done_at ? " done" : ""}`}>
              <input
                type="checkbox"
                aria-label={t.title}
                checked={!!t.done_at}
                disabled={busy || readOnly}
                onChange={(e) => start(async () => void (await togglePrepTask(t.id, e.target.checked)))}
              />
              <span>
                <b>{t.title}</b>
                {t.detail ? <small>{t.detail}</small> : null}
                {canDelete && !readOnly ? (
                  <button type="button" className="link small" style={{ color: "var(--muted)" }} onClick={() => start(async () => void (await deletePrepTask(t.id)))}>
                    Remove
                  </button>
                ) : null}
              </span>
              <span className={`st-due${late ? " late" : ""}`}>{t.done_at ? "Done" : late ? "Due now" : t.weeks_out != null ? `${t.weeks_out} wks out` : ""}</span>
            </div>
          );
        })}
      </div>
      {readOnly ? null : (
        <div className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label className="field" style={{ flex: "1 1 180px" }}>
            <span className="small">{coach ? "Add an item" : "Add your own"}</span>
            <input className="ctl" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={coach ? "e.g. Book posing class" : "e.g. Buy a robe for backstage"} />
          </label>
          {coach ? (
            <label className="field" style={{ flex: "0 0 96px" }}>
              <span className="small">Weeks out</span>
              <input className="ctl" value={wk} inputMode="numeric" onChange={(e) => setWk(e.target.value.replace(/\D/g, "").slice(0, 2))} />
            </label>
          ) : null}
          <button type="button" className="btn" disabled={busy || !title.trim()} onClick={add}>
            Add
          </button>
        </div>
      )}
      {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
    </section>
  );
}
