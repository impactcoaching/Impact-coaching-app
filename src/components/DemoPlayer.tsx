"use client";

import { createPortal } from "react-dom";

import { useEffect, useRef, useState } from "react";
import { getDemo } from "@/app/actions/demos";
import type { Demo } from "@/lib/demos";
import { useBrand } from "@/components/BrandProvider";

/** Side panel that plays an exercise demo without leaving the app. */
export function DemoPlayer({ exerciseId, name, cues, onClose }: { exerciseId: string; name: string; cues?: string | null; onClose: () => void }) {
  const { COACH_NAME } = useBrand();
  const [demo, setDemo] = useState<Demo | null>(null);

  useEffect(() => {
    let live = true;
    getDemo(exerciseId)
      .then((d) => live && setDemo(d))
      .catch(() => live && setDemo({ kind: "none", reason: "The demo isn't loading just now. Check your signal and try again." }));
    return () => {
      live = false;
    };
  }, [exerciseId]);

  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel sheet" role="dialog" aria-label={`${name} demo`}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="panel-head">
          <div>
            <span className="eyebrow">Demo</span>
            <h2>{name}</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="demo-frame">
          {!demo ? <p className="muted small">Loading the demo…</p> : null}
          {demo?.kind === "video" ? (
            <video key={demo.src} src={demo.src} poster={demo.poster ?? undefined} controls playsInline autoPlay muted loop preload="auto" />
          ) : null}
          {demo?.kind === "embed" ? (
            <YouTubeLoop src={demo.src} start={demo.start} title={`${name} demo`} />
          ) : null}
          {demo?.kind === "link" ? (
            <a className="btn primary" href={demo.href} target="_blank" rel="noopener noreferrer">
              Open the demo
            </a>
          ) : null}
          {demo?.kind === "none" ? <p className="muted small">{demo.reason}</p> : null}
        </div>
        {demo?.kind === "video" && demo.watermarked ? <p className="small muted" style={{ margin: 0 }}>Preview quality. Full quality comes with the paid WorkoutX plan.</p> : null}

        {cues ? (
          <div className="stack" style={{ gap: 6 }}>
            <span className="eyebrow">{COACH_NAME}&apos;s cues</span>
            <p style={{ margin: 0, whiteSpace: "pre-line" }}>{cues}</p>
          </div>
        ) : null}
      </aside>
    </>,
    document.body,
  );
}

const YT_ORIGIN = "https://www.youtube-nocookie.com";

/** A YouTube demo that loops its clip (start to end) instead of finishing on YouTube's suggestions. */
function YouTubeLoop({ src, start, title }: { src: string; start: number; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [full, setFull] = useState<string | null>(null);

  useEffect(() => {
    setFull(`${src}&origin=${encodeURIComponent(window.location.origin)}`);
  }, [src]);

  useEffect(() => {
    const send = (msg: object) => ref.current?.contentWindow?.postMessage(JSON.stringify(msg), YT_ORIGIN);
    function onMessage(e: MessageEvent) {
      if (e.origin !== YT_ORIGIN || e.source !== ref.current?.contentWindow) return;
      let data: { event?: string; info?: unknown };
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const state =
        data.event === "onStateChange"
          ? data.info
          : data.event === "infoDelivery" && data.info && typeof data.info === "object"
            ? (data.info as { playerState?: number }).playerState
            : undefined;
      if (state === 0) {
        send({ event: "command", func: "seekTo", args: [start, true] });
        send({ event: "command", func: "playVideo", args: [] });
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [start]);

  if (!full) return null;
  return (
    <iframe
      ref={ref}
      src={full}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      onLoad={() => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT_ORIGIN)}
    />
  );
}
