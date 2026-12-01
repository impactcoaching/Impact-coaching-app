"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { TOPICS, searchArticles } from "@/lib/help";
import { sendSupportRequest } from "@/app/actions/support";

type Item = { slug: string; title: string; keywords: string; body: string[] };

function Send() {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary block" disabled={pending}>
      {pending ? "Sending…" : "Send"}
    </button>
  );
}

export function ContactForm({ articles }: { articles: Item[] }) {
  const [topic, setTopic] = useState("plan");
  const [body, setBody] = useState("");
  const tips = body.trim().length > 6 ? searchArticles(body, articles).slice(0, 3) : [];
  return (
    <form action={sendSupportRequest} className="stack" style={{ gap: 12 }}>
      <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ fontWeight: 700, marginBottom: 8 }}>
          What&apos;s it about?
        </legend>
        <div className="choices tight">
          {TOPICS.map((t) => (
            <label key={t.value} className="choice">
              <input type="radio" name="topic" value={t.value} checked={topic === t.value} onChange={() => setTopic(t.value)} />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="stack" style={{ gap: 6 }}>
        <b className="small">Your message</b>
        <textarea
          name="body"
          rows={6}
          maxLength={4000}
          required
          minLength={10}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Tell me what's happening. If something looks wrong, say which page."
        />
      </label>
      {tips.length ? (
        <div className="card stack" style={{ gap: 4 }}>
          <span className="muted small">These might answer it straight away:</span>
          <div className="help-list flat">
            {tips.map((a) => (
              <Link key={a.slug} href={`/app/help/${a.slug}`}>
                <span>{a.title}</span>
                <span aria-hidden>›</span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}
      <p className="muted small" style={{ margin: 0 }}>
        If you&apos;re hurt or unwell, please speak to your GP first. This isn&apos;t for emergencies.
      </p>
      <Send />
    </form>
  );
}
