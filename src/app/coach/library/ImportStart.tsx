"use client";

import { useState, useTransition } from "react";
import { uploadFile } from "@/lib/upload";
import { IMPORT_BUCKET, IMPORT_FILE_TYPES, IMPORT_MAX_FILES, IMPORT_MAX_MB, IMPORT_MAX_TEXT } from "@/lib/plan-import";

const extOf = (name: string) => (name.split(".").pop() || "").toLowerCase();

/** First screen of an import: add files or paste text, then "Read it". Shared by programme and meal plan import. */
export function ImportStart({
  userId,
  left,
  cap,
  what,
  tips,
  placeholder,
  read,
}: {
  userId: string;
  left: number;
  cap: number;
  /** "programme" or "meal plan" */
  what: string;
  tips: { app: string; tip: string }[];
  placeholder: string;
  /** Called with the uploaded paths and pasted text. Return an error to show, or nothing when it worked. */
  read: (input: { paths: string[]; text: string }) => Promise<string | null>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reading, startRead] = useTransition();

  async function addFiles(list: FileList | null) {
    if (!list) return;
    setError(null);
    const keep: File[] = [];
    let pasted = "";
    for (const f of Array.from(list)) {
      const ext = extOf(f.name);
      if (ext === "csv" || ext === "txt" || ext === "tsv") pasted += `\n${await f.text()}`;
      else if (["xlsx", "xls", "numbers", "ods"].includes(ext)) setError("Save spreadsheets as PDF or CSV first (File, Download).");
      else if (["doc", "docx", "pages"].includes(ext)) setError("Save documents as PDF first.");
      else if (!(ext in IMPORT_FILE_TYPES)) setError("Use PDFs, screenshots (JPEG or PNG) or a CSV.");
      else if (f.size > IMPORT_MAX_MB * 1024 * 1024) setError(`${f.name} is over ${IMPORT_MAX_MB} MB.`);
      else keep.push(f);
    }
    if (pasted) setText((t) => `${t}${pasted}`.trim().slice(0, IMPORT_MAX_TEXT));
    setFiles((now) => {
      const all = [...now, ...keep];
      if (all.length > IMPORT_MAX_FILES) setError(`Up to ${IMPORT_MAX_FILES} files at a time.`);
      return all.slice(0, IMPORT_MAX_FILES);
    });
  }

  function go() {
    setError(null);
    startRead(async () => {
      const paths: string[] = [];
      for (const f of files) {
        const up = await uploadFile(IMPORT_BUCKET, userId, f, IMPORT_MAX_MB);
        if (up.error || !up.path) return setError(up.error ?? "The upload didn't work. Try again.");
        paths.push(up.path);
      }
      const err = await read({ paths, text });
      if (err) return setError(err);
      setFiles([]);
    });
  }

  return (
    <div className="stack" style={{ display: "grid", gap: 14 }}>
      <p className="muted small" style={{ margin: 0 }}>
        One {what} at a time. Take client names off first. {left} of {cap} imports left this month.
      </p>
      <label className="imp-drop">
        <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.csv,.txt,.tsv" onChange={(e) => void addFiles(e.target.files)} style={{ display: "none" }} />
        <b>Add PDFs, screenshots or a CSV</b>
        <span className="muted small">
          Up to {IMPORT_MAX_FILES} files, {IMPORT_MAX_MB} MB each
        </span>
      </label>
      {files.length ? (
        <ul className="imp-files">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span>{f.name}</span>
              <button type="button" className="linkbtn" onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="small" htmlFor="imp-text">
        Or paste it
      </label>
      <textarea id="imp-text" rows={6} value={text} maxLength={IMPORT_MAX_TEXT} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
      <details className="card">
        <summary>Where do I find my {what}s?</summary>
        <ul className="imp-tips">
          {tips.map((t) => (
            <li key={t.app}>
              <b>{t.app}:</b> {t.tip}
            </li>
          ))}
        </ul>
      </details>
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="btn primary" disabled={reading || left <= 0 || (!files.length && !text.trim())} onClick={go}>
          {reading ? "Reading..." : "Read it"}
        </button>
        {reading ? <span className="muted small">This takes up to a minute or two.</span> : null}
      </div>
    </div>
  );
}
