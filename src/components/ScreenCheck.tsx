"use client";

import { useEffect, useState } from "react";
import { useBrand } from "@/components/BrandProvider";

// Screen check: a small read-out of what the phone says about its screen, for tracking down iPhone layout bugs
// (bottom bar floating or cut off, src/components/ViewportFix.tsx). Opened with ?screencheck on any page; stays
// on while the app is open (this tab only) until Close. The coach sends the link, the client screenshots the
// read-out when the bar is in the wrong place, or taps Copy and pastes it into a message.

const FLAG = "ic-screencheck";

type Reading = Record<string, string>;

function iosVersion() {
  const m = navigator.userAgent.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))? like Mac OS X/);
  return m ? `iOS ${m[1]}.${m[2]}${m[3] ? "." + m[3] : ""}` : navigator.userAgent.includes("Android") ? "Android" : "Not iOS";
}

function read(probe: HTMLElement, safe: HTMLElement): Reading {
  const vv = window.visualViewport;
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const bar = document.querySelector(".tabbar");
  const barRect = bar?.getBoundingClientRect();
  const lag = getComputedStyle(document.documentElement).getPropertyValue("--vp-lag").trim() || "0";
  const fix = (window as Window & { __icViewport?: Record<string, unknown> }).__icViewport;
  let saved = "none";
  try {
    const k = Object.keys(localStorage).find((x) => x.startsWith("ic-vp-"));
    if (k) saved = `${localStorage.getItem(k)} (${k.slice(6)})`;
  } catch {}
  const r = (n: number | undefined) => (n === undefined ? "?" : String(Math.round(n * 10) / 10));
  return {
    Phone: `${iosVersion()}, ${standalone ? "home-screen app" : "browser"}`,
    Screen: `${window.screen.width} x ${window.screen.height}`,
    Page: `${window.innerWidth} x ${window.innerHeight}`,
    "Saved full height": saved,
    Visible: vv ? `${r(vv.height)} high, ${r(vv.offsetTop)} from top, zoom ${r(vv.scale)}` : "?",
    "Pinned bottom": r(probe.getBoundingClientRect().bottom),
    "Tab bar bottom": barRect ? r(barRect.bottom) : "not on this page",
    "Safe area bottom": r(safe.getBoundingClientRect().height),
    Correction: lag,
    "Last fix": fix ? `${fix.last} at ${fix.at}, shrink ${fix.shrink}, tallest ${fix.tallest}, typed ${fix.keyboardUsed ? "yes" : "no"}` : "not running",
    Scroll: r(window.scrollY),
    Time: new Date().toLocaleTimeString(),
  };
}

export function ScreenCheck() {
  const { COACH_NAME } = useBrand();
  const [on, setOn] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("screencheck")) {
        sessionStorage.setItem(FLAG, "1");
        url.searchParams.delete("screencheck");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
      setOn(sessionStorage.getItem(FLAG) === "1");
    } catch {}
  }, []);

  useEffect(() => {
    if (!on) return;
    const probe = document.createElement("div");
    const safe = document.createElement("div");
    Object.assign(probe.style, { position: "fixed", left: "0", bottom: "0", width: "1px", height: "0", visibility: "hidden", pointerEvents: "none" });
    Object.assign(safe.style, { position: "fixed", left: "0", top: "0", width: "1px", height: "env(safe-area-inset-bottom, 0px)", visibility: "hidden", pointerEvents: "none" });
    document.body.append(probe, safe);
    const update = () => setReading(read(probe, safe));
    update();
    const timer = window.setInterval(update, 500);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    return () => {
      window.clearInterval(timer);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
      probe.remove();
      safe.remove();
    };
  }, [on]);

  if (!on || !reading) return null;

  const text = Object.entries(reading)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText("Screen check\n" + text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const close = () => {
    try {
      sessionStorage.removeItem(FLAG);
    } catch {}
    setOn(false);
  };

  return (
    <div className="screencheck" role="status" aria-live="off">
      <div className="screencheck-head">
        <b>Screen check</b>
        <span>
          <button type="button" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
          <button type="button" onClick={close}>Close</button>
        </span>
      </div>
      <p>When the bottom bar is in the wrong place, take a screenshot and send it to {COACH_NAME}.</p>
      <dl>
        {Object.entries(reading).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
