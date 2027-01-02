"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { replyCheckin } from "@/app/actions/checkins";
import { uploadFile } from "@/lib/upload";
import { VideoRecorder } from "@/components/VideoRecorder";
import { DrawOnVideo } from "@/components/DrawOnVideo";
import { useRecorder } from "@/components/RecorderProvider";
import { createClient } from "@/lib/supabase/client";
import type { ReplyClip } from "@/components/ReplyClips";
import type { FormClip } from "@/lib/set-videos-server";

const MAX_DRAWN = 6;

/** Reply to a check-in with text, a video, their form videos drawn on, or any mix. Record in the page (screen + face on a laptop, face bubble on a phone) or pick a file. */
export function ReplyForm({ checkinId, clientId, clientFirst, formClips }: { checkinId: string; clientId: string; clientFirst: string; formClips: FormClip[] }) {
  const [text, setText] = useState("");
  const [video, setVideo] = useState<{ path?: string; name: string; uploading: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);
  // Keep what you've typed if you pop to their Nutrition or Training page mid-recording.
  const draftKey = `reply-draft-${checkinId}`;
  useEffect(() => {
    const d = sessionStorage.getItem(draftKey);
    if (d) setText(d);
  }, [draftKey]);
  useEffect(() => {
    if (text) sessionStorage.setItem(draftKey, text);
    else sessionStorage.removeItem(draftKey);
  }, [text, draftKey]);

  // Drawn-on form videos already uploaded, kept the same way.
  const [drawn, setDrawn] = useState<ReplyClip[]>([]);
  const [drawing, setDrawing] = useState<FormClip | null>(null);
  const recorder = useRecorder();
  const drawnKey = `reply-drawn-${checkinId}`;
  useEffect(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(drawnKey) ?? "[]");
      if (Array.isArray(d) && d.length) setDrawn(d);
    } catch {
      /* start fresh */
    }
  }, [drawnKey]);
  function saveDrawn(next: ReplyClip[]) {
    setDrawn(next);
    if (next.length) sessionStorage.setItem(drawnKey, JSON.stringify(next));
    else sessionStorage.removeItem(drawnKey);
  }
  async function addDrawn(clip: FormClip, file: File) {
    const r = await uploadFile("checkin-replies", clientId, file, 200);
    if (r.error || !r.path) return r.error ?? "The upload didn't work. Please try again.";
    saveDrawn([...drawn, { path: r.path, title: clip.title }]);
  }
  function removeDrawn(path: string) {
    saveDrawn(drawn.filter((d) => d.path !== path));
    void createClient().storage.from("checkin-replies").remove([path]);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setVideo({ name: file.name, uploading: true });
    const r = await uploadFile("checkin-replies", clientId, file, 200);
    if (r.error || !r.path) {
      setVideo(null);
      setError(r.error ?? "Upload failed.");
    } else setVideo({ name: file.name, path: r.path, uploading: false });
  }

  function send() {
    setError(null);
    start(async () => {
      const r = await replyCheckin({ id: checkinId, reply: text.trim() || null, video_path: video?.path ?? null, clips: drawn });
      if (r.error) setError(r.error);
      else {
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem(drawnKey);
      }
    });
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <label className="field">
        <span>Your reply to {clientFirst}</span>
        <textarea className="ctl" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="What went well, what to change this week" />
      </label>
      {formClips.length ? (
        <div className="stack" style={{ gap: 6 }}>
          <b className="small">{clientFirst}&apos;s form videos</b>
          <ul className="fc-list">
            {formClips.map((c) => (
              <li key={c.path}>
                <span>
                  {c.title}
                  <small className="muted">{c.date}</small>
                </span>
                <button className="mini pink" type="button" onClick={() => setDrawing(c)} disabled={recorder.phase !== "idle" || drawn.length >= MAX_DRAWN} aria-label={`Draw on ${c.title}, ${c.date}`}>
                  ✎ Draw
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {drawn.length ? (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-live="polite">
          {drawn.map((d) => (
            <span key={d.path} className="chip pink">
              ✎ {d.title} added
              <button type="button" className="fc-x" onClick={() => removeDrawn(d.path)} disabled={busy} aria-label={`Remove ${d.title}`}>
                ✕
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {drawing ? <DrawOnVideo path={drawing.path} title={drawing.title} onDone={(f) => addDrawn(drawing, f)} onClose={() => setDrawing(null)} /> : null}
      <input ref={ref} type="file" accept="video/*" hidden onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {video?.uploading ? (
          <span className="btn" aria-live="polite">Uploading video…</span>
        ) : video?.path ? (
          <span className="chip pink">🎥 Video added ✓</span>
        ) : null}
        <VideoRecorder id={`checkin-${checkinId}`} onDone={(f) => void onFile(f)} disabled={video?.uploading} />
        <button className="btn" type="button" onClick={() => ref.current?.click()} disabled={video?.uploading}>
          {video?.path ? "Change video" : "Upload a video"}
        </button>
        <button className="btn primary" type="button" onClick={send} disabled={busy || video?.uploading || (!text.trim() && !video?.path && !drawn.length)}>
          {busy ? "Sending…" : `Send to ${clientFirst}`}
        </button>
      </div>
      <span className="muted small">Record here and talk them through it, up to 10 minutes. You can flick to their Nutrition, Training or Diary while it records. Or upload a video up to 200 MB. Bigger files take longer to upload on mobile data.</span>
      {error ? <p className="alert error small">{error}</p> : null}
    </div>
  );
}
