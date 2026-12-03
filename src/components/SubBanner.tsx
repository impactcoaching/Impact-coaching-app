"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { subscriptionActive } from "@/app/actions/self-guided";

/**
 * The "add your card" banner. The app's frame stays on screen as people move between pages, so once Stripe confirms
 * the card (often a few seconds after they're back) this checks again and refreshes, and the banner goes by itself.
 */
export function SubBanner({ text }: { text: string }) {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    let stop = false;
    const check = async () => {
      if (stop || tries++ > 20) return;
      if (await subscriptionActive().catch(() => false)) {
        stop = true;
        router.refresh();
      }
    };
    void check();
    const t = setInterval(check, 15_000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      stop = true;
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [router]);
  return (
    <Link href="/app/subscribe#start" className="alert no-play" style={{ textDecoration: "none", color: "var(--fg)" }}>
      {text} <b>Sort it here ›</b>
    </Link>
  );
}
