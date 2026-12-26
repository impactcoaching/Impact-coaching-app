"use client";

import { useState } from "react";
import { saveWeekNotes } from "@/app/actions/templates";
import { canShareFiles, fileName, saveFile } from "@/components/PdfDownload";

/**
 * Print this programme as a 4-week plan for anyone, no client needed. The name, start date and goal only go on the
 * paper: they're sent with the request (not in a link) and never saved. Week notes are kept with the template.
 */
export function PrintPlan({ templateId, weeks, empty }: { templateId: string; weeks: string[]; empty: boolean }) {
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [goal, setGoal] = useState("");
  const [measure, setMeasure] = useState("");
  const [notes, setNotes] = useState(weeks);
  const [saved, setSaved] = useState(weeks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<File | null>(null);

  // Anything changed means the file that's ready is out of date.
  const edit = (fn: () => void) => {
    fn();
    setReady(null);
    setError(null);
  };

  async function build(): Promise<File> {
    if (notes.some((n, i) => n.trim() !== saved[i])) {
      const r = await saveWeekNotes(templateId, notes);
      if (r.error) throw new Error(r.error);
      setSaved(notes.map((n) => n.trim()));
    }
    const res = await fetch("/api/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ template: templateId, name, start, goal, measure }),
      cache: "no-store",
    });
    const type = res.headers.get("Content-Type") ?? "";
    if (!res.ok || !type.includes("pdf")) throw new Error((type.includes("text/plain") ? (await res.text()).slice(0, 200) : "") || "Couldn't make the plan. Please try again.");
    return new File([await res.blob()], fileName(res, "4-week"), { type: "application/pdf" });
  }

  async function make(how: "print" | "save") {
    const touch = matchMedia("(pointer: coarse)").matches;
    // On a computer, Print opens the plan in a new tab. The tab has to open on the tap itself or it's blocked.
    const tab = how === "print" && !touch ? window.open("", "_blank") : null;
    if (tab) tab.document.body.textContent = "Making the plan…";
    setBusy(true);
    setError(null);
    try {
      const file = await build();
      if (tab) tab.location.href = URL.createObjectURL(file);
      else if (canShareFiles([file])) setReady(file); // sharing needs a fresh tap
      else saveFile(file);
    } catch (e) {
      tab?.close();
      setError(e instanceof Error && e.name !== "TypeError" ? e.message : "Couldn't reach the app. Check your signal and try again.");
    }
    setBusy(false);
  }

  async function share(file: File) {
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, "") });
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") saveFile(file);
    }
  }

  return (
    <div className="card">
      <span className="eyebrow">Print a 4-week plan</span>
      <p className="muted small" style={{ margin: 0 }}>
        For anyone, no client needed. A sheet per session: warm-up, main session, cool-down.
      </p>
      <div className="tfilters">
        <label className="field">
          <span>
            Name <span className="hint">(not saved)</span>
          </span>
          <input className="ctl" value={name} maxLength={60} autoComplete="off" onChange={(e) => edit(() => setName(e.target.value))} />
        </label>
        <label className="field">
          <span>
            Start date <span className="hint">(optional)</span>
          </span>
          <input className="ctl" type="date" value={start} onChange={(e) => edit(() => setStart(e.target.value))} />
        </label>
      </div>
      <label className="field">
        <span>
          Their goal <span className="hint">(not saved; leave empty to write it by hand)</span>
        </span>
        <input className="ctl" value={goal} maxLength={160} autoComplete="off" placeholder="e.g. Feel confident using free weights" onChange={(e) => edit(() => setGoal(e.target.value))} />
      </label>
      <label className="field">
        <span>
          How they&apos;ll know they&apos;ve got there <span className="hint">(not saved)</span>
        </span>
        <input className="ctl" value={measure} maxLength={160} autoComplete="off" placeholder="e.g. Squat 40 kg for 8 good reps" onChange={(e) => edit(() => setMeasure(e.target.value))} />
      </label>
      <details>
        <summary className="small">What to aim for each week</summary>
        <div className="stack" style={{ gap: 8, marginTop: 8 }}>
          {notes.map((n, i) => (
            <label key={i} className="field">
              <span>Week {i + 1}</span>
              <input className="ctl" value={n} maxLength={120} onChange={(e) => edit(() => setNotes(notes.map((x, j) => (j === i ? e.target.value : x))))} />
            </label>
          ))}
        </div>
      </details>
      {empty ? (
        <p className="muted small" style={{ margin: 0 }}>
          Add some exercises below and save the session, then print it here.
        </p>
      ) : ready ? (
        <button type="button" className="btn primary" onClick={() => share(ready)}>
          Ready: print or send
        </button>
      ) : (
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn primary" disabled={busy} aria-busy={busy} onClick={() => make("print")}>
            {busy ? "Making the plan…" : "Print"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => make("save")}>
            Save as PDF
          </button>
        </div>
      )}
      {error ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
