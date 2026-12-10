"use client";

import { useState } from "react";
import { NumField } from "@/components/NumField";
import { uploadFile } from "@/lib/upload";
import { FORMS_BUCKET, MAX_PHOTOS, type AnswerValue, type Answers, type FormQuestion } from "@/lib/forms";

/** One question, answered. Same look as the check-in questions. */
function Question({
  q,
  n,
  value,
  onChange,
  userId,
  photoUrls,
  onError,
  onUploading,
}: {
  q: FormQuestion;
  n: number;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue | undefined) => void;
  userId: string;
  photoUrls: Record<string, string>;
  onError: (m: string) => void;
  onUploading: (busy: boolean) => void;
}) {
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(0);
  const label = (
    <span className="qlabel">
      {n}. {q.label}
      {q.optional ? <span className="hint"> (optional)</span> : null}
    </span>
  );
  const help = q.help ? <span className="muted small">{q.help}</span> : null;

  if (q.type === "scale")
    return (
      <div className="qblock">
        {label}
        {help}
        <div className="scale" role="radiogroup" aria-label={q.label}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onChange(value === v ? undefined : v)}>
              {v}
            </button>
          ))}
        </div>
        {q.low || q.high ? (
          <div className="scale-ends">
            <span>{q.low}</span>
            <span>{q.high}</span>
          </div>
        ) : null}
      </div>
    );

  if (q.type === "choice" || q.type === "multi") {
    const picks = q.type === "multi" ? (Array.isArray(value) ? value : []) : [];
    return (
      <div className="qblock">
        {label}
        {help}
        {q.type === "multi" ? <span className="muted small">Tick all that apply</span> : null}
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {(q.options ?? []).map((o) => {
            const on = q.type === "multi" ? picks.includes(o) : value === o;
            return (
              <button
                key={o}
                type="button"
                className={`mini${on ? " done" : ""}`}
                aria-pressed={on}
                onClick={() => (q.type === "multi" ? onChange(on ? picks.filter((x) => x !== o) : [...picks, o]) : onChange(on ? undefined : o))}
              >
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (q.type === "yesno") {
    const y = value && typeof value === "object" && !Array.isArray(value) ? value : null;
    return (
      <div className="qblock">
        {label}
        {help}
        <div className="row" style={{ gap: 6 }}>
          {[true, false].map((b) => (
            <button key={String(b)} type="button" className={`mini${y?.yes === b ? " done" : ""}`} aria-pressed={y?.yes === b} onClick={() => onChange(y?.yes === b ? undefined : { yes: b, details: b ? y?.details : undefined })}>
              {b ? "Yes" : "No"}
            </button>
          ))}
        </div>
        {y?.yes && q.details ? (
          <textarea className="ctl" rows={2} value={y.details ?? ""} placeholder="Tell me a bit more" aria-label={`${q.label}: details`} onChange={(e) => onChange({ yes: true, details: e.target.value })} />
        ) : null}
      </div>
    );
  }

  if (q.type === "photo") {
    const paths = Array.isArray(value) ? (value as string[]) : [];
    async function add(files: FileList | null) {
      const list = Array.from(files ?? []).slice(0, MAX_PHOTOS - paths.length);
      if (!list.length) return;
      setBusy((b) => b + list.length);
      onUploading(true);
      let next = [...paths];
      for (const file of list) {
        const r = await uploadFile(FORMS_BUCKET, userId, file, 20);
        if (r.path) {
          next = [...next, r.path];
          setPreviews((p) => ({ ...p, [r.path!]: URL.createObjectURL(file) }));
          onChange(next);
        } else onError(r.error ?? "That photo didn't upload.");
        setBusy((b) => b - 1);
      }
      onUploading(false);
    }
    return (
      <div className="qblock">
        {label}
        {help}
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {paths.map((p) => (
            <div key={p} className="fphoto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previews[p] ?? photoUrls[p]} alt="" />
              <button type="button" className="fphoto-x" aria-label="Remove photo" onClick={() => onChange(paths.filter((x) => x !== p))}>
                ×
              </button>
            </div>
          ))}
          {busy ? <div className="fphoto fphoto-add">Uploading…</div> : null}
          {paths.length + busy < MAX_PHOTOS ? (
            <label className="fphoto fphoto-add">
              + Add photo
              <input type="file" accept="image/*" multiple hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
            </label>
          ) : null}
        </div>
      </div>
    );
  }

  if (q.type === "number")
    return (
      <label className="field">
        <span>
          {n}. {q.label}
          {q.unit ? <span className="hint"> ({q.unit})</span> : null}
          {q.optional ? <span className="hint"> (optional)</span> : null}
        </span>
        {help}
        <NumField className="ctl num" decimal value={typeof value === "number" ? value : null} onValue={(v) => onChange(v ?? undefined)} />
      </label>
    );

  return (
    <label className="field">
      <span>
        {n}. {q.label}
        {q.optional ? <span className="hint"> (optional)</span> : null}
      </span>
      {help}
      {q.type === "date" ? (
        <input className="ctl" type="date" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)} />
      ) : q.type === "short" ? (
        <input className="ctl" value={typeof value === "string" ? value : ""} maxLength={300} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <textarea className="ctl" rows={3} value={typeof value === "string" ? value : ""} maxLength={4000} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

/** Every question in a form. The parent keeps the answers. */
export function FormFields({
  questions,
  answers,
  setAnswers,
  userId,
  photoUrls = {},
  onError,
  onUploading,
  start = 1,
}: {
  questions: FormQuestion[];
  answers: Answers;
  setAnswers: (fn: (a: Answers) => Answers) => void;
  userId: string;
  photoUrls?: Record<string, string>;
  onError: (m: string) => void;
  onUploading?: (busy: boolean) => void;
  start?: number;
}) {
  return (
    <>
      {questions.map((q, i) => (
        <Question
          key={q.id}
          q={q}
          n={start + i}
          value={answers[q.id]}
          userId={userId}
          photoUrls={photoUrls}
          onError={onError}
          onUploading={onUploading ?? (() => {})}
          onChange={(v) =>
            setAnswers((a) => {
              const n = { ...a };
              if (v === undefined) delete n[q.id];
              else n[q.id] = v;
              return n;
            })
          }
        />
      ))}
    </>
  );
}
