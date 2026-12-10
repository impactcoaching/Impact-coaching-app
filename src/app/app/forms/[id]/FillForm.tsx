"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { saveFormAnswers } from "@/app/actions/forms";
import { FormFields } from "@/components/forms/FormFields";
import { useBrand } from "@/components/BrandProvider";
import type { Answers, FormQuestion } from "@/lib/forms";

/** The client fills in a form. Answers save a moment after each change, so they can stop and come back. */
export function FillForm({
  id,
  userId,
  questions,
  initial,
  photoUrls,
  readOnly,
}: {
  id: string;
  userId: string;
  questions: FormQuestion[];
  initial: Answers;
  photoUrls: Record<string, string>;
  readOnly: boolean;
}) {
  const { COACH_NAME } = useBrand();
  const [answers, setAnswers] = useState<Answers>(initial ?? {});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const [uploads, setUploads] = useState(0);
  const [sent, setSent] = useState(false);
  const [busy, start] = useTransition();
  const first = useRef(true);

  // Save a second after the last change.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (readOnly || sent) return;
    setSaved("saving");
    const t = setTimeout(async () => {
      const r = await saveFormAnswers({ id, answers, submit: false });
      setSaved(r.ok ? "saved" : "idle");
    }, 1000);
    return () => clearTimeout(t);
  }, [answers, id, readOnly, sent]);

  function send() {
    setError(null);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (uploads > 0) return setError("Wait for the photos to finish uploading.");
    start(async () => {
      const r = await saveFormAnswers({ id, answers, submit: true });
      if (r.error) setError(r.error);
      else {
        setSent(true);
        window.scrollTo({ top: 0 });
      }
    });
  }

  if (sent)
    return (
      <div className="card">
        <h2>Sent. Thanks!</h2>
        <p className="muted" style={{ margin: 0 }}>
          {COACH_NAME} will go through your answers. You can look back at them any time in Forms.
        </p>
        <Link href="/app" className="btn primary">
          Back to home
        </Link>
      </div>
    );

  return (
    <div className="stack">
      <div className="card stack">
        <FormFields
          questions={questions}
          answers={answers}
          setAnswers={setAnswers}
          userId={userId}
          photoUrls={photoUrls}
          onError={setError}
          onUploading={(b) => setUploads((n) => Math.max(0, n + (b ? 1 : -1)))}
        />
      </div>
      {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
      <button type="button" className="btn primary big block" onClick={send} disabled={busy || readOnly}>
        {busy ? "Sending…" : `Send to ${COACH_NAME}`}
      </button>
      <span className="muted small" style={{ textAlign: "center" }} aria-live="polite">
        {readOnly ? "Read only" : saved === "saving" ? "Saving…" : saved === "saved" ? "Saved. You can finish later." : " "}
      </span>
    </div>
  );
}
