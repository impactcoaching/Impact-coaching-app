"use client";

import { useState } from "react";
import { FEATURE_TOURS, tourText, type FeatureTourId } from "@/lib/tours";

/** "+ Tour" for coach message boxes: adds a link that opens a short feature tour in the client's app. */
export function TourLinkButton({ onInsert, className = "iconbtn" }: { onInsert: (text: string) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const add = (id: FeatureTourId) => {
    onInsert(tourText(id, window.location.origin));
    setOpen(false);
  };
  return (
    <span className="tourpick">
      <button type="button" className={className} onClick={() => (FEATURE_TOURS.length === 1 ? add(FEATURE_TOURS[0].id) : setOpen(!open))} aria-label="Add a feature tour link" title="Add a feature tour link">
        {className === "iconbtn" ? "🧭" : "+ tour link"}
      </button>
      {open ? (
        <span className="tourpick-menu" role="menu">
          {FEATURE_TOURS.map((t) => (
            <button key={t.id} type="button" role="menuitem" onClick={() => add(t.id)}>
              {t.label}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
