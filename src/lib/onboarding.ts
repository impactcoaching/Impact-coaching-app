// A new coach's "get set up" checklist on the Dashboard (0082). Some steps tick themselves from what the app can
// see (two-step on, branding saved, a client added); the rest the coach ticks, or tick when they tap the link.

export type SetupKey = "twostep" | "branding" | "video" | "homescreen" | "features" | "client" | "share";
export const MANUAL_KEYS = ["video", "homescreen", "features", "share"] as const satisfies readonly SetupKey[];
export type ManualKey = (typeof MANUAL_KEYS)[number];

export type SetupStep = {
  key: SetupKey;
  label: string;
  /** Where the step is done. */
  href?: string;
  /** The help article that explains it. */
  help?: string;
  done: boolean;
};

export type SetupFacts = {
  twoStep: boolean;
  branded: boolean;
  hasClient: boolean;
  videoUrl: string | null;
  ticks: Partial<Record<ManualKey, string>>;
};

export function setupSteps(f: SetupFacts): SetupStep[] {
  const steps: SetupStep[] = [
    { key: "twostep", label: "Turn on two-step sign-in", href: "/coach/settings#two-step", help: "two-step", done: f.twoStep },
    { key: "branding", label: "Add your colour, logo and app icon", href: "/coach/settings/branding", help: "branding", done: f.branded },
    { key: "video", label: "Watch the 2-minute welcome", href: f.videoUrl ?? undefined, done: !!f.ticks.video },
    { key: "homescreen", label: "Put the app on your phone's home screen", href: "/coach/install", help: "install-app", done: !!f.ticks.homescreen },
    { key: "features", label: "Switch off anything you won't use", href: "/coach/settings", help: "features", done: !!f.ticks.features },
    { key: "client", label: "Add your first client (or a test one)", href: "/coach/clients/new", help: "add-client", done: f.hasClient },
    { key: "share", label: "Share your sign-up link", help: "sign-up-link", done: !!f.ticks.share },
  ];
  return steps.filter((s) => s.key !== "video" || !!f.videoUrl);
}

/** Only https links, so a typo can't turn into something odd on every coach's dashboard. */
export function cleanVideoUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return /^https:\/\/\S{4,490}$/.test(s) ? s : null;
}
