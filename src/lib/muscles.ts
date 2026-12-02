/** Muscles worked and the written "how to" guide for each exercise (0061_exercise_guides.sql). */

export const MUSCLE_LABEL = {
  chest: "Chest",
  upperchest: "Upper chest",
  frontdelts: "Front delts",
  sidedelts: "Side delts",
  reardelts: "Rear delts",
  rotatorcuff: "Rotator cuff",
  traps: "Traps",
  lats: "Lats",
  upperback: "Upper back",
  lowerback: "Lower back",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Obliques",
  hipflexors: "Hip flexors",
  glutes: "Glutes",
  outerglutes: "Outer glutes",
  adductors: "Inner thighs",
  quads: "Quads",
  hamstrings: "Hamstrings",
  calves: "Calves",
  shins: "Shins",
} as const;

export type MuscleKey = keyof typeof MUSCLE_LABEL;
export const MUSCLE_KEYS = Object.keys(MUSCLE_LABEL) as MuscleKey[];
const isKey = (k: unknown): k is MuscleKey => typeof k === "string" && k in MUSCLE_LABEL;

/** Keeps only known muscles, without repeats. */
export function cleanMuscles(v: unknown): MuscleKey[] {
  return Array.isArray(v) ? [...new Set(v.filter(isKey))] : [];
}

export type Guide = { setup: string; steps: string[]; cues: string[]; mistake: string };

export const EMPTY_GUIDE: Guide = { setup: "", steps: [], cues: [], mistake: "" };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, n: number, max: number) =>
  Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : [];

/** Reads a stored guide safely, whatever shape it arrives in. */
export function readGuide(v: unknown): Guide {
  if (!v || typeof v !== "object") return EMPTY_GUIDE;
  const g = v as Record<string, unknown>;
  return { setup: str(g.setup, 400), steps: list(g.steps, 8, 300), cues: list(g.cues, 5, 120), mistake: str(g.mistake, 300) };
}

export const hasGuide = (g: Guide) => Boolean(g.setup || g.steps.length || g.cues.length || g.mistake);

/** What a guide sheet needs for one exercise. */
export type GuideData = {
  id: string;
  name: string;
  muscle: string;
  guide: Guide;
  main: MuscleKey[];
  also: MuscleKey[];
  cues: string | null;
  hasVideo: boolean;
};
