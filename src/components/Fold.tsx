"use client";

import { useEffect, useRef } from "react";

/**
 * A card that opens and closes, with a one-line summary on the bar. Each one remembers being opened or
 * closed on this device (Adam, 2 Dec NZ), so the Overview stays the way he likes it on phone and laptop.
 */
export function Fold({
  id,
  title,
  sum,
  open = false,
  tone,
  wide,
  children,
}: {
  id: string;
  title: string;
  sum?: React.ReactNode;
  open?: boolean;
  tone?: "warn" | "danger";
  wide?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const key = `fold:${id}`;
  useEffect(() => {
    try {
      const v = localStorage.getItem(key);
      if (v != null && ref.current) ref.current.open = v === "1";
    } catch {}
  }, [key]);
  return (
    <details
      ref={ref}
      className={`card fold${tone ? ` ${tone}` : ""}${wide ? " wide" : ""}`}
      open={open}
      onToggle={(e) => {
        try {
          localStorage.setItem(key, (e.currentTarget as HTMLDetailsElement).open ? "1" : "0");
        } catch {}
      }}
    >
      <summary>
        <h2>{title}</h2>
        {sum ? <span className="sum">{sum}</span> : null}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
