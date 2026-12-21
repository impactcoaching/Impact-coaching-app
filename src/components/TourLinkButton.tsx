"use client";

import { useState } from "react";
import { FEATURE_TOURS, tourText, type FeatureTourId } from "@/lib/tours";
import { Sheet } from "@/components/home/Sheet";

const GROUPS = [...new Set(FEATURE_TOURS.map((t) => t.group))];

/** Tour button for coach message boxes: pick a tour, and a link that opens it in the client's app is added. */
export function TourLinkButton({ onInsert, className = "iconbtn" }: { onInsert: (text: string) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const add = (id: FeatureTourId) => {
    onInsert(tourText(id, window.location.origin));
    setOpen(false);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label="Add a tour link" title="Add a tour link">
        {className === "iconbtn" ? "🧭" : "+ tour link"}
      </button>
      {open ? (
        <Sheet title="Send a tour" onClose={() => setOpen(false)}>
          <p className="muted small" style={{ margin: 0 }}>
            Adds a link to the message. Your client taps View the tour and it plays in their app.
          </p>
          {GROUPS.map((g) => (
            <div key={g} className="stack" style={{ gap: 6 }}>
              <span className="eyebrow">{g}</span>
              <div className="tourpick-list">
                {FEATURE_TOURS.filter((t) => t.group === g).map((t) => (
                  <button key={t.id} type="button" className="mini" onClick={() => add(t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Sheet>
      ) : null}
    </>
  );
}
