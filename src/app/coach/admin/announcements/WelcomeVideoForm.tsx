"use client";

import { useActionState } from "react";
import { saveWelcomeVideo } from "@/app/actions/admin";

export function WelcomeVideoForm({ url }: { url: string | null }) {
  const [state, action, pending] = useActionState(saveWelcomeVideo, null);
  return (
    <form action={action} className="card stack" style={{ gap: 10 }}>
      <b>Welcome video for new coaches</b>
      <span className="muted small">A link to your 2-minute welcome (YouTube, Loom or Vimeo). It shows at the top of every new coach&apos;s set-up list.</span>
      <input name="url" type="text" inputMode="url" defaultValue={url ?? ""} placeholder="https://…" aria-label="Welcome video link" />
      <div className="row" style={{ gap: 12 }}>
        <button className="btn" disabled={pending}>
          {pending ? "Saving…" : "Save link"}
        </button>
        {state?.error ? <span className="alert error small" style={{ margin: 0 }}>{state.error}</span> : null}
        {state?.ok ? <span className="chip pink">{state.ok}</span> : null}
      </div>
    </form>
  );
}
