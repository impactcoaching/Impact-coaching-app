"use client";

import { useEffect } from "react";
import { useRecorder } from "@/components/RecorderProvider";

/**
 * Record a video reply without leaving the page, like Loom.
 * Laptop: records the screen, with your face in a bubble in the corner (the bubble is on the
 * page, so it shows in the recording). Phone: a face bubble floats while you scroll; browsers
 * on phones can't record the screen, so the video is your face and voice.
 * The recording itself lives in RecorderProvider (coach layout), so it keeps going while you
 * move to the client's other pages. When you're done it comes back here through onDone.
 *
 * id: unique per reply box (e.g. the check-in id), so the video lands in the right one.
 */
export function VideoRecorder({
  id,
  back = "Back to check-in",
  onDone,
  disabled,
}: {
  id: string;
  back?: string;
  onDone: (file: File) => void;
  disabled?: boolean;
}) {
  const r = useRecorder();

  // A finished video for this box (straight away, or after coming back from another page).
  useEffect(() => {
    if (r.ready !== id) return;
    const f = r.take(id);
    if (f) onDone(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.ready, id]);

  if (!r.supported) return null;
  const busy = disabled || r.phase !== "idle";
  const mine = r.owner === id && r.phase !== "idle" && r.phase !== "review";

  return (
    <>
      {mine ? (
        <span className="chip pink" aria-live="polite">
          ⏺ {r.phase === "paused" ? "Paused" : "Recording"}, use the bar at the
          top
        </span>
      ) : r.canScreen ? (
        <>
          <button
            className="btn"
            type="button"
            onClick={() => r.begin(id, "screen", back)}
            disabled={busy}
          >
            ⏺ Record screen + face
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => r.begin(id, "face", back)}
            disabled={busy}
          >
            🙂 Face only
          </button>
        </>
      ) : (
        <button
          className="btn"
          type="button"
          onClick={() => r.begin(id, "face", back)}
          disabled={busy}
        >
          ⏺ Record while you scroll
        </button>
      )}
      {r.error?.owner === id ? (
        <p
          className="alert error small"
          style={{ flexBasis: "100%", margin: 0 }}
        >
          {r.error.text}
        </p>
      ) : null}
    </>
  );
}
