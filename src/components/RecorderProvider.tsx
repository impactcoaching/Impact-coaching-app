"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

type Kind = "screen" | "face";
type Phase = "idle" | "starting" | "recording" | "paused" | "review";

const MAX_BYTES = 195 * 1024 * 1024; // stays under the 200 MB upload limit
const MAX_SECONDS = 10 * 60;
const TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export function pickType() {
  if (typeof MediaRecorder === "undefined") return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

type Ctx = {
  supported: boolean;
  canScreen: boolean;
  phase: Phase;
  /** Which recorder button started the current recording. */
  owner: string | null;
  error: { owner: string; text: string } | null;
  begin: (owner: string, kind: Kind, backLabel: string) => void;
  /** A finished video waiting for its recorder button's page, or null. Taking it clears it. */
  take: (owner: string) => File | null;
  ready: string | null;
};

const RecorderContext = createContext<Ctx | null>(null);

export function useRecorder() {
  const c = useContext(RecorderContext);
  if (!c) throw new Error("useRecorder must sit inside <RecorderProvider>");
  return c;
}

/**
 * Keeps a video reply recording while the coach moves around the coach pages, like Loom.
 * It lives in the coach layout, so going from the check-in to the client's Nutrition, Training
 * or Diary tab doesn't stop it. The bar at the top has the timer, Pause, Stop and a way back.
 * Leaving the coach area or closing the tab asks first, because that would lose the video.
 */
export function RecorderProvider({ children, area = "/coach" }: { children: React.ReactNode; area?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [supported, setSupported] = useState(true);
  const [canScreen, setCanScreen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [kind, setKind] = useState<Kind>("face");
  const [owner, setOwner] = useState<string | null>(null);
  const [back, setBack] = useState<{
    path: string;
    url: string;
    label: string;
  } | null>(null);
  const [secs, setSecs] = useState(0);
  const [side, setSide] = useState<"right" | "left">("right");
  const [error, setError] = useState<Ctx["error"]>(null);
  const [result, setResult] = useState<{ file: File; url: string } | null>(
    null,
  );
  const [ready, setReady] = useState<{ owner: string; file: File } | null>(
    null,
  );

  const cam = useRef<MediaStream | null>(null);
  const screen = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const bytes = useRef(0);
  const done = useRef(0); // seconds recorded before the latest resume
  const since = useRef(0); // when the latest stretch of recording began
  const bubble = useRef<HTMLVideoElement>(null);
  const cancelled = useRef(false);
  const live =
    phase === "starting" || phase === "recording" || phase === "paused";

  useEffect(() => {
    const md = navigator.mediaDevices;
    setSupported(!!md?.getUserMedia && pickType() !== null);
    setCanScreen(
      typeof md?.getDisplayMedia === "function" &&
        !window.matchMedia("(pointer: coarse)").matches,
    );
  }, []);

  const elapsed = () =>
    done.current +
    (since.current ? Math.floor((Date.now() - since.current) / 1000) : 0);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);

  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => {
      const s = elapsed();
      setSecs(s);
      if (s >= MAX_SECONDS) stop();
    }, 500);
    return () => clearInterval(t);
  }, [phase, stop]);

  // Show the camera in the bubble once it's on screen.
  useEffect(() => {
    if (
      bubble.current &&
      cam.current &&
      bubble.current.srcObject !== cam.current
    ) {
      bubble.current.srcObject = cam.current;
      void bubble.current.play().catch(() => {});
    }
  });

  useEffect(() => () => release(), []);

  // Closing the tab, reloading or leaving the coach area would lose the video: ask first.
  useEffect(() => {
    if (!live && phase !== "review") return;
    const msg = "You're recording a video reply. Leave and lose it?";
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      const a = (e.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (
        !a ||
        (a.target && a.target !== "_self") ||
        a.hasAttribute("download")
      )
        return;
      const u = new URL(a.href, location.href);
      if (u.origin === location.origin && u.pathname.startsWith(area))
        return;
      if (!confirm(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      } else drop();
    };
    const submit = (e: SubmitEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.("[data-leaves-coach]"))
        return;
      if (!confirm(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      } else drop();
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
      document.removeEventListener("submit", submit, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, phase, area]);

  function release() {
    for (const s of [cam.current, screen.current])
      s?.getTracks().forEach((t) => t.stop());
    cam.current = null;
    screen.current = null;
  }

  async function begin(who: string, k: Kind, backLabel: string) {
    if (phase !== "idle") return;
    setError(null);
    setKind(k);
    setOwner(who);
    setBack({
      path: location.pathname,
      url: location.pathname + location.search,
      label: backLabel,
    });
    setPhase("starting");
    cancelled.current = false;
    const fail = (text: string) => {
      release();
      setPhase("idle");
      setError({ owner: who, text });
    };
    try {
      cam.current = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: k === "face" ? 720 : 480 },
          height: { ideal: k === "face" ? 1280 : 480 },
        },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      return fail(
        "The camera or microphone didn't start. Check the browser has permission to use them, then try again.",
      );
    }
    let stream: MediaStream;
    if (k === "screen") {
      try {
        screen.current = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 24 },
          audio: false,
          // Chrome: offer "this tab" first, so the pages and your face bubble are what gets recorded.
          preferCurrentTab: true,
          selfBrowserSurface: "include",
        } as DisplayMediaStreamOptions);
      } catch {
        return fail(
          "Screen sharing was cancelled. Pick this tab when the browser asks, so the client sees what you're showing.",
        );
      }
      const v = screen.current.getVideoTracks()[0];
      v.addEventListener("ended", () => stop()); // the browser's own "Stop sharing" button
      stream = new MediaStream([v, ...cam.current.getAudioTracks()]);
    } else {
      stream = cam.current;
    }

    const type = pickType() || undefined;
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(stream, {
        mimeType: type,
        videoBitsPerSecond: k === "screen" ? 2_500_000 : 2_000_000,
      });
    } catch {
      r = new MediaRecorder(stream);
    }
    chunks.current = [];
    bytes.current = 0;
    r.ondataavailable = (e) => {
      if (!e.data.size) return;
      chunks.current.push(e.data);
      bytes.current += e.data.size;
      if (bytes.current > MAX_BYTES) stop();
    };
    r.onstop = () => {
      release();
      setSecs(elapsed());
      since.current = 0;
      if (cancelled.current) {
        setPhase("idle");
        return;
      }
      const base = (r.mimeType || type || "video/mp4").split(";")[0];
      const blob = new Blob(chunks.current, { type: base });
      const ext = base.includes("webm") ? "webm" : "mp4";
      const file = new File(
        [blob],
        `reply-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.${ext}`,
        { type: base },
      );
      setResult({ file, url: URL.createObjectURL(blob) });
      setPhase("review");
    };
    rec.current = r;
    r.start(1000);
    done.current = 0;
    since.current = Date.now();
    setSecs(0);
    setPhase("recording");
  }

  function pause() {
    const r = rec.current;
    if (!r || r.state !== "recording" || typeof r.pause !== "function") return;
    r.pause();
    done.current = elapsed();
    since.current = 0;
    setSecs(done.current);
    setPhase("paused");
  }

  function resume() {
    const r = rec.current;
    if (!r || r.state !== "paused") return;
    r.resume();
    since.current = Date.now();
    setPhase("recording");
  }

  /** Stop without keeping anything (Cancel, or leaving the coach area). */
  function drop() {
    cancelled.current = true;
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    else release();
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setPhase("idle");
  }

  function discard() {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setPhase("idle");
  }

  function use() {
    if (!result || !owner) return;
    setReady({ owner, file: result.file });
    URL.revokeObjectURL(result.url);
    setResult(null);
    setPhase("idle");
    // Take you back to where you pressed Record, with the video added to the reply.
    if (back && location.pathname + location.search !== back.url)
      router.push(back.url);
  }

  // A ref, so a video is only ever handed over once (React may run effects twice in development).
  const readyRef = useRef<typeof ready>(null);
  readyRef.current = ready;
  const take = useCallback((who: string) => {
    const r = readyRef.current;
    if (!r || r.owner !== who) return null;
    readyRef.current = null;
    setReady(null);
    return r.file;
  }, []);

  const away = back && pathname !== back.path;
  const canPause =
    typeof MediaRecorder !== "undefined" &&
    typeof MediaRecorder.prototype?.pause === "function";

  return (
    <RecorderContext.Provider
      value={{
        supported,
        canScreen,
        phase,
        owner,
        error,
        begin: (o, k, l) => void begin(o, k, l),
        take,
        ready: ready?.owner ?? null,
      }}
    >
      {children}

      {live && typeof document !== "undefined"
        ? createPortal(
            <>
              <div className="recbar" role="status">
                <span
                  className={`recdot${phase === "paused" ? " paused" : ""}`}
                  aria-hidden
                />
                <b>{phase === "starting" ? "Starting…" : clock(secs)}</b>
                <span className="muted small recnote">
                  {phase === "paused"
                    ? "Paused"
                    : away
                      ? "Still recording"
                      : kind === "screen"
                        ? "Flick through their pages, it's all recorded"
                        : "Flick through their pages while you talk"}
                </span>
                {away && back ? (
                  <Link className="btn small" href={back.url}>
                    ↩ {back.label}
                  </Link>
                ) : null}
                {canPause ? (
                  <button
                    className="btn small"
                    type="button"
                    onClick={phase === "paused" ? resume : pause}
                    disabled={phase === "starting"}
                    aria-label={
                      phase === "paused"
                        ? "Carry on recording"
                        : "Pause recording"
                    }
                  >
                    {phase === "paused" ? "▶" : "❚❚"}
                  </button>
                ) : null}
                <button
                  className="btn small"
                  type="button"
                  onClick={drop}
                  aria-label="Cancel recording"
                >
                  ✕
                </button>
                <button
                  className="btn small primary"
                  type="button"
                  onClick={stop}
                  disabled={phase === "starting"}
                >
                  Stop
                </button>
              </div>
              <button
                type="button"
                className={`recbubble ${side}`}
                onClick={() => setSide(side === "right" ? "left" : "right")}
                aria-label="Move the camera bubble to the other side"
              >
                <video ref={bubble} muted playsInline autoPlay />
              </button>
            </>,
            document.body,
          )
        : null}

      {phase === "review" && result
        ? createPortal(
            <div
              className="recreview"
              role="dialog"
              aria-label="Check your video"
            >
              <div className="card stack" style={{ gap: 12 }}>
                <h2 style={{ margin: 0 }}>Happy with it?</h2>
                <video src={result.url} controls playsInline />
                <span className="muted small">
                  {clock(secs)} · {(result.file.size / 1024 / 1024).toFixed(0)}{" "}
                  MB
                </span>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <button className="btn primary" type="button" onClick={use}>
                    {away && back
                      ? `Use it, ${back.label.toLowerCase()}`
                      : "Use this video"}
                  </button>
                  <button className="btn" type="button" onClick={discard}>
                    Bin it
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </RecorderContext.Provider>
  );
}
