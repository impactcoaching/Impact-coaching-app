"use client";

import { useEffect } from "react";

// iPhone home-screen app bug (iOS 26, also seen on 17/18 in standalone mode): after the keyboard
// opens and closes, the page can stay "shrunk" to the height it had with the keyboard up. Anything
// pinned to the bottom (tab bar, rest timer, workout bar) then floats in the middle of the screen
// with the workout showing underneath it.
//
// After a field loses focus we check whether the page is still shorter than it was before the
// keyboard. If so we make the phone measure again (hide and show the page in the same frame, so
// nothing flickers). If it is still short after that, --vp-lag holds the missing height and the
// bottom bars in globals.css drop by that much, so they sit at the real bottom of the screen.
// On a normal phone or computer --vp-lag stays 0 and nothing changes.

const EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]), textarea, select, [contenteditable="true"]';

export function ViewportFix() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Touch screens only: on a computer a smaller window is the person resizing it, not a bug.
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    // Home-screen app only: in the Safari browser the address bar grows and shrinks the page on
    // purpose as you scroll, and the bars must follow it.
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;

    const root = document.documentElement;
    let width = window.innerWidth;
    let tallest = window.innerHeight;
    let lag = 0;
    const timers: number[] = [];

    const setLag = (px: number) => {
      const next = px > 40 ? Math.round(px) : 0;
      if (next === lag) return;
      lag = next;
      if (lag) root.style.setProperty("--vp-lag", `${lag}px`);
      else root.style.removeProperty("--vp-lag");
    };

    const typing = () => {
      const el = document.activeElement;
      return !!el && el instanceof HTMLElement && el.matches(EDITABLE);
    };

    const onResize = () => {
      if (window.innerWidth !== width) {
        // Turned the phone round: start again.
        width = window.innerWidth;
        tallest = window.innerHeight;
        setLag(0);
        return;
      }
      if (!typing()) tallest = Math.max(tallest, window.innerHeight);
      // The page grew back by itself: no correction needed any more.
      if (lag && !typing()) setLag(tallest - window.innerHeight);
    };

    const remeasure = () => {
      const x = window.scrollX;
      const y = window.scrollY;
      const body = document.body;
      const was = body.style.display;
      body.style.display = "none";
      void body.offsetHeight;
      body.style.display = was;
      void body.offsetHeight;
      window.scrollTo(x, y);
    };

    const check = (fix: boolean) => {
      if (typing()) return;
      const short = tallest - window.innerHeight;
      if (short <= 40) {
        setLag(0);
        return;
      }
      if (fix) remeasure();
      setLag(tallest - window.innerHeight);
    };

    const onFocusOut = () => {
      // The keyboard takes a moment to slide away; check as it settles and once more after.
      timers.push(window.setTimeout(() => check(true), 200));
      timers.push(window.setTimeout(() => check(false), 700));
    };

    const onFocusIn = () => {
      // Keyboard coming up: let the phone lay out as normal while typing.
      if (typing()) setLag(0);
    };

    const onShow = () => {
      if (document.visibilityState === "visible") timers.push(window.setTimeout(() => check(true), 300));
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
      timers.forEach((t) => window.clearTimeout(t));
      root.style.removeProperty("--vp-lag");
    };
  }, []);
  return null;
}
