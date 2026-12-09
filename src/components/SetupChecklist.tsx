"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { hideSetup, tickSetup } from "@/app/actions/onboarding";
import { isInstalled } from "@/lib/installed";
import { MANUAL_KEYS, type ManualKey, type SetupStep } from "@/lib/onboarding";

const isManual = (k: string): k is ManualKey => (MANUAL_KEYS as readonly string[]).includes(k);

function Tick({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        width: 22,
        height: 22,
        flex: "none",
        borderRadius: "50%",
        display: "inline-grid",
        placeItems: "center",
        fontSize: 13,
        fontWeight: 800,
        color: "#fff",
        background: done ? "var(--pink)" : "transparent",
        border: done ? "0" : "2px solid var(--line)",
      }}
    >
      {done ? "✓" : ""}
    </span>
  );
}

/** "Get set up" on a new coach's Dashboard. Ticks itself where it can; the rest the coach ticks. */
export function SetupChecklist({ steps, joinLink }: { steps: SetupStep[]; joinLink: string | null }) {
  const [list, setDone] = useOptimistic(steps, (cur, { key, done }: { key: string; done: boolean }) => cur.map((s) => (s.key === key ? { ...s, done } : s)));
  const [, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [gone, setGone] = useState(false);
  const left = list.filter((s) => !s.done).length;
  const homeDone = steps.find((s) => s.key === "homescreen")?.done ?? true;

  // Opened from the home screen icon: that step is done, no need to tick it by hand.
  useEffect(() => {
    if (!homeDone && isInstalled()) void tickSetup("homescreen", true);
  }, [homeDone]);

  if (gone) return null;

  const tick = (key: ManualKey, done: boolean) =>
    start(async () => {
      setDone({ key, done });
      await tickSetup(key, done);
    });

  async function copy() {
    if (!joinLink) return;
    try {
      await navigator.clipboard.writeText(joinLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the box below can still be selected by hand */
    }
    tick("share", true);
  }

  return (
    <section className="card stack" style={{ gap: 10 }} aria-label="Get set up">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Get set up</h2>
        <span className="muted small">{left ? `${list.length - left} of ${list.length} done` : "All done"}</span>
      </div>
      {list.map((s) => {
        const manual = isManual(s.key);
        const external = s.href?.startsWith("https://");
        const label = s.href ? (
          external ? (
            <a href={s.href} target="_blank" rel="noreferrer" onClick={() => s.key === "video" && tick("video", true)}>
              {s.label}
            </a>
          ) : (
            <Link href={s.href}>{s.label}</Link>
          )
        ) : (
          <span>{s.label}</span>
        );
        return (
          <div key={s.key} className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ gap: 10, alignItems: "center" }}>
              {manual ? (
                <button
                  type="button"
                  onClick={() => tick(s.key as ManualKey, !s.done)}
                  aria-label={s.done ? `Untick: ${s.label}` : `Mark done: ${s.label}`}
                  aria-pressed={s.done}
                  style={{ background: "none", border: 0, padding: 0, cursor: "pointer", display: "inline-flex" }}
                >
                  <Tick done={s.done} />
                </button>
              ) : (
                <Tick done={s.done} />
              )}
              <span className="small" style={{ flex: 1, opacity: s.done ? 0.6 : 1, textDecoration: s.done ? "line-through" : "none" }}>
                {label}
              </span>
              {s.help ? (
                <Link href={`/coach/help/${s.help}`} className="small muted">
                  How
                </Link>
              ) : null}
            </div>
            {s.key === "share" && joinLink && !s.done ? (
              <div className="row" style={{ gap: 8, paddingLeft: 32 }}>
                <input className="ctl" readOnly value={joinLink} onFocus={(e) => e.currentTarget.select()} aria-label="Your sign-up link" style={{ flex: 1, minWidth: 0 }} />
                <button type="button" className="btn" onClick={copy}>
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <Link href="/coach/help" className="small">
          Help: how everything works ›
        </Link>
        <button
          type="button"
          className="link small muted"
          onClick={() => {
            setGone(true);
            start(async () => {
              await hideSetup();
            });
          }}
        >
          {left ? "Hide this list" : "Done, hide this"}
        </button>
      </div>
    </section>
  );
}
