// Plan import (10 Dec 2026 NZ): a coach brings a programme over from another app by uploading
// PDFs or screenshots, or pasting text. The AI reads it, the coach checks each exercise against
// the library, then it's saved as a programme template. Shared by the import page and its actions.

/** Imports each coach business can run in a calendar month (UTC). Change it here. */
export const IMPORT_MONTHLY_CAP = 100;

/** Private bucket the files go in while they're read (0086). Deleted straight after. */
export const IMPORT_BUCKET = "plan-imports";

export const IMPORT_MAX_FILES = 10;
export const IMPORT_MAX_MB = 10;
export const IMPORT_MAX_TEXT = 20000;

/** Files read by the AI, by extension. Text files (.csv, .txt) are read in the browser and added to the pasted text. */
export const IMPORT_FILE_TYPES = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
} as const;
export type ImportExt = keyof typeof IMPORT_FILE_TYPES;

export type IntensifierType = "drop" | "rp" | "cluster" | "myo" | "partials" | "forced";

/** One exercise as read from the coach's file, with the library match the server found. */
export type ImportedExercise = {
  /** The name as written in their file. */
  read: string;
  /** green: matched. amber: a best guess to confirm. red: not in the library. */
  status: "matched" | "guess" | "missing";
  match: { id: string; name: string } | null;
  linked_to_previous: boolean;
  warmup_sets: number;
  work_sets: number;
  reps_type: "fixed" | "range" | "amrap" | "time";
  reps_min: number | null;
  reps_max: number | null;
  tempo: string | null;
  effort_type: "RIR" | "RPE" | "%1RM" | "Weight";
  effort_value: string | null;
  rest_seconds: number;
  intensifier: Record<string, number | string> | null;
  notes: string | null;
};

export type ImportedWorkout = { name: string; weekdays: number[]; exercises: ImportedExercise[] };
export type ImportedProgramme = { name: string; notes: string | null; workouts: ImportedWorkout[] };

/** Short "3 x 8-12, drop set" style line for the review table. */
export function setsLine(e: Pick<ImportedExercise, "work_sets" | "reps_type" | "reps_min" | "reps_max">) {
  const reps =
    e.reps_type === "amrap" ? "AMRAP" : e.reps_type === "time" ? `${e.reps_min ?? "?"}s` : e.reps_max && e.reps_max !== e.reps_min ? `${e.reps_min ?? "?"}-${e.reps_max}` : `${e.reps_min ?? "?"}`;
  return `${e.work_sets} x ${reps}`;
}

export const INTENSIFIER_LABEL: Record<IntensifierType, string> = {
  drop: "Drop set",
  rp: "Rest-pause",
  cluster: "Cluster",
  myo: "Myo-reps",
  partials: "Partials",
  forced: "Forced reps",
};

/** First day of this month, UTC, for counting imports against the cap. */
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
