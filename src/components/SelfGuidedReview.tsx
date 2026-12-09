"use client";

import Link from "next/link";
import { useBrand } from "@/components/BrandProvider";

type T = { kcal?: number; steps?: number; cardio?: number };
export type ReviewView = { created_at: string; outcome: string; before: T; after: T; message: string; offer_break: boolean };

const rows: { key: keyof T; label: string; unit: string }[] = [
  { key: "steps", label: "Steps a day", unit: "" },
  { key: "kcal", label: "Calories", unit: "" },
  { key: "cardio", label: "Cardio a week", unit: " min" },
];
const n = (v: number | undefined, unit: string) => (v == null ? "–" : `${v.toLocaleString("en-GB")}${unit}`);

/** The result of a self-guided review: what changed and why, in plain words. */
export function SelfGuidedReview({ review, breakAction, nextOn }: { review: ReviewView; breakAction?: (form: FormData) => void; nextOn?: string }) {
  const { COACH_NAME } = useBrand();
  const changed = review.outcome === "change" || review.outcome === "break";
  return (
    <div className="stack">
      <div className="card" style={{ borderColor: "rgba(var(--pink-rgb), 0.55)" }}>
        <span className="eyebrow">Your next 2 weeks</span>
        <h2>{changed ? "A little nudge" : review.outcome === "hold" ? "Holding steady" : "Same targets"}</h2>
        <p style={{ margin: 0 }}>{review.message}</p>
      </div>
      <div className="card">
        <div className="row small muted" style={{ justifyContent: "space-between", fontWeight: 700 }}>
          <span style={{ flex: 1 }}>Target</span>
          <span style={{ flex: 1 }}>Was</span>
          <span style={{ flex: 1 }}>Now</span>
        </div>
        {rows.map((r) => {
          const moved = review.before[r.key] !== review.after[r.key];
          return (
            <div key={r.key} className="row small" style={{ justifyContent: "space-between" }}>
              <span style={{ flex: 1 }}>{r.label}</span>
              <span className="muted num" style={{ flex: 1 }}>
                {n(review.before[r.key], r.unit)}
              </span>
              <b className="num" style={{ flex: 1, color: moved ? "var(--pink-hi)" : undefined }}>
                {n(review.after[r.key], r.unit)}
              </b>
            </div>
          );
        })}
        <span className="muted small">Protein always stays the same. Changes never go below the safe limits {COACH_NAME} has set.</span>
      </div>
      {review.offer_break && breakAction ? (
        <form action={breakAction} className="card">
          <h2>Fancy a breather?</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Take 2 weeks at maintenance calories. It helps energy, training and sticking with it. Your targets go back afterwards.
          </p>
          <button className="btn">Yes, take a maintenance fortnight</button>
        </form>
      ) : null}
      {nextOn ? <p className="muted small" style={{ margin: 0 }}>Next review: {new Date(`${nextOn}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}.</p> : null}
      <Link href="/app" className="btn primary">
        Back to home
      </Link>
    </div>
  );
}
