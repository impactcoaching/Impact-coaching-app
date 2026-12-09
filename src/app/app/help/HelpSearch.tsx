"use client";

import Link from "next/link";
import { useState } from "react";
import { searchArticles } from "@/lib/help";

type Item = { slug: string; title: string; keywords: string; body: string[] };

/** Live search over the articles this person can see. The coach help page uses it too, with its own base. */
export function HelpSearch({ articles, contactHref, base = "/app/help", placeholder = "Try 'cancel' or 'calories'" }: { articles: Item[]; contactHref?: string; base?: string; placeholder?: string }) {
  const [q, setQ] = useState("");
  const hits = searchArticles(q, articles).slice(0, 6);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Search help" autoComplete="off" />
      {q.trim().length > 2 ? (
        hits.length ? (
          <div className="help-list">
            {hits.map((a) => (
              <Link key={a.slug} href={`${base}/${a.slug}`}>
                <span>{a.title}</span>
                <span aria-hidden>›</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="card small" style={{ margin: 0 }}>
            Nothing for &ldquo;{q.trim()}&rdquo;.{contactHref ? <> <Link href={contactHref}>Ask me instead ›</Link></> : " Try another word."}
          </p>
        )
      ) : null}
    </div>
  );
}
