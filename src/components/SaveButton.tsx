"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

/** Everything the form would send, as one string, so we can tell if anything changed. */
function snapshot(form: HTMLFormElement | null) {
  if (!form) return "";
  const parts: string[] = [];
  new FormData(form).forEach((v, k) => parts.push(`${k}=${typeof v === "string" ? v : v.name}`));
  return parts.join("\n");
}

/**
 * Submit button for a settings form. Greyed out as "Saved" until something
 * changes, then "Save settings" (or your label), then "Saving…", then "Saved".
 * Put it inside the form; it watches the form's fields itself.
 */
export function SaveButton({ label = "Save settings", style }: { label?: string; style?: React.CSSProperties }) {
  const { pending } = useFormStatus();
  const ref = useRef<HTMLButtonElement>(null);
  const base = useRef<string | null>(null);
  const wasPending = useRef(false);
  const settling = useRef(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const form = ref.current?.form ?? null;
    if (!form) return;
    base.current = snapshot(form);
    let t: ReturnType<typeof setTimeout> | undefined;
    // Wait a tick so React has finished re-rendering (added rows, form reset) before comparing.
    const check = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (!settling.current) setDirty(snapshot(form) !== base.current);
      }, 0);
    };
    const events = ["input", "change", "click", "reset"] as const;
    events.forEach((e) => form.addEventListener(e, check));
    return () => {
      clearTimeout(t);
      events.forEach((e) => form.removeEventListener(e, check));
    };
  }, []);

  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      return;
    }
    if (!wasPending.current) return;
    wasPending.current = false;
    settling.current = true;
    // Saved: what's on screen now is the new starting point. Wait for React's form reset and fresh values.
    const t = setTimeout(() => {
      base.current = snapshot(ref.current?.form ?? null);
      settling.current = false;
      setDirty(false);
    }, 50);
    return () => {
      clearTimeout(t);
      settling.current = false;
    };
  }, [pending]);

  return (
    <button ref={ref} className="btn primary" disabled={pending || !dirty} aria-busy={pending} style={{ alignSelf: "flex-start", ...style }}>
      {pending ? "Saving…" : dirty ? label : "Saved"}
    </button>
  );
}
