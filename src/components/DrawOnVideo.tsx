"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import { clock, pickType } from "@/components/RecorderProvider";

type Tool = "pen" | "line" | "arrow" | "circle";
/** Points are 0 to 1 across the video, so drawings stay put whatever size the screen is. */
type Mark = { tool: Tool; color: string; pts: [number, number][] };

const TOOLS: { key: Tool; label: string; icon: string }[] = [
  { key: "pen", label: "Pen", icon: "✎" },
  { key: "line", label: "Line", icon: "╱" },
  { key: "arrow", label: "Arrow", icon: "↗" },
  { key: "circle", label: "Circle", icon: "◯" },
];
const SPEEDS = [0.25, 0.5, 1];
const FRAME = 1 / 30;
const SHORT_SIDE = 720;
const MAX_SECONDS = 5 * 60;
const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function drawMark(ctx: CanvasRenderingContext2D, m: Mark) {
  const { width: w, height: h } = ctx.canvas;
  const p = m.pts.map(([x, y]) => [x * w, y * h] as const);
  const a = p[0];
  const b = p[p.length - 1];
  if (!a || !b) return;
  const thick = Math.max(4, Math.min(w, h) * 0.011);
  const path = new Path2D();
  if (m.tool === "circle") {
    path.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
  } else {
    path.moveTo(a[0], a[1]);
    if (m.tool === "pen") p.slice(1).forEach(([x, y]) => path.lineTo(x, y));
    else path.lineTo(b[0], b[1]);
    if (m.tool === "arrow") {
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const head = Math.min(thick * 5, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.5);
      for (const turn of [-0.5, 0.5]) {
        path.moveTo(b[0], b[1]);
        path.lineTo(b[0] - head * Math.cos(angle + turn), b[1] - head * Math.sin(angle + turn));
      }
    }
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // A dark edge, so the colour shows up on a bright gym floor.
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = thick * 1.7;
  ctx.stroke(path);
  ctx.strokeStyle = m.color;
  ctx.lineWidth = thick;
  ctx.stroke(path);
}

/**
 * Full-screen form review: play a client's set video, pause it, draw on it and record the lot,
 * with the coach's voice if they want it. What's on the canvas is exactly what the client gets.
 * The result is a new video, so it outlives the 8-week tidy-up of the original.
 *
 * onDone uploads the video and returns an error to show, or nothing when it worked (the screen then closes).
 */
export function DrawOnVideo({ path, title, onDone, onClose }: { path: string; title: string; onDone: (file: File) => Promise<string | undefined>; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = useRef<Mark[]>([]);
  const current = useRef<Mark | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const dropped = useRef(false);
  const startedAt = useRef(0);

  const [src, setSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [colors, setColors] = useState(["#ff2e88", "#ffe14d", "#ffffff"]);
  const [color, setColor] = useState("#ff2e88");
  const [tool, setTool] = useState<Tool>("pen");
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [voice, setVoice] = useState(true);
  const [phase, setPhase] = useState<"ready" | "starting" | "recording" | "review">("ready");
  const [secs, setSecs] = useState(0);
  const [result, setResult] = useState<{ file: File; url: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetched as a file rather than streamed: browsers won't let a page record a video from another address.
  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    void createClient()
      .storage.from("set-videos")
      .download(path)
      .then(({ data, error: e }) => {
        if (gone) return;
        if (e || !data) return setError("That video didn't load. Check your signal, then close this and try again.");
        url = URL.createObjectURL(data);
        setSrc(url);
      });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  useEffect(() => {
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--pink").trim();
    if (accent) {
      setColors([accent, "#ffe14d", "#ffffff"]);
      setColor(accent);
    }
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);

  // Leaving the page or closing the screen mid-recording must turn the microphone off.
  useEffect(
    () => () => {
      dropped.current = true;
      if (rec.current && rec.current.state !== "inactive") rec.current.stop();
      mic.current?.getTracks().forEach((x) => x.stop());
    },
    [],
  );
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  useEffect(() => {
    if (phase === "ready") return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // The browser stops drawing when the phone locks or you switch app, so finish there and keep what's recorded.
    const hidden = () => document.hidden && stop();
    window.addEventListener("beforeunload", unload);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [phase, stop]);

  // Paint the video frame and the drawings, all the time: the recording needs fresh frames even when paused.
  useEffect(() => {
    if (!loaded || phase === "review") return;
    const v = video.current;
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!v || !c || !ctx) return;
    // The last good frame, kept so nothing flashes while the video is seeking.
    const still = document.createElement("canvas");
    still.width = c.width;
    still.height = c.height;
    const sctx = still.getContext("2d");
    let raf = 0;
    let shown = 0;
    const paint = (now: number) => {
      if (v.readyState >= 2 && !v.seeking) sctx?.drawImage(v, 0, 0, still.width, still.height);
      ctx.drawImage(still, 0, 0);
      marks.current.forEach((m) => drawMark(ctx, m));
      if (current.current) drawMark(ctx, current.current);
      if (now - shown > 100) {
        shown = now;
        setT(v.currentTime);
        if (startedAt.current) {
          const s = Math.floor((Date.now() - startedAt.current) / 1000);
          setSecs(s);
          if (s >= MAX_SECONDS) stop();
        }
      }
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [loaded, phase, stop]);

  async function onMeta() {
    const v = video.current;
    const c = canvas.current;
    if (!v || !c || !v.videoWidth || loaded) return;
    const scale = Math.min(1, SHORT_SIDE / Math.min(v.videoWidth, v.videoHeight));
    const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
    c.width = even(v.videoWidth);
    c.height = even(v.videoHeight);
    setDur(Number.isFinite(v.duration) ? v.duration : 0);
    // iPhones show nothing until a video has played, so nudge it.
    try {
      await v.play();
      v.pause();
      v.currentTime = 0;
    } catch {
      /* it will show once they press play */
    }
    setLoaded(true);
  }

  function toggle() {
    const v = video.current;
    if (!v || !loaded) return;
    if (!v.paused) return v.pause();
    if (v.ended || (dur && v.currentTime >= dur - 0.05)) v.currentTime = 0;
    v.playbackRate = speed;
    void v.play().catch(() => setPlaying(false));
  }
  function seek(to: number) {
    const v = video.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.max(0, Math.min(Math.max(0, dur - 0.05), to));
    setT(v.currentTime);
  }

  /** Where a touch lands on the video itself, allowing for the black bars around it. */
  function at(e: React.PointerEvent): [number, number] {
    const c = canvas.current!;
    const box = c.getBoundingClientRect();
    const scale = Math.min(box.width / c.width, box.height / c.height);
    const x = (e.clientX - box.left - (box.width - c.width * scale) / 2) / (c.width * scale);
    const y = (e.clientY - box.top - (box.height - c.height * scale) / 2) / (c.height * scale);
    return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
  }
  function down(e: React.PointerEvent) {
    if (!loaded || !e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    current.current = { tool, color, pts: [at(e)] };
  }
  function move(e: React.PointerEvent) {
    const m = current.current;
    if (!m || !e.isPrimary) return;
    if (m.tool === "pen") m.pts.push(at(e));
    else m.pts = [m.pts[0], at(e)];
  }
  function up(e: React.PointerEvent) {
    const m = current.current;
    if (!m || !e.isPrimary) return;
    current.current = null;
    const [x0, y0] = m.pts[0];
    // A tap plays or pauses; a drag draws.
    if (!m.pts.some(([x, y]) => Math.hypot(x - x0, y - y0) > 0.015)) return toggle();
    marks.current.push(m);
    setCount(marks.current.length);
  }
  function undo() {
    marks.current.pop();
    setCount(marks.current.length);
  }
  function clear() {
    marks.current = [];
    setCount(0);
  }

  async function record() {
    const c = canvas.current;
    if (!c || phase !== "ready") return;
    setError(null);
    video.current?.pause();
    setPhase("starting");
    dropped.current = false;
    try {
      if (voice) {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        // Closed while the browser was asking about the microphone.
        if (dropped.current) return s.getTracks().forEach((x) => x.stop());
        mic.current = s;
      }
    } catch {
      setPhase("ready");
      return setError("The microphone didn't start. Check the browser has permission to use it, or turn Voice off.");
    }
    const picture = c.captureStream(30);
    const finish = () => {
      picture.getTracks().forEach((x) => x.stop());
      mic.current?.getTracks().forEach((x) => x.stop());
      mic.current = null;
      startedAt.current = 0;
    };
    try {
      const type = pickType() || undefined;
      const r = new MediaRecorder(new MediaStream([...picture.getVideoTracks(), ...(mic.current?.getAudioTracks() ?? [])]), { mimeType: type, videoBitsPerSecond: 2_000_000 });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        finish();
        if (dropped.current) return;
        video.current?.pause();
        const base = (r.mimeType || type || "video/mp4").split(";")[0];
        const blob = new Blob(chunks, { type: base });
        if (!blob.size) {
          setPhase("ready");
          return setError("Nothing was recorded. Please try again.");
        }
        setResult({ file: new File([blob], `form.${base.includes("webm") ? "webm" : "mp4"}`, { type: base }), url: URL.createObjectURL(blob) });
        setPhase("review");
      };
      rec.current = r;
      r.start(1000);
      startedAt.current = Date.now();
      setSecs(0);
      setPhase("recording");
    } catch {
      finish();
      setPhase("ready");
      setError("This browser couldn't record. Update it, or try another one.");
    }
  }

  async function add() {
    if (!result) return;
    setAdding(true);
    setError(null);
    const e = await onDone(result.file);
    if (e) {
      setError(e);
      setAdding(false);
    } else onClose();
  }
  function again() {
    setResult(null);
    setError(null);
    clear();
    setPhase("ready");
    seek(0);
  }
  function close() {
    if (adding) return;
    if (phase !== "ready" && !confirm("Close and lose this recording?")) return;
    onClose();
  }

  if (typeof document === "undefined") return null;
  const live = phase === "recording";

  return createPortal(
    <div className="dv coach" role="dialog" aria-modal="true" aria-label={`Draw on ${title}`} onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="dv-top">
        <span className="dv-title">
          {live ? (
            <>
              <span className="recdot" aria-hidden /> <b>{clock(secs)}</b> Recording
            </>
          ) : (
            title
          )}
        </span>
        <button type="button" className="iconbtn" onClick={close} disabled={adding} aria-label="Close" autoFocus>
          ✕
        </button>
      </div>

      {phase === "review" && result ? (
        <>
          <div className="dv-stage">
            <video className="dv-result" src={result.url} controls playsInline />
          </div>
          <div className="dv-ctrl">
            {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
            <div className="dv-row">
              <button type="button" className="btn" onClick={again} disabled={adding}>
                Do it again
              </button>
              <button type="button" className="btn primary" onClick={() => void add()} disabled={adding}>
                {adding ? "Adding…" : "Add to reply"}
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* Stays in the page during the review, so Do it again is instant. */}
      <div className="dv-stage" hidden={phase === "review"}>
        {src ? (
          <video
            ref={video}
            className="dv-src"
            src={src}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={() => void onMeta()}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setError("This browser can't play that video. Try opening it on your phone.")}
          />
        ) : null}
        <canvas
          ref={canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (current.current = null)}
          aria-label="The video. Tap to play or pause, drag to draw."
        />
        {!loaded && !error ? <span className="dv-wait muted">Loading the video…</span> : null}
      </div>
      <div className="dv-ctrl" hidden={phase === "review"}>
        {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
        <input
          type="range"
          className="cv-scrub"
          min={0}
          max={dur || 1}
          step={0.01}
          value={Math.min(t, dur || 1)}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!loaded}
          aria-label="Move through the video"
          style={{ ["--p" as string]: `${dur ? (Math.min(t, dur) / dur) * 100 : 0}%` }}
        />
        <div className="dv-row">
          <button type="button" className="cv-r" onClick={() => seek(t - FRAME)} disabled={!loaded} aria-label="Back a frame">
            ‹
          </button>
          <button type="button" className="cv-play" onClick={toggle} disabled={!loaded}>
            {playing ? "❚❚ Pause" : "▶ Play"}
          </button>
          <button type="button" className="cv-r" onClick={() => seek(t + FRAME)} disabled={!loaded} aria-label="Forward a frame">
            ›
          </button>
          <div className="cv-speed" role="group" aria-label="Speed">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                onClick={() => {
                  setSpeed(s);
                  if (video.current) video.current.playbackRate = s;
                }}
              >
                {s}×
              </button>
            ))}
          </div>
          <span className="dv-time muted small">
            {fmtT(t)} / {fmtT(dur)}
          </span>
        </div>
        <div className="dv-row">
          <div className="dv-tools" role="group" aria-label="Drawing tool">
            {TOOLS.map((x) => (
              <button key={x.key} type="button" aria-pressed={tool === x.key} onClick={() => setTool(x.key)} aria-label={x.label} title={x.label}>
                {x.icon}
              </button>
            ))}
          </div>
          <div className="dv-colors" role="group" aria-label="Colour">
            {colors.map((x, i) => (
              <button key={x} type="button" aria-pressed={color === x} onClick={() => setColor(x)} aria-label={`Colour ${i + 1}`}>
                <i style={{ background: x }} />
              </button>
            ))}
          </div>
          <span className="dv-edit">
            <button type="button" className="mini" onClick={undo} disabled={!count} aria-label="Undo" title="Undo">
              ↶
            </button>
            <button type="button" className="mini" onClick={clear} disabled={!count}>
              Clear
            </button>
          </span>
        </div>
        <div className="dv-row">
          {live ? (
            <button type="button" className="btn primary dv-main" onClick={stop}>
              ■ Stop
            </button>
          ) : (
            <>
              <button type="button" className="btn" aria-pressed={voice} onClick={() => setVoice(!voice)} disabled={phase === "starting"}>
                {voice ? "🎙 Voice on" : "🔇 Voice off"}
              </button>
              <button type="button" className="btn primary dv-main" onClick={() => void record()} disabled={!loaded || phase === "starting"}>
                {phase === "starting" ? "Starting…" : "⏺ Record"}
              </button>
            </>
          )}
        </div>
        <span className="muted small dv-hint">{live ? "Tap the video to play or pause. Drag to draw." : "Tap Record, then play, pause and draw as you talk."}</span>
      </div>
    </div>,
    document.body,
  );
}
