"use client";

import Link from "next/link";
import { useState } from "react";
import { useBrand } from "@/components/BrandProvider";

/** "Did this help?" Nothing is saved: a No just offers the next step. */
export function Helpful({ form }: { form: boolean }) {
  const { COACH_NAME } = useBrand();
  const [said, setSaid] = useState<"y" | "n" | null>(null);
  if (said === "y") return <p className="card small" style={{ margin: 0 }}>Glad that helped.</p>;
  if (said === "n")
    return (
      <div className="card stack" style={{ gap: 8 }}>
        <b>Sorry about that.</b>
        <p className="muted small" style={{ margin: 0 }}>
          {form ? "Send me a message and I'll reply within 2 working days, usually sooner." : "Ask me in Messages and I'll sort it."}
        </p>
        <Link href={form ? "/app/help/contact" : "/app/messages"} className="btn primary block">
          {form ? "Contact support" : `Message ${COACH_NAME}`}
        </Link>
      </div>
    );
  return (
    <div className="card row" style={{ justifyContent: "space-between" }}>
      <b>Did this help?</b>
      <span className="row" style={{ gap: 8 }}>
        <button type="button" className="btn small" onClick={() => setSaid("y")}>
          Yes
        </button>
        <button type="button" className="btn small" onClick={() => setSaid("n")}>
          No
        </button>
      </span>
    </div>
  );
}
