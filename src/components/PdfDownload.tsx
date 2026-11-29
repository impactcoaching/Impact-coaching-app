"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Theme = "light" | "dark";
type State = { step: "pick" } | { step: "making"; theme: Theme } | { step: "ready"; file: File } | { step: "error"; message: string };

const CHOICES: { theme: Theme; title: string; sub: string }[] = [
  { theme: "light", title: "Print-friendly", sub: "White pages, light on ink" },
  { theme: "dark", title: "On brand", sub: "Black pages, best on a phone" },
];

/** The file name the server gave, from Content-Disposition. */
function fileName(res: Response) {
  const cd = res.headers.get("Content-Disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch {}
  }
  return /filename="([^"]+)"/i.exec(cd)?.[1] ?? "Impact plan.pdf";
}

/** Phones and tablets get the share sheet (Save to Files, Print, WhatsApp...). Computers download the file. */
const canShareFile = (f: File) => typeof navigator !== "undefined" && !!navigator.canShare && matchMedia("(pointer: coarse)").matches && navigator.canShare({ files: [f] });

function saveFile(f: File) {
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
 * A PDF button. It opens a sheet to pick white (print-friendly) or black (on brand), makes the PDF,
 * then hands it to the phone's share sheet or downloads it on a computer.
 * The PDF is fetched from inside the app (not opened as a link) because iPhone home-screen apps
 * can't download files from a link: they show an empty "Zero KB" file.
 */
export function PdfDownload({ href, label = "PDF", primary }: { href: string; label?: string; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ step: "pick" });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function make(theme: Theme) {
    setState({ step: "making", theme });
    try {
      const res = await fetch(`${href}${href.includes("?") ? "&" : "?"}theme=${theme}`, { cache: "no-store" });
      const type = res.headers.get("Content-Type") ?? "";
      if (!res.ok || !type.includes("pdf")) {
        const text = type.includes("text/plain") ? (await res.text()).slice(0, 200) : "";
        setState({ step: "error", message: text || `Couldn't make the PDF (error ${res.status}). Please try again.` });
        return;
      }
      const blob = await res.blob();
      if (!blob.size) {
        setState({ step: "error", message: "The PDF came back empty. Please try again." });
        return;
      }
      const file = new File([blob], fileName(res), { type: "application/pdf" });
      if (canShareFile(file)) {
        // Sharing needs a fresh tap, so show a button for it.
        setState({ step: "ready", file });
      } else {
        saveFile(file);
        setOpen(false);
        setState({ step: "pick" });
      }
    } catch {
      setState({ step: "error", message: "Couldn't reach the app. Check your signal and try again." });
    }
  }

  async function share(file: File) {
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, "") });
      setOpen(false);
      setState({ step: "pick" });
    } catch (e) {
      // Closing the share sheet isn't an error. Anything else: fall back to a plain download.
      if ((e as Error)?.name !== "AbortError") saveFile(file);
    }
  }

  const close = () => {
    setOpen(false);
    setState({ step: "pick" });
  };

  return (
    <>
      <button
        type="button"
        className={`btn${primary ? " primary" : ""}`}
        onClick={() => {
          setState({ step: "pick" });
          setOpen(true);
        }}
      >
        {label}
      </button>
      {open
        ? createPortal(
            <div className="pdfsheet-back" onClick={close}>
              <div className="pdfsheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h2>{label}</h2>
                  <button type="button" className="link" onClick={close}>
                    Close
                  </button>
                </div>
                {state.step === "ready" ? (
                  <>
                    <p className="muted small" style={{ margin: 0 }}>
                      Ready. Save it to Files, print it or send it on.
                    </p>
                    <button type="button" className="btn primary block" onClick={() => share(state.file)}>
                      Save or print the PDF
                    </button>
                  </>
                ) : (
                  <>
                    {state.step === "error" ? (
                      <p className="alert error" role="alert" style={{ margin: 0 }}>
                        {state.message}
                      </p>
                    ) : null}
                    {CHOICES.map((c) => (
                      <button key={c.theme} type="button" className="pdfsheet-choice" disabled={state.step === "making"} onClick={() => make(c.theme)}>
                        <b>{state.step === "making" && state.theme === c.theme ? "Making your PDF..." : c.title}</b>
                        <span>{c.sub}</span>
                      </button>
                    ))}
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
