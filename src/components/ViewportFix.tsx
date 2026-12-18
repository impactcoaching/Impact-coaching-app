"use client";

import { useEffect } from "react";

// Keeps the bars pinned to the bottom of the screen (tab bar, rest timer, workout bar, video bubble) where the
// person can see and tap them on iPhones. Two separate iOS bugs move them:
//
// 1. iOS 26 (Safari and the home-screen app): after the keyboard closes, the visible part of the page can stay
//    shifted from the area the phone pins "fixed" things to (visualViewport.offsetTop stays above 0). The bars
//    then float up the screen or slide partly off the bottom, where they can't be tapped.
//    Fix: measure where a pinned-to-bottom marker really is against the bottom of what's visible, and move the
//    bars by the difference.
//
// 2. Home-screen app (iOS 17 onwards): after the keyboard opens and closes, the whole page can stay "shrunk" to
//    the height it had with the keyboard up, so the bars sit in the middle of the screen.
//    Fix: make the phone measure again (hide and show the page in one frame, nothing flickers). If it is still
//    short, drop the bars by the missing height, never by more than the screen has room for.
//
// --vp-lag holds the correction (positive moves the bars down, negative up). globals.css uses it on every bottom
// bar. On a computer, an Android phone or an iPhone without the bugs it stays 0 and nothing changes.

const EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]), textarea, select, [contenteditable="true"]';

export function ViewportFix() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Touch screens only: on a computer a smaller window is the person resizing it, not a bug.
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const vv = window.visualViewport;

    const root = document.documentElement;
    // An invisible marker pinned to the bottom, so we can see where the phone actually puts pinned things.
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    Object.assign(probe.style, { position: "fixed", left: "0", bottom: "0", width: "1px", height: "0", visibility: "hidden", pointerEvents: "none" });
    document.body.appendChild(probe);

    // The most a home-screen app page can ever be: the screen height in this orientation.
    const screenMax = () => {
      const portrait = window.innerHeight >= window.innerWidth;
      const s = window.screen;
      return portrait ? Math.max(s.width, s.height) : Math.min(s.width, s.height);
    };

    // The full height of the page when the app opens, remembered between visits. Once the home-screen app is
    // stuck short it can stay short until it is swiped away, and a page loaded while stuck would otherwise think
    // the short height is normal. Only heights seen as a page opens are saved (never mid-use, when iOS can report
    // odd sizes), and never more than the screen, so a bad value can't push the bars off the bottom.
    const memKey = () => `ic-vp-${window.screen.width}x${window.screen.height}-${window.innerHeight >= window.innerWidth ? "p" : "l"}`;
    const remembered = () => {
      if (!standalone) return 0;
      try {
        return Number(localStorage.getItem(memKey())) || 0;
      } catch {
        return 0;
      }
    };
    const remember = (h: number) => {
      if (!standalone || h <= remembered()) return;
      try {
        localStorage.setItem(memKey(), String(h));
      } catch {}
    };

    let width = window.innerWidth;
    let tallest = Math.min(Math.max(window.innerHeight, remembered()), screenMax());
    remember(window.innerHeight);
    let shrink = 0; // bug 2: px the home-screen app is stuck short by
    let lag = 0;
    let frame = 0;
    // Bug 1 only follows the keyboard. Until a field has been used, leave the bars exactly where the phone puts
    // them, so Safari's own address bar movement while scrolling is never second-guessed.
    let keyboardUsed = false;
    const timers: number[] = [];

    const typing = () => {
      const el = document.activeElement;
      return !!el && el instanceof HTMLElement && el.matches(EDITABLE);
    };


    // Bug 1: how far the bottom of what's visible is from where pinned things sit. 0 when they agree.
    const gap = () => {
      if (!vv || !keyboardUsed || typing()) return 0;
      // Pinch-zoomed in: the bars should stay put while the person looks round.
      if (Math.abs(vv.scale - 1) > 0.01) return 0;
      const pinned = probe.getBoundingClientRect().bottom;
      const visible = vv.offsetTop + vv.height;
      const d = visible - pinned;
      // Ignore rounding, and anything too big to be this bug.
      if (Math.abs(d) < 3 || Math.abs(d) > window.innerHeight * 0.45) return 0;
      return d;
    };

    const report = (what: string) => {
      (window as Window & { __icViewport?: object }).__icViewport = { standalone, tallest, shrink, lag, keyboardUsed, last: what, at: new Date().toLocaleTimeString() };
    };

    const apply = () => {
      frame = 0;
      const next = Math.round(typing() ? 0 : gap() + shrink);
      report("apply");
      if (next === lag) return;
      lag = next;
      report("moved bars");
      if (lag) root.style.setProperty("--vp-lag", `${lag}px`);
      else root.style.removeProperty("--vp-lag");
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };

    const setShrink = (px: number) => {
      // Never more than the screen has room for, so the bars can't be pushed off the bottom.
      const room = Math.max(0, screenMax() - window.innerHeight);
      shrink = px > 40 ? Math.min(px, room) : 0;
    };

    const onResize = () => {
      if (window.innerWidth !== width) {
        // Turned the phone round: start again from what we know of this orientation.
        width = window.innerWidth;
        tallest = Math.min(Math.max(window.innerHeight, remembered()), screenMax());
        shrink = 0;
      } else if (!typing()) {
        tallest = Math.min(Math.max(tallest, window.innerHeight), screenMax());
        // The page grew back by itself: less (or no) correction needed.
        if (shrink) setShrink(tallest - window.innerHeight);
      }
      schedule();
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
      // Scrolling to where we already are also nudges iOS 26 into lining the visible area back up.
      window.scrollTo(x, y);
    };

    const check = (fix: boolean) => {
      if (typing()) return;
      if (standalone && tallest - window.innerHeight > 40) {
        if (fix) remeasure();
        setShrink(tallest - window.innerHeight);
      } else {
        if (fix && gap()) window.scrollTo(window.scrollX, window.scrollY);
        shrink = 0;
      }
      apply();
    };

    const onFocusOut = () => {
      keyboardUsed = true;
      // The keyboard takes a moment to slide away; check as it settles and twice more after.
      timers.push(window.setTimeout(() => check(true), 200));
      timers.push(window.setTimeout(() => check(false), 700));
      timers.push(window.setTimeout(() => check(false), 1500));
    };

    const onFocusIn = () => {
      // Keyboard coming up: let the phone lay out as normal while typing.
      if (typing()) apply();
    };

    const onShow = () => {
      if (document.visibilityState === "visible") timers.push(window.setTimeout(() => check(true), 300));
    };

    window.addEventListener("resize", onResize);
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    schedule();
    // Opened (or reloaded) while the phone was already stuck short: put the bars right straight away.
    if (standalone) timers.push(window.setTimeout(() => check(true), 600));
    return () => {
      window.removeEventListener("resize", onResize);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      window.removeEventListener("scroll", schedule);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
      timers.forEach((t) => window.clearTimeout(t));
      if (frame) window.cancelAnimationFrame(frame);
      probe.remove();
      root.style.removeProperty("--vp-lag");
    };
  }, []);
  return null;
}
