"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RecipeThumb } from "@/components/RecipeThumb";
import { RECIPE_TAGS } from "@/lib/recipes";
import { isNew } from "@/lib/vault";

type Card = { id: string; title: string; photo_path: string | null; tags: string[]; minutes: number | null; kcal: number; protein: number; created_at: string; inPlan: boolean };

/** Recipe cards with a search box and tag filters. */
export function RecipeList({ cards, favourites, kj, base = "/app/vault/recipes" }: { cards: Card[]; favourites: string[]; kj: boolean; base?: string }) {
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string>("All");
  const filters = ["All", ...(favourites.length ? ["Favourites"] : []), ...(cards.some((c) => c.inPlan) ? ["In my plan"] : []), ...RECIPE_TAGS.filter((t) => cards.some((c) => c.tags.includes(t)))];
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return cards.filter(
      (c) =>
        words.every((w) => c.title.toLowerCase().includes(w)) &&
        (tag === "All" || (tag === "Favourites" ? favourites.includes(c.id) : tag === "In my plan" ? c.inPlan : c.tags.includes(tag))),
    );
  }, [cards, q, tag, favourites]);
  return (
    <>
      {cards.length > 6 ? <input className="ctl" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes" aria-label="Search recipes" /> : null}
      {filters.length > 1 ? (
        <div className="row" style={{ gap: 6 }} role="group" aria-label="Filter recipes">
          {filters.map((f) => (
            <button key={f} className={`mini${tag === f ? " pink" : ""}`} aria-pressed={tag === f} onClick={() => setTag(f)}>
              {f === "Favourites" ? "★ Favourites" : f}
            </button>
          ))}
        </div>
      ) : null}
      {shown.length ? (
        <div className="recipe-grid">
          {shown.map((c) => (
            <Link key={c.id} href={`${base}/${c.id}`} className="recipe-card">
              <RecipeThumb recipe={c} />
              <span className="recipe-card-t">
                <b>
                  {favourites.includes(c.id) ? <span style={{ color: "var(--pink-hi)" }}>★ </span> : null}
                  {c.title}
                </b>
                <span className="muted small num">
                  {c.kcal} kcal{kj ? ` · ${Math.round(c.kcal * 4.184)} kJ` : ""} · {c.protein} g protein
                </span>
                {c.inPlan || isNew(c.created_at) ? (
                  <span className="chip pink" style={{ alignSelf: "flex-start" }}>
                    {c.inPlan ? "In your plan" : "New"}
                  </span>
                ) : null}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          Nothing matches that. Try another word or filter.
        </p>
      )}
    </>
  );
}
