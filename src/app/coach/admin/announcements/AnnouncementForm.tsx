"use client";

import { useActionState, useEffect, useRef } from "react";
import { postAnnouncement } from "@/app/actions/admin";

export function AnnouncementForm() {
  const [state, action, pending] = useActionState(postAnnouncement, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="card stack" style={{ gap: 10 }}>
      <label className="stack" style={{ gap: 4 }}>
        <span className="small">Message</span>
        <textarea name="body" rows={3} maxLength={500} required placeholder="e.g. New: meal options. Clients can now pick between up to 5 meals." />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="small">Link (optional)</span>
        <input name="link" type="text" inputMode="url" placeholder="/coach/help or https://…" />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="small">Show for</span>
        <select name="days" defaultValue="14" style={{ maxWidth: 160 }}>
          <option value="3">3 days</option>
          <option value="7">7 days</option>
          <option value="14">14 days</option>
          <option value="30">30 days</option>
        </select>
      </label>
      <div className="row" style={{ gap: 12 }}>
        <button className="btn primary" disabled={pending}>
          {pending ? "Posting…" : "Post to every coach"}
        </button>
        {state?.error ? <span className="alert error small" style={{ margin: 0 }}>{state.error}</span> : null}
        {state?.ok ? <span className="chip pink">{state.ok}</span> : null}
      </div>
    </form>
  );
}
