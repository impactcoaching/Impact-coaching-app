// Feature tours a coach can send in a message (Adam, 16 Dec 2026 NZ). The link opens the client's app
// on the right page and plays a short pop-up tour. Steps live in src/components/Tour.tsx.
// To add one: a TourDef in Tour.tsx (onDemand if it shouldn't play on first visit), and an entry here with the same id.

export const FEATURE_TOURS = [
  // Section tours (the same ones clients see the first time they open each page).
  { id: "home", label: "Getting around the app", path: "/app", group: "App sections" },
  { id: "train", label: "Train page", path: "/app/train", group: "App sections" },
  { id: "food", label: "Food page", path: "/app/food", group: "App sections" },
  { id: "checkin", label: "Weekly check-in", path: "/app/checkin", group: "App sections" },
  { id: "messages", label: "Messages", path: "/app/messages", group: "App sections" },
  { id: "progress", label: "Progress photos", path: "/app/progress", group: "App sections" },
  { id: "peak", label: "Peak week", path: "/app/peak", group: "App sections" },
  // Feature tours.
  { id: "daily", label: "Daily check-in", path: "/app", group: "Features" },
  { id: "weigh", label: "Daily weigh-in", path: "/app", group: "Features" },
  { id: "water", label: "Water", path: "/app", group: "Features" },
  { id: "habits", label: "Habits", path: "/app/habits", group: "Features" },
  { id: "own-workout", label: "Build your own workout", path: "/app/train", group: "Features" },
  { id: "swap", label: "Swap an exercise", path: "/app/train", group: "Features" },
  { id: "cardio", label: "Cardio and classes", path: "/app/train", group: "Features" },
  { id: "food-swap", label: "Swap a food", path: "/app/food", group: "Features" },
  { id: "eat-out", label: "Eating out", path: "/app/food", group: "Features" },
  { id: "recipes", label: "My recipes", path: "/app/food/recipes", group: "Features" },
  { id: "shopping", label: "Shopping list and stock", path: "/app/food/shopping", group: "Features" },
  { id: "history", label: "History", path: "/app/history", group: "Features" },
  { id: "holiday", label: "Going away", path: "/app/holiday", group: "Features" },
  { id: "roadmap", label: "Roadmap", path: "/app/roadmap", group: "Features" },
  { id: "forms", label: "Forms", path: "/app/forms", group: "Features" },
  { id: "vault", label: "Vault", path: "/app/vault", group: "Features" },
] as const;
export type FeatureTourId = (typeof FEATURE_TOURS)[number]["id"];

/** The link to put in a message. Full address, so it works in email copies too. */
export function tourLink(id: FeatureTourId, origin: string) {
  const t = FEATURE_TOURS.find((x) => x.id === id)!;
  return `${origin.replace(/\/+$/, "")}${t.path}?tour=${t.id}`;
}

/** What's inserted into a message: the link on its own line (shown to the client as a "View the tour" button). */
export const tourText = (id: FeatureTourId, origin: string) => tourLink(id, origin);

// Any web address (or bare /app path) that carries ?tour=<id>.
const LINK = /(?:https?:\/\/[^\s/]+)?\/app[^\s?]*\?(?:[^\s]*&)?tour=([a-z0-9-]+)[^\s]*/gi;

export type TextPart = { text: string } | { tour: (typeof FEATURE_TOURS)[number] };

/** Split a message into plain text and known tour links. */
export function splitTourLinks(body: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of body.matchAll(LINK)) {
    const t = FEATURE_TOURS.find((x) => x.id === m[1].toLowerCase());
    if (!t) continue;
    if (m.index! > last) out.push({ text: body.slice(last, m.index) });
    out.push({ tour: t });
    last = m.index! + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last) });
  return out;
}
