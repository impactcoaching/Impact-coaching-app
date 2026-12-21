"use client";

import { useState } from "react";
import { INVITE_DAYS } from "@/lib/invite-days";
import { useBrand } from "@/components/BrandProvider";

/** The link the coach sends a client they added, with quick ways to send it. */
export function InviteLink({ link, name, filled }: { link: string; name: string; filled?: boolean }) {
  const { BRAND_NAME, COACH_NAME } = useBrand();
  const [copied, setCopied] = useState(false);
  const first = name.split(" ")[0] || "there";
  const message = `Hi ${first}, I've set you up on the ${BRAND_NAME} app. ${filled ? `Tap this link to pick a password and you're in: ${link}` : `Tap this link to pick a password and fill in your details, then I'll get your plan built: ${link}`}\n\nThe link works for ${INVITE_DAYS} days.\n\n${COACH_NAME}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      <input className="ctl" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn primary" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <a className="btn" href={`mailto:?subject=${encodeURIComponent(`Your ${BRAND_NAME} app`)}&body=${encodeURIComponent(message)}`}>
          Email it
        </a>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
      </div>
      <span className="small muted">Works for {INVITE_DAYS} days, once.</span>
    </div>
  );
}
