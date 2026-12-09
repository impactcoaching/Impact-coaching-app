"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { tickSetup } from "@/app/actions/onboarding";
import { isInstalled } from "@/lib/installed";

type Device = "iphone" | "android";

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ verticalAlign: "-3px" }}>
      <path d="M12 3v12" />
      <path d="M8 7l4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

const Dots = () => <b aria-label="three dots">⋮</b>;

/** Step by step, for the phone they're holding first. Ticks the Dashboard step once it's opened from the icon. */
export function InstallGuide({ site, name, icon }: { site: string; name: string; icon: string }) {
  const [device, setDevice] = useState<Device>("iphone");
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (/android/i.test(navigator.userAgent)) setDevice("android");
    if (isInstalled()) {
      setInstalled(true);
      void tickSetup("homescreen", true);
    }
  }, []);

  if (installed) {
    return (
      <div className="card stack" style={{ maxWidth: 640 }}>
        <h2 style={{ margin: 0 }}>You&apos;re all set</h2>
        <p className="muted" style={{ margin: 0 }}>You&apos;ve opened the app from your home screen, so this step is ticked off.</p>
        <Link href="/coach" className="btn primary block">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const iphone = [
    <>
      Open <b>{site}</b> in <b>Safari</b>. Other browsers and links opened inside Instagram or email can&apos;t add it.
    </>,
    <>
      Tap the <b>Share</b> button <ShareIcon /> (the square with an arrow). If you can&apos;t see it, tap the <b>three dots</b> (…) at the bottom first.
    </>,
    <>
      Scroll down and tap <b>Add to Home Screen</b>.
    </>,
    <>
      Leave the name as <b>{name}</b>, make sure <b>Open as Web App</b> is on if you see it, then tap <b>Add</b>.
    </>,
    <>
      Tap the new <b>{name}</b> icon on your home screen and sign in.
    </>,
  ];
  const android = [
    <>
      Open <b>{site}</b> in <b>Chrome</b>.
    </>,
    <>
      Tap the <b>three dots</b> <Dots /> in the top right corner.
    </>,
    <>
      Tap <b>Add to Home screen</b> (some phones say <b>Install app</b>).
    </>,
    <>
      Tap <b>Install</b> (or <b>Add</b>).
    </>,
    <>
      Tap the new <b>{name}</b> icon on your home screen and sign in.
    </>,
  ];
  const steps = device === "iphone" ? iphone : android;

  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <p className="muted" style={{ margin: 0 }}>
        It&apos;s a web app, so there&apos;s nothing to download from an app store. Once it&apos;s on your home screen it opens full screen, like any other app. Your clients do the same.
      </p>
      <div className="seg2" role="group" aria-label="Your phone">
        {(["iphone", "android"] as const).map((d) => (
          <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)}>
            {d === "iphone" ? "iPhone" : "Android"}
          </button>
        ))}
      </div>
      <div className="card help-article">
        <ol className="help-steps">
          {steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        <div className="row" style={{ gap: 12, alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icon} alt="" width={56} height={56} style={{ borderRadius: 13, flex: "none" }} />
          <span className="small muted">
            Look for this icon, called <b>{name}</b>.
          </span>
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        This step ticks itself the first time you open the app from your home screen.
      </p>
    </div>
  );
}
