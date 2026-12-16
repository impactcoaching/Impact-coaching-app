"use client";

import { useSyncExternalStore } from "react";

/**
 * A workout in progress, kept on the phone so it survives leaving the workout page,
 * refreshing, or closing the app. Nothing goes to the database until Finish workout.
 *
 * The store lives at module level, so a video still uploading after the client taps
 * away to another page lands in the right set when it finishes.
 */
export type DraftPart = { weight: string; reps: string };
export type DraftRow = { weight: string; reps: string; done: boolean; int: boolean; parts: DraftPart[]; video: string | null; uploading?: string | null };
/** An exercise the client added for this session only. Adam's programme doesn't change. */
export type AddedExercise = { uid: string; exercise_id: string; name: string; muscle: string; has_demo: boolean; cues: string | null; last?: Record<string, string> };
export type Draft = {
  workoutId: string;
  name: string;
  startedAt: string;
  savedAt: number;
  total: number;
  rows: Record<string, DraftRow>;
  note: string;
  rest: { end: number; total: number } | null;
  /** Extra working sets added this session, by exercise (workout_exercise id or added uid). */
  extra?: Record<string, number>;
  /** Exercises added this session. */
  added?: AddedExercise[];
  /** Exercises swapped this session, by workout_exercise id. Same sets and reps, different exercise. */
  swaps?: Record<string, AddedExercise & { equipment?: string[] }>;
  /** Warm-up, cool-down and mobility moves ticked off ("warmup:0"), and blocks skipped. */
  warm?: Record<string, boolean>;
  skipped?: string[];
};
type Drafts = Record<string, Draft>; // workoutId -> draft

/** Left longer than this, an unfinished workout is dropped rather than nagging forever. */
const KEEP_MS = 24 * 60 * 60 * 1000;
const storageKey = (userId: string) => `impact-workout:${userId}`;

const cache = new Map<string, Drafts>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(userId: string): Drafts {
  const hit = cache.get(userId);
  if (hit) return hit;
  let drafts: Drafts = {};
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) ?? "{}") as Drafts;
    const now = Date.now();
    for (const [id, d] of Object.entries(raw)) if (d && typeof d === "object" && d.rows && now - (d.savedAt ?? 0) < KEEP_MS) drafts[id] = d;
  } catch {
    drafts = {};
  }
  cache.set(userId, drafts);
  return drafts;
}

function save(userId: string, drafts: Drafts) {
  cache.set(userId, drafts);
  try {
    // Upload progress only means something on this page load, so it isn't written down.
    const clean: Drafts = {};
    for (const [id, d] of Object.entries(drafts)) {
      const rows: Record<string, DraftRow> = {};
      for (const [k, r] of Object.entries(d.rows)) rows[k] = { ...r, uploading: null };
      clean[id] = { ...d, rows };
    }
    if (Object.keys(clean).length) localStorage.setItem(storageKey(userId), JSON.stringify(clean));
    else localStorage.removeItem(storageKey(userId));
  } catch {
    // Private browsing or a full phone: it still lasts while the app is open.
  }
  emit();
}

export function updateDraft(userId: string, base: Omit<Draft, "rows" | "note" | "rest" | "savedAt">, fn: (d: Draft) => Draft) {
  const drafts = load(userId);
  const cur: Draft = drafts[base.workoutId] ?? { ...base, rows: {}, note: "", rest: null, savedAt: Date.now() };
  const next = fn({ ...cur, name: base.name, total: base.total });
  save(userId, { ...drafts, [base.workoutId]: { ...next, savedAt: Date.now() } });
}

export function clearDraft(userId: string, workoutId: string) {
  const drafts = { ...load(userId) };
  if (!drafts[workoutId]) return;
  delete drafts[workoutId];
  save(userId, drafts);
}

export function putDraft(userId: string, draft: Draft) {
  save(userId, { ...load(userId), [draft.workoutId]: draft });
}

function subscribe(l: () => void) {
  listeners.add(l);
  // Another tab finishing or changing the workout.
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("impact-workout:")) {
      cache.clear();
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useDraft(userId: string, workoutId: string): Draft | null {
  return useSyncExternalStore(subscribe, () => load(userId)[workoutId] ?? null, () => null);
}

/** The most recently touched workout with something logged, for the "Workout in progress" bar. */
export function useLatestDraft(userId: string): Draft | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      const all = Object.values(load(userId)).filter(hasProgress);
      return all.length ? all.reduce((a, b) => (b.savedAt > a.savedAt ? b : a)) : null;
    },
    () => null,
  );
}

export const hasProgress = (d: Draft) =>
  !!d.note.trim() ||
  !!d.added?.length ||
  !!Object.keys(d.swaps ?? {}).length ||
  Object.values(d.extra ?? {}).some((n) => n !== 0) || Object.values(d.rows).some((r) => r.done || r.weight || r.reps || r.int || r.video || r.uploading || r.parts.some((p) => p.weight || p.reps));
