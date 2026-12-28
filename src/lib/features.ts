/**
 * Feature switches (0075). The coach turns parts of the app on or off for
 * everyone (coach_settings.features), and can set any client-facing switch
 * differently for one client (client_settings.features). A missing key means
 * ON, so new features arrive switched on. Off hides; it never deletes.
 */
export const FEATURE_GROUPS = [
  {
    name: "Workout builder boxes",
    note: "Exercise, sets, reps and rest are always on",
    items: [
      { key: "warmup", label: "Warm-up sets" },
      { key: "tempo", label: "Tempo", hint: "e.g. 3-1-1-0" },
      { key: "effort", label: "RIR / RPE", hint: "How hard to push" },
      { key: "film", label: "Film a set" },
      { key: "exnotes", label: "Exercise notes" },
    ],
  },
  {
    name: "Training",
    items: [
      { key: "train", label: "Train tab", hint: "Their programme and own workouts. Off: you still log sessions with them" },
      { key: "intensifiers", label: "Intensifiers", hint: "Drop sets, rest-pause and so on" },
      { key: "clientint", label: "Clients add intensifiers", hint: "On their own workouts" },
      { key: "videos", label: "Set videos", hint: "Clients send form clips" },
      { key: "warmups", label: "Auto warm-ups and cool-downs" },
      { key: "swap", label: "Swap exercise", hint: "Clients swap for today only" },
      { key: "own", label: "Clients build own workouts" },
      { key: "cardio", label: "Cardio" },
      { key: "classes", label: "Gym classes" },
    ],
  },
  {
    name: "Nutrition",
    items: [
      { key: "food", label: "Nutrition tab", hint: "Plan, food diary and swaps" },
      { key: "eatout", label: "Eating out help", hint: "Menu photo picks" },
      { key: "shopping", label: "Shopping list and stock" },
      { key: "supps", label: "Supplements" },
    ],
  },
  {
    name: "Habits and progress",
    items: [
      { key: "habits", label: "Habits" },
      { key: "water", label: "Water" },
      { key: "steps", label: "Steps" },
      { key: "photos", label: "Progress photos" },
      { key: "history", label: "History" },
      { key: "roadmap", label: "Roadmaps" },
    ],
  },
  {
    name: "Check-ins and chat",
    items: [
      { key: "checkins", label: "Check-ins" },
      { key: "daily", label: "Daily mini check-in", hint: "Quick scores each day, gathered into the check-in" },
      { key: "messages", label: "Messages" },
    ],
  },
  {
    name: "Competitors",
    items: [
      { key: "peak", label: "Peak week" },
      { key: "stage", label: "Show prep", hint: "Prep checklist, posing, show day" },
    ],
  },
  {
    name: "Coach tools",
    coachOnly: true,
    items: [
      { key: "leads", label: "Leads", hint: "People asking about coaching, and when to follow up" },
      { key: "tasks", label: "Tasks" },
      { key: "vault", label: "Vault" },
      { key: "sessions", label: "In-person sessions" },
    ],
  },
] as const satisfies readonly { name: string; note?: string; coachOnly?: boolean; items: readonly { key: string; label: string; hint?: string }[] }[];

export type FeatureKey = (typeof FEATURE_GROUPS)[number]["items"][number]["key"];
export const FEATURE_KEYS = FEATURE_GROUPS.flatMap((g) => g.items.map((i) => i.key)) as FeatureKey[];
/** Switches that can be set per client (coach tools are for the whole app). */
export const CLIENT_FEATURE_KEYS = FEATURE_GROUPS.filter((g) => !("coachOnly" in g && g.coachOnly)).flatMap((g) => g.items.map((i) => i.key)) as FeatureKey[];

/** Stored differences: only false (for everyone) or true/false (one client) are kept. */
export type FeatureMap = Partial<Record<FeatureKey, boolean>>;
/** Every switch resolved to on or off. */
export type Features = Record<FeatureKey, boolean>;

export const ALL_ON = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])) as Features;

/** Keep only known keys with true/false values. */
export function cleanFeatureMap(v: unknown, keys: readonly FeatureKey[] = FEATURE_KEYS): FeatureMap {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: FeatureMap = {};
  for (const k of keys) {
    const b = (v as Record<string, unknown>)[k];
    if (typeof b === "boolean") out[k] = b;
  }
  return out;
}

/** Everyone's switches, then this client's differences on top. */
export function resolveFeatures(everyone: FeatureMap, client: FeatureMap = {}): Features {
  const f = { ...ALL_ON };
  for (const k of FEATURE_KEYS) {
    if (typeof everyone[k] === "boolean") f[k] = everyone[k]!;
    if (CLIENT_FEATURE_KEYS.includes(k) && typeof client[k] === "boolean") f[k] = client[k]!;
  }
  return f;
}

/** The optional boxes in the workout builder. */
export type BuilderBoxes = { warmup: boolean; tempo: boolean; effort: boolean; intensifier: boolean; film: boolean; notes: boolean };
export const boxesFrom = (f: Features): BuilderBoxes => ({ warmup: f.warmup, tempo: f.tempo, effort: f.effort, intensifier: f.intensifiers, film: f.film, notes: f.exnotes });

/** Client pages that belong to one switch. Self-guided keeps check-ins whatever the switch (its plan runs on them). */
const PAGES: [RegExp, FeatureKey][] = [
  [/^\/app\/history(\/|$)/, "history"],
  [/^\/app\/messages(\/|$)/, "messages"],
  [/^\/app\/progress(\/|$)/, "photos"],
  [/^\/app\/roadmap(\/|$)/, "roadmap"],
  [/^\/app\/peak(\/|$)/, "peak"],
  [/^\/app\/posing(\/|$)/, "stage"],
  [/^\/app\/prep(\/|$)/, "stage"],
  [/^\/app\/habits(\/|$)/, "habits"],
  [/^\/app\/vault(\/|$)/, "vault"],
  [/^\/app\/food\/shopping(\/|$)/, "shopping"],
  [/^\/app\/train\/compare(\/|$)/, "videos"],
  [/^\/app\/food(\/|$)/, "food"],
  [/^\/app\/train(\/|$)/, "train"],
];
export function featureForPath(path: string): FeatureKey | null {
  return PAGES.find(([re]) => re.test(path))?.[1] ?? null;
}
