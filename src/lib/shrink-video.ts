// Shrinks a set video on the phone before it uploads: 720p, about 1.5 Mbps, no sound.
// A one-minute iPhone clip drops from roughly 100 MB to about 11 MB, so it uploads quickly
// on gym signal and costs far less to store. If the phone can't re-encode, the original is used.

export const MAX_VIDEO_SECONDS = 90;
const SHORT_SIDE = 720;
const BITRATE = 1_500_000;

export class VideoTooLong extends Error {}

const TYPES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

function canShrink() {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype
  );
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.preload = "auto";
    // iPhone Safari only paints frames for videos in the page, so keep it there but out of sight.
    Object.assign(v.style, { position: "fixed", left: "-9999px", top: "0", width: "2px", height: "2px", opacity: "0", pointerEvents: "none" });
    v.onloadedmetadata = () => resolve(v);
    v.onerror = () => reject(new Error("load"));
    v.src = url;
    document.body.appendChild(v);
  });
}

/** Length of a clip in seconds, or null if the phone can't tell. */
export async function videoSeconds(file: File): Promise<number | null> {
  if (typeof document === "undefined") return null;
  const url = URL.createObjectURL(file);
  try {
    const v = await loadVideo(url);
    const d = v.duration;
    v.remove();
    return Number.isFinite(d) ? d : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Returns a smaller copy of the clip, or the original when shrinking isn't possible or doesn't help.
 * Throws VideoTooLong for clips over MAX_VIDEO_SECONDS.
 */
export async function shrinkVideo(file: File, onProgress?: (pct: number) => void): Promise<File> {
  if (!canShrink()) return file;
  const url = URL.createObjectURL(file);
  let v: HTMLVideoElement | null = null;
  try {
    v = await loadVideo(url);
    const video = v;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration > MAX_VIDEO_SECONDS + 1) throw new VideoTooLong();
    const w0 = video.videoWidth;
    const h0 = video.videoHeight;
    if (!w0 || !h0) return file;
    // Already small enough: don't spend the client's time re-encoding it.
    if (Math.min(w0, h0) <= SHORT_SIDE && file.size <= 12 * 1024 * 1024) return file;

    const scale = Math.min(1, SHORT_SIDE / Math.min(w0, h0));
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = even(w0 * scale);
    canvas.height = even(h0 * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType) return file;
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: BITRATE });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()));

    let running = true;
    const draw = () => {
      if (!running) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (duration) onProgress?.(Math.min(99, Math.round((video.currentTime / duration) * 100)));
      if ("requestVideoFrameCallback" in video) (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => void }).requestVideoFrameCallback(draw);
      else requestAnimationFrame(draw);
    };

    const ended = new Promise<void>((resolve) => {
      video.onended = () => resolve();
      // Safety net in case "ended" never fires.
      setTimeout(resolve, ((duration || MAX_VIDEO_SECONDS) + 15) * 1000);
    });
    rec.start(1000);
    await video.play();
    draw();
    await ended;
    running = false;
    rec.stop();
    stream.getTracks().forEach((t) => t.stop());
    await stopped;

    const type = mimeType.split(";")[0];
    const blob = new Blob(chunks, { type });
    // Keep the original if something went wrong or the copy isn't actually smaller.
    if (blob.size < 20_000 || blob.size >= file.size) return file;
    onProgress?.(100);
    return new File([blob], `set.${type === "video/mp4" ? "mp4" : "webm"}`, { type });
  } catch (e) {
    if (e instanceof VideoTooLong) throw e;
    return file;
  } finally {
    v?.remove();
    URL.revokeObjectURL(url);
  }
}
