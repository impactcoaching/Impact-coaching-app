"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteCardioLog, logCardio, updateCardioLog } from "@/app/actions/cardio";
import { CARDIO_KINDS, sessionMinutes, type CardioLog, type CardioSession } from "@/lib/cardio";
import { classTypeLabel } from "@/lib/classes";
import { NumField } from "@/components/NumField";
import { Sheet } from "@/components/home/Sheet";

type Draft = { sessionId: string; kind: string; minutes: number | null; effort: string; hr: number | null; km: number | null };

/**
 * Cardio and classes for one day on the client's History page.
 * Add cardio to any day up to today (a day they forgot), or Edit / Remove what's there.
 */
export function DayCardio({
  date,
  label,
  logs,
  openSessions,
  readOnly,
}: {
  date: string;
  /** "today", "yesterday" or "Mon 7 Dec", for the sheet title. */
  label: string;
  logs: CardioLog[];
  /** Set sessions not yet logged in this day's week, so a missed one can still be ticked off. */
  openSessions: CardioSession[];
  readOnly: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"new" | CardioLog | null>(null);
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  const weekday = ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

  const openNew = () => {
    const s = openSessions.find((x) => x.day === weekday);
    setD({ sessionId: s?.id ?? "", kind: s?.kind ?? "Outdoor walk", minutes: s ? sessionMinutes(s) : null, effort: "", hr: null, km: null });
    setErr("");
    setOpen("new");
  };
  const openEdit = (l: CardioLog) => {
    setD({ sessionId: l.session_id ?? "", kind: l.kind, minutes: l.minutes, effort: l.effort ? String(l.effort) : "", hr: l.avg_hr, km: l.distance_km != null ? Number(l.distance_km) : null });
    setErr("");
    setSure(false);
    setOpen(l);
  };
  const close = () => setOpen(null);

  const pickSession = (id: string) => {
    if (!d) return;
    const s = openSessions.find((x) => x.id === id);
    setD({ ...d, sessionId: id, kind: s ? s.kind : d.kind, minutes: s && d.minutes == null ? sessionMinutes(s) : d.minutes });
  };

  const save = () => {
    if (!d || !open) return;
    if (!d.minutes || d.minutes < 1 || d.minutes > 600) return setErr("Add your minutes (1 to 600).");
    const fd = new FormData();
    fd.set("log_date", date);
    fd.set("kind", d.kind);
    fd.set("minutes", String(d.minutes));
    fd.set("effort", d.effort);
    fd.set("avg_hr", d.hr != null ? String(d.hr) : "");
    fd.set("distance_km", d.km != null ? String(d.km) : "");
    fd.set("note", open === "new" ? "" : (open.note ?? ""));
    start(async () => {
      let r;
      if (open === "new") {
        fd.set("session_id", d.sessionId);
        r = await logCardio(null, fd);
      } else {
        fd.set("id", open.id);
        r = await updateCardioLog(null, fd);
      }
      if (r?.error) return setErr(r.error);
      setOpen(null);
      router.refresh();
    });
  };

  const remove = () => {
    if (!open || open === "new") return;
    const fd = new FormData();
    fd.set("id", open.id);
    start(async () => {
      await deleteCardioLog(fd);
      setOpen(null);
      router.refresh();
    });
  };

  const linked = open && open !== "new" ? open.session_id : d?.sessionId;

  return (
    <>
      {logs.length ? (
        logs.map((l) => (
          <div key={l.id} className="dl-item">
            <span>
              {l.kind}
              {l.class_type ? <span className="muted"> · {classTypeLabel(l.class_type)} class</span> : null}
              {!readOnly && !l.class_type ? (
                <button type="button" className="link small hist-edit" onClick={() => openEdit(l)}>
                  Edit
                </button>
              ) : null}
            </span>
            <span className="m">
              {[`${l.minutes} min`, l.effort ? `effort ${l.effort}/10` : null, l.avg_hr ? `${l.avg_hr} bpm` : null, l.distance_km ? `${Number(l.distance_km)} km` : null].filter(Boolean).join(" · ")}
            </span>
          </div>
        ))
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          None logged.
        </p>
      )}
      {readOnly ? null : (
        <button type="button" className="link small" style={{ alignSelf: "flex-start", color: "var(--pink-hi)", fontWeight: 600 }} onClick={openNew}>
          + Add cardio
        </button>
      )}

      {open && d ? (
        <Sheet title={`${open === "new" ? "Add cardio" : "Change cardio"}, ${label}`} onClose={close}>
          <div className="stack" style={{ gap: 10 }}>
            {open === "new" && openSessions.length ? (
              <label className="field">
                <span>Which one?</span>
                <select className="ctl" value={d.sessionId} onChange={(e) => pickSession(e.target.value)}>
                  <option value="">Extra cardio</option>
                  {openSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      Set session: {s.kind}, {sessionMinutes(s)} min
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {linked ? null : (
              <label className="field">
                <span>Type</span>
                <select className="ctl" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })}>
                  {((CARDIO_KINDS as readonly string[]).includes(d.kind) ? CARDIO_KINDS : [d.kind, ...CARDIO_KINDS]).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="clog">
              <label className="field">
                <span>Minutes</span>
                <NumField className="ctl" value={d.minutes} onValue={(n) => setD({ ...d, minutes: n })} min={1} max={600} placeholder="0" />
              </label>
              <label className="field">
                <span>How hard, 1 to 10</span>
                <select className="ctl" value={d.effort} onChange={(e) => setD({ ...d, effort: e.target.value })}>
                  <option value="">–</option>
                  {Array.from({ length: 10 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Avg heart rate</span>
                <NumField className="ctl" value={d.hr} onValue={(n) => setD({ ...d, hr: n })} placeholder="bpm" />
              </label>
              <label className="field">
                <span>Distance</span>
                <NumField className="ctl" value={d.km} onValue={(n) => setD({ ...d, km: n })} decimal placeholder="km" />
              </label>
            </div>
            {err ? (
              <p className="alert error small" role="alert" style={{ margin: 0 }}>
                {err}
              </p>
            ) : null}
            <button type="button" className="btn primary block" onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </button>
            {open !== "new" ? (
              sure ? (
                <div className="row" style={{ gap: 10 }}>
                  <button type="button" className="link small danger" onClick={remove} disabled={pending}>
                    Yes, remove it
                  </button>
                  <button type="button" className="link small" onClick={() => setSure(false)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setSure(true)}>
                  Remove
                </button>
              )
            ) : null}
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
