"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { LeadResult } from "@/app/actions/leads";

/** Submit button that greys out while saving, so a double tap can't send twice. */
export function PendingButton({ className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button {...rest} className={className} disabled={pending} aria-busy={pending}>
      {children}
    </button>
  );
}

/** One button that saves, then moves to another page once the save is back. Says so if it didn't save. */
export function SaveThenGo({ action, fields, to, className, children }: { action: (f: FormData) => Promise<LeadResult>; fields: Record<string, string | number>; to: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Plain state, not a transition, so the move to the next page never waits on the save.
  const go = async () => {
    setPending(true);
    setError(null);
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.set(k, String(v)));
    const r = await action(form).catch(() => ({ error: "That didn't save. Check your connection and try again." }));
    if ("error" in r) {
      setError(r.error);
      setPending(false);
    } else router.push(to);
  };
  return (
    <>
      <button type="button" className={className} disabled={pending} aria-busy={pending} onClick={go}>
        {children}
      </button>
      {error ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </>
  );
}
