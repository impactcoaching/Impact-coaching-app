"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Food packets use these. Leaving out QR and the rest keeps the reader fast.
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"] as const;

let prepared = false;

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/**
 * Android Chrome has a barcode reader built in. iPhone Safari doesn't, so there we load
 * a small open source reader (ZXing) from our own site. Nothing is sent anywhere: the
 * camera picture stays on the phone, only the number comes back.
 */
async function makeDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } })
    .BarcodeDetector;
  if (Native?.getSupportedFormats) {
    try {
      const have = await Native.getSupportedFormats();
      if (FORMATS.every((f) => have.includes(f))) return new Native({ formats: [...FORMATS] });
    } catch {
      // fall through to our own reader
    }
  }
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  if (!prepared) {
    // Serve the reader from our own site rather than a public CDN (copied there by scripts/copy-zxing.mjs).
    prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/zxing/${path}` : prefix + path) },
    });
    prepared = true;
  }
  return new BarcodeDetector({ formats: [...FORMATS] }) as unknown as Detector;
}

function cameraError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError")
    return "The camera is blocked for this app. On iPhone, tap aA in the Safari address bar, then Website Settings, and allow Camera. Or type the number under the barcode instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "We couldn't find a camera on this device. Type the number under the barcode instead.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it and try again.";
  return "The camera didn't start. Type the number under the barcode instead.";
}

/** Full screen camera view that reads a food barcode and hands back the number. */
export function BarcodeScanner({ onCode, onClose, onType }: { onCode: (code: string) => void; onClose: () => void; onType: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState<null | boolean>(null); // null = phone has no torch control
  const track = useRef<MediaStreamTrack | null>(null);
  const done = useRef(false);
  const cb = useRef(onCode);
  cb.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setError("This browser can't use the camera. Type the number under the barcode instead.");
      try {
        // Start the reader download alongside the camera so it's ready sooner.
        const detectorP = makeDetector();
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        track.current = stream.getVideoTracks()[0] ?? null;
        const caps = (track.current?.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) setTorch(false);
        const detector = await detectorP;
        if (stopped) return;
        setReady(true);

        // Read a few times a second. Ask for the same number twice in a row so a
        // half-seen barcode can't log the wrong food.
        let last = "";
        const tick = async () => {
          if (stopped || done.current) return;
          try {
            if (v.readyState >= 2) {
              const hits = await detector.detect(v);
              const code = hits.map((h) => h.rawValue.replace(/\D/g, "")).find((c) => c.length >= 8);
              if (code && code === last) {
                done.current = true;
                navigator.vibrate?.(40);
                stream?.getTracks().forEach((t) => t.stop());
                return cb.current(code);
              }
              last = code ?? last;
            }
          } catch {
            // a frame that can't be read is normal; keep going
          }
          timer = setTimeout(tick, 180);
        };
        tick();
      } catch (e) {
        if (!stopped) setError(cameraError(e));
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function toggleTorch() {
    const t = track.current;
    if (!t || torch == null) return;
    try {
      await t.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  return createPortal(
    <div className="scanner" role="dialog" aria-label="Scan a barcode">
      <video ref={video} playsInline muted autoPlay />
      <div className="scanner-shade" aria-hidden />
      <div className="scanner-top">
        <button className="iconbtn" onClick={onClose} aria-label="Close">
          ✕
        </button>
        {torch != null ? (
          <button className={`mini${torch ? " done" : ""}`} onClick={toggleTorch}>
            {torch ? "Torch on" : "Torch"}
          </button>
        ) : null}
      </div>
      <div className={`scanner-frame${ready ? " live" : ""}`} aria-hidden>
        <span className="scanner-line" />
      </div>
      <div className="scanner-foot">
        {error ? (
          <p className="alert error small">{error}</p>
        ) : (
          <p className="scanner-hint">{ready ? "Hold the barcode in the frame. It reads on its own." : "Starting the camera…"}</p>
        )}
        <button className="btn" onClick={onType}>
          Type the number instead
        </button>
      </div>
    </div>,
    document.body,
  );
}
