"use client";

import Link from "next/link";
import { useState } from "react";
import { searchArticles } from "@/lib/help";

type Item = { slug: string; title: string; keywords: string; body: string[] };

/** Live search over the articles this client can see. */
export function HelpSearch({ articles, contactHref }: { articles: Item[]; contactHref: string }) {
  const [q, setQ] = useState("");
  const hits = searchArticles(q, articles).slice(0, 6);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try 'cancel' or 'calories'" aria-label="Search help" autoComplete="off" />
      {q.trim().length > 2 ? (
        hits.length ? (
          <div className="help-list">
            {hits.map((a) => (
              <Link key={a.slug} href={`/app/help/${a.slug}`}>
                <span>{a.title}</span>
                <span aria-hidden>›</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="card small" style={{ margin: 0 }}>
            Nothing for &ldquo;{q.trim()}&rdquo;. <Link href={contactHref}>Ask me instead ›</Link>
          </p>
        )
      ) : null}
    </div>
  );
}
