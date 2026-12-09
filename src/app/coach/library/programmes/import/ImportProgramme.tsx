"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { readProgramme, saveImportedProgramme } from "@/app/actions/plan-import";
import { ExerciseSearch, type LibExercise } from "@/components/ExerciseSearch";
import { uploadFile } from "@/lib/upload";
import { MUSCLES } from "@/lib/options";
import {
  IMPORT_BUCKET,
  IMPORT_FILE_TYPES,
  IMPORT_MAX_FILES,
  IMPORT_MAX_MB,
  IMPORT_MAX_TEXT,
  INTENSIFIER_LABEL,
  setsLine,
  type ImportedExercise,
  type ImportedProgramme,
  type IntensifierType,
} from "@/lib/plan-import";

type Fix = { kind: "lib"; id: string; name: string } | { kind: "new"; name: string; muscle: string };

const TIPS: { app: string; tip: string }[] = [
  { app: "Kahunas", tip: "No export for programmes. Open each one and save it as a PDF (Print, Save as PDF) or take screenshots." },
  { app: "HubFit", tip: "No export for programmes. Print each one to PDF, or screenshot it." },
  { app: "Trainerize", tip: "Open the workout, Print, Save as PDF." },
  { app: "TrueCoach", tip: "Export on the client's calendar emails a text file. Paste it below." },
  { app: "Everfit", tip: "Print Workout on the training calendar saves a PDF." },
  { app: "Google Sheets or Excel", tip: "File, Download, PDF or CSV. A CSV can go straight in." },
];

const extOf = (name: string) => (name.split(".").pop() || "").toLowerCase();
const rowKey = (w: number, e: number) => `${w}-${e}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function ImportProgramme({ userId, left: leftAtStart, cap, library }: { userId: string; left: number; cap: number; library: LibExercise[] }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(leftAtStart);
  const [prog, setProg] = useState<ImportedProgramme | null>(null);
  const [fixes, setFixes] = useState<Record<string, Fix>>({});
  const [open, setOpen] = useState<{ key: string; mode: "pick" | "new" } | null>(null);
  const [newEx, setNewEx] = useState({ name: "", muscle: "" });
  const [reading, startRead] = useTransition();
  const [saving, startSave] = useTransition();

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

  function read() {
    setError(null);
    startRead(async () => {
      const paths: string[] = [];
      for (const f of files) {
        const up = await uploadFile(IMPORT_BUCKET, userId, f, IMPORT_MAX_MB);
        if (up.error || !up.path) return setError(up.error ?? "The upload didn't work. Try again.");
        paths.push(up.path);
      }
      const res = await readProgramme({ paths, text });
      if (res.error || !res.programme) return setError(res.error ?? "Couldn't read that. Try again.");
      const start: Record<string, Fix> = {};
      res.programme.workouts.forEach((w, wi) =>
        w.exercises.forEach((e, ei) => {
          if (e.status === "matched" && e.match) start[rowKey(wi, ei)] = { kind: "lib", ...e.match };
        }),
      );
      setFixes(start);
      setProg(res.programme);
      if (res.left != null) setLeft(res.left);
      setFiles([]);
    });
  }

  /** Fixing one row fixes every unchecked row with the same name, on any day. */
  function fix(wi: number, ei: number, f: Fix) {
    if (!prog) return;
    const name = prog.workouts[wi].exercises[ei].read;
    setFixes((now) => {
      const next = { ...now, [rowKey(wi, ei)]: f };
      prog.workouts.forEach((w, a) =>
        w.exercises.forEach((e, b) => {
          const k = rowKey(a, b);
          if (!next[k] && same(e.read, name)) next[k] = f;
        }),
      );
      return next;
    });
    setOpen(null);
  }

  const toCheck = useMemo(() => (prog ? prog.workouts.reduce((n, w, wi) => n + w.exercises.filter((_, ei) => !fixes[rowKey(wi, ei)]).length, 0) : 0), [prog, fixes]);

  function save() {
    if (!prog) return;
    setError(null);
    startSave(async () => {
      const res = await saveImportedProgramme({
        name: prog.name,
        notes: prog.notes,
        workouts: prog.workouts.map((w, wi) => ({
          name: w.name,
          weekdays: w.weekdays,
          exercises: w.exercises.map((e, ei) => {
            const f = fixes[rowKey(wi, ei)];
            const { read: _r, status: _s, match: _m, ...plan } = e;
            void _r;
            void _s;
            void _m;
            return {
              ...plan,
              intensifier: plan.intensifier as never,
              intensifier_on: "last" as const,
              film_set: null,
              exercise_id: f?.kind === "lib" ? f.id : null,
              create: f?.kind === "new" ? { name: f.name, muscle: f.muscle } : null,
            };
          }),
        })),
      });
      if (res.error || !res.href) return setError(res.error ?? "Couldn't save. Try again.");
      router.push(res.href);
    });
  }

  if (!prog)
    return (
      <div className="stack" style={{ display: "grid", gap: 14 }}>
        <p className="muted small" style={{ margin: 0 }}>
          One programme at a time. Take client names off first. {left} of {cap} imports left this month.
        </p>
        <label className="imp-drop">
          <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.csv,.txt,.tsv" onChange={(e) => void addFiles(e.target.files)} style={{ display: "none" }} />
          <b>Add PDFs, screenshots or a CSV</b>
          <span className="muted small">Up to {IMPORT_MAX_FILES} files, {IMPORT_MAX_MB} MB each</span>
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
        <textarea id="imp-text" rows={6} value={text} maxLength={IMPORT_MAX_TEXT} onChange={(e) => setText(e.target.value)} placeholder="Day 1 Lower: Hip thrust 4 x 8-10, RDL 3 x 10..." />
        <details className="card">
          <summary>Where do I find my programmes?</summary>
          <ul className="imp-tips">
            {TIPS.map((t) => (
              <li key={t.app}>
                <b>{t.app}:</b> {t.tip}
              </li>
            ))}
          </ul>
        </details>
        {error ? <p className="alert error" role="alert">{error}</p> : null}
        <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn primary" disabled={reading || left <= 0 || (!files.length && !text.trim())} onClick={read}>
            {reading ? "Reading..." : "Read it"}
          </button>
          {reading ? <span className="muted small">This takes up to a minute or two.</span> : null}
        </div>
      </div>
    );

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ flex: 1, minWidth: 220, display: "grid", gap: 4 }}>
          <span className="small muted">Programme name</span>
          <input value={prog.name} maxLength={80} onChange={(e) => setProg({ ...prog, name: e.target.value })} />
        </label>
        <b className={toCheck ? "imp-warn" : "imp-ok"}>{toCheck ? `${toCheck} to check` : "All matched"}</b>
      </div>
      {prog.workouts.map((w, wi) => (
        <section key={wi} className="card" style={{ display: "grid", gap: 8 }}>
          <input
            aria-label="Session name"
            value={w.name}
            maxLength={60}
            onChange={(e) => setProg({ ...prog, workouts: prog.workouts.map((x, i) => (i === wi ? { ...x, name: e.target.value } : x)) })}
          />
          {w.exercises.map((e, ei) => {
            const k = rowKey(wi, ei);
            const f = fixes[k];
            return (
              <div key={k} className="imp-row">
                <div className="imp-read">
                  <b>{e.read}</b>
                  <span className="muted small">{detail(e)}</span>
                </div>
                <div className="imp-match">
                  {f ? (
                    <>
                      <span className="imp-ok">{f.kind === "lib" ? f.name : `New: ${f.name} (${f.muscle})`}</span>
                      <button type="button" className="linkbtn" onClick={() => setOpen({ key: k, mode: "pick" })}>
                        Change
                      </button>
                    </>
                  ) : e.status === "guess" && e.match ? (
                    <>
                      <span className="imp-warn">Did you mean {e.match.name}?</span>
                      <button type="button" className="btn small" onClick={() => fix(wi, ei, { kind: "lib", ...e.match! })}>
                        Yes
                      </button>
                      <button type="button" className="linkbtn" onClick={() => setOpen({ key: k, mode: "pick" })}>
                        Pick another
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="imp-miss">Not in your library</span>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          setNewEx({ name: e.read.slice(0, 80), muscle: "" });
                          setOpen({ key: k, mode: "new" });
                        }}
                      >
                        Add to my library
                      </button>
                      <button type="button" className="linkbtn" onClick={() => setOpen({ key: k, mode: "pick" })}>
                        Pick one
                      </button>
                    </>
                  )}
                </div>
                {open?.key === k && open.mode === "pick" ? (
                  <div className="imp-open">
                    <ExerciseSearch library={library} onPick={(x) => fix(wi, ei, { kind: "lib", id: x.id, name: x.name })} />
                    <button type="button" className="linkbtn" onClick={() => setOpen(null)}>
                      Cancel
                    </button>
                  </div>
                ) : null}
                {open?.key === k && open.mode === "new" ? (
                  <div className="imp-open row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input aria-label="Exercise name" value={newEx.name} maxLength={80} onChange={(x) => setNewEx({ ...newEx, name: x.target.value })} style={{ flex: 2, minWidth: 180 }} />
                    <select aria-label="Muscle" value={newEx.muscle} onChange={(x) => setNewEx({ ...newEx, muscle: x.target.value })} style={{ flex: 1, minWidth: 140 }}>
                      <option value="">Muscle...</option>
                      {MUSCLES.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                    <button type="button" className="btn small primary" disabled={newEx.name.trim().length < 2 || !newEx.muscle} onClick={() => fix(wi, ei, { kind: "new", name: newEx.name.trim(), muscle: newEx.muscle })}>
                      Add
                    </button>
                    <button type="button" className="linkbtn" onClick={() => setOpen(null)}>
                      Cancel
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      ))}
      {error ? <p className="alert error" role="alert">{error}</p> : null}
      <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className="btn primary" disabled={saving || toCheck > 0 || !prog.name.trim()} onClick={save}>
          {saving ? "Saving..." : "Save as template"}
        </button>
        <button type="button" className="linkbtn" onClick={() => setProg(null)}>
          Start again
        </button>
        <span className="muted small">You can change sets, reps and days after saving.</span>
      </div>
    </div>
  );
}

function detail(e: ImportedExercise) {
  const bits = [setsLine(e)];
  if (e.linked_to_previous) bits.push("superset with the one above");
  const t = e.intensifier?.type as IntensifierType | undefined;
  if (t && INTENSIFIER_LABEL[t]) bits.push(INTENSIFIER_LABEL[t]);
  if (e.tempo) bits.push(`tempo ${e.tempo}`);
  if (e.effort_value) bits.push(`${e.effort_type} ${e.effort_value}`);
  return bits.join(", ");
}
