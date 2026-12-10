"use client";

import { useState, useTransition } from "react";
import { saveForm, sendForm } from "@/app/actions/forms";
import { CATEGORIES, MAX_QUESTIONS, QUESTION_TYPES, REPEAT_WEEKS, blankQuestion, type FormQuestion, type QuestionType } from "@/lib/forms";

type Client = { id: string; name: string };

const DUE = [
  { v: "", label: "No due date" },
  { v: "0", label: "Today" },
  { v: "3", label: "In 3 days" },
  { v: "7", label: "In a week" },
  { v: "14", label: "In 2 weeks" },
];

function QuestionCard({
  q,
  n,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  q: FormQuestion;
  n: number;
  last: boolean;
  onChange: (q: FormQuestion) => void;
  onMove: (d: -1 | 1) => void;
  onRemove: () => void;
}) {
  const set = (p: Partial<FormQuestion>) => onChange({ ...q, ...p });
  const opts = q.options ?? [];
  return (
    <div className="card fq">
      <div className="fq-head">
        <span className="fq-n">{n}</span>
        <input className="ctl" value={q.label} maxLength={300} placeholder="Your question" aria-label={`Question ${n}`} onChange={(e) => set({ label: e.target.value })} />
        <div className="fq-tools">
          <button type="button" className="link small" disabled={n === 1} onClick={() => onMove(-1)} aria-label={`Move question ${n} up`}>
            ↑
          </button>
          <button type="button" className="link small" disabled={last} onClick={() => onMove(1)} aria-label={`Move question ${n} down`}>
            ↓
          </button>
          <button type="button" className="link small danger" onClick={onRemove} aria-label={`Remove question ${n}`}>
            ×
          </button>
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <select
          className="ctl"
          style={{ width: "auto" }}
          value={q.type}
          aria-label={`Question ${n} type`}
          onChange={(e) => {
            const fresh = blankQuestion(e.target.value as QuestionType);
            onChange({ ...fresh, id: q.id, label: q.label, optional: q.optional, help: q.help, options: q.options?.length ? q.options : fresh.options });
          }}
        >
          {QUESTION_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <label className="row small" style={{ gap: 6 }}>
          <input type="checkbox" checked={!!q.optional} onChange={(e) => set({ optional: e.target.checked || undefined })} /> Optional
        </label>
      </div>
      {q.type === "choice" || q.type === "multi" ? (
        <div className="stack" style={{ gap: 6 }}>
          {opts.map((o, i) => (
            <div key={i} className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
              <input className="ctl" value={o} maxLength={80} placeholder={`Option ${i + 1}`} aria-label={`Question ${n} option ${i + 1}`} onChange={(e) => set({ options: opts.map((x, j) => (j === i ? e.target.value : x)) })} />
              <button type="button" className="link small danger" aria-label={`Remove option ${i + 1}`} onClick={() => set({ options: opts.filter((_, j) => j !== i) })}>
                ×
              </button>
            </div>
          ))}
          {opts.length < 12 ? (
            <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => set({ options: [...opts, ""] })}>
              + Option
            </button>
          ) : null}
        </div>
      ) : null}
      {q.type === "scale" ? (
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <input className="ctl" value={q.low ?? ""} maxLength={30} placeholder="1 means…" aria-label="What 1 means" onChange={(e) => set({ low: e.target.value })} />
          <input className="ctl" value={q.high ?? ""} maxLength={30} placeholder="10 means…" aria-label="What 10 means" onChange={(e) => set({ high: e.target.value })} />
        </div>
      ) : null}
      {q.type === "number" ? <input className="ctl" value={q.unit ?? ""} maxLength={20} placeholder="Unit, e.g. kg, hours (optional)" aria-label="Unit" onChange={(e) => set({ unit: e.target.value })} /> : null}
      {q.type === "yesno" ? (
        <label className="row small" style={{ gap: 6 }}>
          <input type="checkbox" checked={!!q.details} onChange={(e) => set({ details: e.target.checked })} /> Ask for details after Yes
        </label>
      ) : null}
      {q.type === "photo" ? <span className="muted small">Up to 4 photos. Only you and the client see them.</span> : null}
    </div>
  );
}

export function FormEditor({
  form,
  clients,
}: {
  form: { id: string; title: string; intro: string | null; category: string; questions: FormQuestion[] };
  clients: Client[];
}) {
  const [title, setTitle] = useState(form.title);
  const [intro, setIntro] = useState(form.intro ?? "");
  const [category, setCategory] = useState(form.category);
  const [qs, setQs] = useState<FormQuestion[]>(form.questions);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState<{ ok?: string; error?: string } | null>(null);
  const [saving, startSave] = useTransition();

  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<"send" | "checkin">("send");
  const [due, setDue] = useState("3");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState("");
  const [sendNote, setSendNote] = useState<{ ok?: string; error?: string } | null>(null);
  const [sending, startSend] = useTransition();

  const change = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setDirty(true);
    setNote(null);
  };
  const setQ = change((next: FormQuestion[]) => setQs(next));

  function save(then?: () => void) {
    setNote(null);
    startSave(async () => {
      const r = await saveForm({ id: form.id, title, intro, category, questions: qs });
      if (r.error) setNote({ error: r.error });
      else {
        setDirty(false);
        setNote({ ok: "Saved" });
        then?.();
      }
    });
  }

  function send() {
    setSendNote(null);
    if (dirty) return setSendNote({ error: "Save your changes first." });
    if (!qs.length) return setSendNote({ error: "Add a question first." });
    if (!picked.length) return setSendNote({ error: "Pick at least one client." });
    startSend(async () => {
      const r = await sendForm({
        form_id: form.id,
        client_ids: picked,
        mode,
        due_days: mode === "send" && due !== "" ? Number(due) : null,
        repeat_weeks: mode === "send" && repeat ? Number(repeat) : null,
        message: mode === "send" ? message : "",
      });
      if (r.error) setSendNote({ error: r.error });
      else {
        const who = `${r.count} client${r.count === 1 ? "" : "s"}`;
        setSendNote({ ok: mode === "checkin" ? `Added to check-ins for ${who}.` : `Sent to ${who}.` });
        setPicked([]);
        setMessage("");
      }
    });
  }

  return (
    <div className="fbuild">
      <div className="stack" style={{ minWidth: 0 }}>
        <div className="card stack" style={{ gap: 10 }}>
          <label className="field">
            <span>Form name</span>
            <input className="ctl" value={title} maxLength={80} onChange={(e) => change(setTitle)(e.target.value)} />
          </label>
          <label className="field">
            <span>
              Note at the top <span className="hint">(optional)</span>
            </span>
            <textarea className="ctl" rows={2} value={intro} maxLength={600} onChange={(e) => change(setIntro)(e.target.value)} />
          </label>
          <label className="field">
            <span>Type</span>
            <select className="ctl" value={category} onChange={(e) => change(setCategory)(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {qs.map((q, i) => (
          <QuestionCard
            key={q.id}
            q={q}
            n={i + 1}
            last={i === qs.length - 1}
            onChange={(nq) => setQ(qs.map((x, j) => (j === i ? nq : x)))}
            onMove={(d) => {
              const next = [...qs];
              [next[i], next[i + d]] = [next[i + d], next[i]];
              setQ(next);
            }}
            onRemove={() => setQ(qs.filter((_, j) => j !== i))}
          />
        ))}

        {qs.length < MAX_QUESTIONS ? (
          <div className="card fq-add">
            <span className="muted small">Add a question</span>
            <div className="row" style={{ gap: 6 }}>
              {QUESTION_TYPES.map((t) => (
                <button key={t.value} type="button" className="mini" onClick={() => setQ([...qs, blankQuestion(t.value)])}>
                  + {t.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="row fsave">
          <button type="button" className="btn primary" onClick={() => save()} disabled={saving || !dirty}>
            {saving ? "Saving…" : dirty ? "Save" : "Saved"}
          </button>
          {note?.error ? <span className="small" style={{ color: "#ff8a8a" }}>{note.error}</span> : note?.ok ? <span className="small muted">{note.ok}</span> : dirty ? <span className="small muted">Unsaved changes</span> : null}
        </div>
      </div>

      <aside className="card stack fsend" style={{ gap: 12 }}>
        <h2>Send</h2>
        <div className="row" style={{ gap: 6 }} role="radiogroup" aria-label="How">
          <button type="button" role="radio" aria-checked={mode === "send"} className={`mini${mode === "send" ? " done" : ""}`} onClick={() => setMode("send")}>
            Send now
          </button>
          <button type="button" role="radio" aria-checked={mode === "checkin"} className={`mini${mode === "checkin" ? " done" : ""}`} onClick={() => setMode("checkin")}>
            Add to their check-in
          </button>
        </div>
        {mode === "checkin" ? <span className="muted small">Asked at every check-in until you take it off.</span> : null}
        <div className="stack" style={{ gap: 6 }}>
          <span className="small">Who to</span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="mini" onClick={() => setPicked(picked.length === clients.length ? [] : clients.map((c) => c.id))}>
              {picked.length === clients.length && clients.length ? "Nobody" : "Everyone"}
            </button>
            {clients.map((c) => {
              const on = picked.includes(c.id);
              return (
                <button key={c.id} type="button" className={`mini${on ? " pink" : ""}`} aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== c.id) : [...picked, c.id])}>
                  {c.name}
                </button>
              );
            })}
            {!clients.length ? <span className="muted small">No clients yet.</span> : null}
          </div>
        </div>
        {mode === "send" ? (
          <>
            <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
              <label className="field" style={{ flex: 1 }}>
                <span>Due</span>
                <select className="ctl" value={due} onChange={(e) => setDue(e.target.value)}>
                  {DUE.map((d) => (
                    <option key={d.v} value={d.v}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" style={{ flex: 1 }}>
                <span>Repeat</span>
                <select className="ctl" value={repeat} onChange={(e) => setRepeat(e.target.value)}>
                  <option value="">Just once</option>
                  {REPEAT_WEEKS.map((w) => (
                    <option key={w} value={w}>
                      Every {w} weeks
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span>
                Message with it <span className="hint">(optional)</span>
              </span>
              <input className="ctl" value={message} maxLength={500} onChange={(e) => setMessage(e.target.value)} />
            </label>
            {due !== "" ? <span className="muted small">They get one reminder email on the due day if it isn&apos;t done.</span> : null}
          </>
        ) : null}
        <button type="button" className="btn primary" onClick={send} disabled={sending}>
          {sending ? "Sending…" : mode === "checkin" ? `Add for ${picked.length || "…"}` : `Send to ${picked.length || "…"}`}
        </button>
        {sendNote?.error ? <p className="alert error small" style={{ margin: 0 }}>{sendNote.error}</p> : sendNote?.ok ? <p className="alert ok small" style={{ margin: 0 }}>{sendNote.ok}</p> : null}
        {dirty ? <span className="muted small">Save your changes before sending.</span> : null}
      </aside>
    </div>
  );
}
