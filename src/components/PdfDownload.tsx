"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icons";
import { useBrand } from "@/components/BrandProvider";

type Theme = "light" | "dark";
type Format = "pdf" | "png";
type State = { step: "pick" } | { step: "making" } | { step: "ready"; files: File[] } | { step: "error"; message: string };

/** The file name the server gave, from Content-Disposition. */
export function fileName(res: Response, short: string) {
  const cd = res.headers.get("Content-Disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch {}
  }
  return /filename="([^"]+)"/i.exec(cd)?.[1] ?? `${short} plan.pdf`;
}

/** Phones and tablets get the share sheet (Save to Files or Photos, Print, WhatsApp...). Computers download the file. */
export const canShareFiles = (files: File[]) =>
  typeof navigator !== "undefined" && !!navigator.canShare && matchMedia("(pointer: coarse)").matches && navigator.canShare({ files });

export function saveFile(f: File) {
  const url = URL.createObjectURL(f);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Turns the PDF into one PNG per page, in the browser (pdf.js, loaded only when someone picks Image).
 * Pages are drawn at twice A4 size so they stay sharp on a phone.
 */
async function pdfToPngs(pdf: Blob, pdfName: string): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) }).promise;
  const base = pdfName.replace(/\.pdf$/i, "");
  const files: File[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const png = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
      if (!png) throw new Error("no image");
      const name = doc.numPages > 1 ? `${base} (page ${i} of ${doc.numPages}).png` : `${base}.png`;
      files.push(new File([png], name, { type: "image/png" }));
      page.cleanup();
    }
  } finally {
    void doc.destroy();
  }
  return files;
}

/**
 * Save a plan as a PDF or as images. By default it's a small round download arrow; pass `label` text with
 * `text` to show a normal button instead (coach pages). The sheet asks PDF or image, and on brand or print-friendly,
 * makes the file, then hands it to the phone's share sheet or downloads it on a computer.
 * The PDF is fetched from inside the app (not opened as a link) because iPhone home-screen apps
 * can't download files from a link: they show an empty "Zero KB" file.
 */
export function PdfDownload({ href, label = "Download", title, text, primary }: { href: string; label?: string; title?: string; text?: boolean; primary?: boolean }) {
  const { BRAND_SHORT } = useBrand();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ step: "pick" });
  const [format, setFormat] = useState<Format>("pdf");
  const [theme, setTheme] = useState<Theme>("dark");
  const heading = title ?? label;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const finish = () => {
    setOpen(false);
    setState({ step: "pick" });
  };

  async function make() {
    setState({ step: "making" });
    let res: Response;
    try {
      res = await fetch(`${href}${href.includes("?") ? "&" : "?"}theme=${theme}`, { cache: "no-store" });
    } catch {
      setState({ step: "error", message: "Couldn't reach the app. Check your signal and try again." });
      return;
    }
    const type = res.headers.get("Content-Type") ?? "";
    if (!res.ok || !type.includes("pdf")) {
      const msg = type.includes("text/plain") ? (await res.text()).slice(0, 200) : "";
      setState({ step: "error", message: msg || `Couldn't make your file (error ${res.status}). Please try again.` });
      return;
    }
    const blob = await res.blob();
    if (!blob.size) {
      setState({ step: "error", message: "The file came back empty. Please try again." });
      return;
    }
    const name = fileName(res, BRAND_SHORT);
    let files: File[];
    if (format === "png") {
      try {
        files = await pdfToPngs(blob, name);
      } catch {
        setState({ step: "error", message: "Couldn't turn it into an image on this device. Try the PDF instead." });
        return;
      }
    } else {
      files = [new File([blob], name, { type: "application/pdf" })];
    }
    if (canShareFiles(files)) {
      // Sharing needs a fresh tap, so show a button for it.
      setState({ step: "ready", files });
    } else {
      files.forEach(saveFile);
      finish();
    }
  }

  async function share(files: File[]) {
    try {
      await navigator.share({ files, title: files[0].name.replace(/\.(pdf|png)$/, "") });
      finish();
    } catch (e) {
      // Closing the share sheet isn't an error. Anything else: fall back to a plain download.
      if ((e as Error)?.name !== "AbortError") files.forEach(saveFile);
    }
  }

  const making = state.step === "making";
  const openSheet = () => {
    setState({ step: "pick" });
    setOpen(true);
  };

  return (
    <>
      {text ? (
        <button type="button" className={`btn${primary ? " primary" : ""}`} onClick={openSheet}>
          {label}
        </button>
      ) : (
        <button type="button" className="ibtn" aria-label={label} title={label} onClick={openSheet}>
          {Icon.download}
        </button>
      )}
      {open
        ? createPortal(
            <div className="pdfsheet-back" onClick={finish}>
              <div className="pdfsheet" role="dialog" aria-modal="true" aria-label={heading} onClick={(e) => e.stopPropagation()}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h3>{heading}</h3>
                  <button type="button" className="link" onClick={finish}>
                    Close
                  </button>
                </div>
                {state.step === "ready" ? (
                  <>
                    <p className="muted small" style={{ margin: 0 }}>
                      {format === "png"
                        ? `Ready. Save ${state.files.length > 1 ? `the ${state.files.length} images` : "it"} to Photos or send ${state.files.length > 1 ? "them" : "it"} on.`
                        : "Ready. Save it to Files, print it or send it on."}
                    </p>
                    <button type="button" className="btn primary block" onClick={() => share(state.files)}>
                      {format === "png" ? (state.files.length > 1 ? "Save or share the images" : "Save or share the image") : "Save or print the PDF"}
                    </button>
                  </>
                ) : (
                  <>
                    {state.step === "error" ? (
                      <p className="alert error" role="alert" style={{ margin: 0 }}>
                        {state.message}
                      </p>
                    ) : null}
                    <span className="seg-lbl">Format</span>
                    <div className="seg2" role="group" aria-label="Format">
                      <button type="button" aria-pressed={format === "pdf"} disabled={making} onClick={() => setFormat("pdf")}>
                        PDF<small>To print or keep</small>
                      </button>
                      <button type="button" aria-pressed={format === "png"} disabled={making} onClick={() => setFormat("png")}>
                        Image (PNG)<small>Saves to Photos</small>
                      </button>
                    </div>
                    <span className="seg-lbl">Style</span>
                    <div className="seg2" role="group" aria-label="Style">
                      <button type="button" aria-pressed={theme === "dark"} disabled={making} onClick={() => setTheme("dark")}>
                        On brand<small>Black pages</small>
                      </button>
                      <button type="button" aria-pressed={theme === "light"} disabled={making} onClick={() => setTheme("light")}>
                        Print-friendly<small>White pages</small>
                      </button>
                    </div>
                    <button type="button" className="btn primary block" disabled={making} onClick={make}>
                      <span style={{ width: 18, height: 18, display: "inline-flex" }}>{Icon.download}</span>
                      {making ? (format === "png" ? "Making your image..." : "Making your PDF...") : "Save"}
                    </button>
                  </>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
