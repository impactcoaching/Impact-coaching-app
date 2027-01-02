// New client guide (Adam, 2 Jan 2027 NZ): new clients found the app a lot to take in, and asked things like
// "what weights should I use?". Short pages under Help, a "New here?" card on Home and links where the question comes up.
// Shared by server and client components, so nothing server-only in here.
import type { FeatureKey } from "@/lib/features";

export type GuideSlug = "first-week" | "weights" | "your-workout" | "logging-food" | "flavour" | "first-check-in";

/** In reading order. Left out when the client doesn't have that part of the app. */
export const GUIDES: { slug: GuideSlug; title: string; hint: string; needs?: FeatureKey }[] = [
  { slug: "first-week", title: "Your first week", hint: "What to do, and what to ignore for now" },
  { slug: "weights", title: "What weight should I use?", hint: "How to find it, and when to go up", needs: "train" },
  { slug: "your-workout", title: "Reading your workout", hint: "Sets, reps, RIR, tempo and rest", needs: "train" },
  { slug: "logging-food", title: "Weighing and logging food", hint: "Raw or cooked, oil, and off-plan days", needs: "food" },
  { slug: "flavour", title: "Spices, sauces and drinks", hint: "What's free, what to log, easy flavour mixes", needs: "food" },
  { slug: "first-check-in", title: "Your first check-in", hint: "How to fill it in and what I look at", needs: "checkins" },
];

export const guideHref = (slug?: GuideSlug) => `/app/help/guide${slug ? `/${slug}` : ""}`;

export type JobKey = "install" | "weigh" | "workout" | "food" | "message";
export type Job = { key: JobKey; title: string; hint: string; href: string; done: boolean };

const JOBS: { key: JobKey; title: string; hint: string; href: string; needs?: FeatureKey }[] = [
  { key: "install", title: "Put the app on your home screen", hint: "So it opens like any other app. Tap for how.", href: "/app/help/add-to-home-screen" },
  { key: "weigh", title: "Weigh in one morning", hint: "After the loo, before food. Type it in on Home.", href: "/app" },
  { key: "workout", title: "Do your first workout", hint: "Find your weights and tick off your sets.", href: "/app/train", needs: "train" },
  { key: "food", title: "Log a day of food", hint: "Got a meal plan? Tap Ate this and the whole meal goes in.", href: "/app/food", needs: "food" },
  { key: "message", title: "Send me a message", hint: "Say hello, or ask me anything you're stuck on.", href: "/app/messages", needs: "messages" },
];

/** First-week jobs for this client. The app ticks what it can see they've done. */
export function jobsFor(f: Record<FeatureKey, boolean>, daily: boolean, done: Partial<Record<JobKey, boolean>>): Job[] {
  return JOBS.filter((j) => (!j.needs || f[j.needs]) && (j.key !== "weigh" || daily)).map(({ needs: _, ...j }) => ({ ...j, done: !!done[j.key] }));
}

/** The Home card shows for this many days from the first thing they log. */
export const NEW_DAYS = 14;
/** Nobody who signed up longer ago than this is new, so nothing is looked up for them. */
export const NEW_ACCOUNT_DAYS = 60;

/** Still new: signed up recently, and it's under two weeks since the first thing they logged (or nothing logged yet). */
export function isNewClient(createdAt: string | null | undefined, firstLogs: (string | null | undefined)[], now = Date.now()) {
  const days = (d: string) => (now - new Date(d).getTime()) / 86_400_000;
  if (!createdAt || days(createdAt) > NEW_ACCOUNT_DAYS) return false;
  return firstLogs.every((d) => !d || days(d) < NEW_DAYS);
}
