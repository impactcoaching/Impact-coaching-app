"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { replyToSupport } from "@/app/actions/support";

function Buttons() {
  const { pending } = useFormStatus();
  return (
    <div className="row" style={{ gap: 8 }}>
      <button className="btn primary" disabled={pending}>
        {pending ? "Sending…" : "Send reply"}
      </button>
      <button className="btn" name="make_article" value="1" disabled={pending}>
        Send and make a help article
      </button>
    </div>
  );
}

/** Adam's reply, with saved replies to drop in. Goes to the client's app and email. */
export function ReplyBox({ requestId, first, saved }: { requestId: string; first: string; saved: { id: string; title: string; body: string }[] }) {
  const [body, setBody] = useState("");
  return (
    <form action={replyToSupport} className="stack" style={{ gap: 10 }}>
      <input type="hidden" name="request_id" value={requestId} />
      {saved.length ? (
        <select
          aria-label="Saved replies"
          value=""
          onChange={(e) => {
            const s = saved.find((x) => x.id === e.target.value);
            if (s) setBody(`Hi ${first}, ${s.body}\n\nAdam`);
          }}
        >
          <option value="">Use a saved reply…</option>
          {saved.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      ) : null}
      <textarea name="body" rows={6} maxLength={4000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your reply. It goes to their app and their email." />
      <Buttons />
    </form>
  );
}
