// Forgiving exercise search, used by the workout builder and the coach Library.
// "straight arm rope" finds "Straight-arm rope pulldown": hyphens and word order don't matter,
// and a few gym words people use for the same thing are treated as one.

const SAME: Record<string, string> = {
  pushdowns: "pushdown",
  pulldowns: "pulldown",
  db: "dumbbell",
  dumbell: "dumbbell",
  dumbbells: "dumbbell",
  bb: "barbell",
  kb: "kettlebell",
  rdl: "romanian",
  ohp: "overhead",
  tricep: "triceps",
  bicep: "biceps",
  delt: "delts",
  glute: "glutes",
  ham: "hamstrings",
  hammy: "hamstrings",
  hamstring: "hamstrings",
  quad: "quads",
  calf: "calves",
  ab: "core",
  abs: "core",
  flye: "fly",
  flyes: "fly",
  flies: "fly",
  raises: "raise",
  rows: "row",
  curls: "curl",
  squats: "squat",
  lunges: "lunge",
};

// Words people type that don't narrow anything down.
const FILLER = new Set(["with", "the", "a", "an", "on", "for", "and", "of", "using", "to", "in"]);

// Muscle groups also answer to the muscles inside them, so "arms" finds biceps, triceps and forearms.
const INSIDE: Record<string, string> = {
  Biceps: "arms",
  Triceps: "arms",
  Forearms: "arms grip",
  Arms: "biceps triceps forearms",
  Back: "lats traps",
  Shoulders: "delts",
  Core: "obliques",
  Glutes: "bum hips",
  Quads: "legs",
  Hamstrings: "legs",
  Calves: "legs",
};

// "Underhand lat pulldown" finds "Reverse-grip lat pulldown".
const GRIP = /reverse[\s-]+grip|supinated|underhand/i;

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/pull[\s-]+down/g, "pulldown")
    .replace(/push[\s-]+down/g, "pushdown")
    .replace(/press[\s-]+down/g, "pressdown")
    .split(/[^a-z0-9°]+/)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => SAME[w] ?? w);

/** Every word typed must appear somewhere in the exercise's name, muscle group or kit. */
export function exerciseMatches(query: string, ex: { name: string; muscle: string }, extra = ""): boolean {
  const want = words(query);
  if (!want.length) return true;
  const have = words(`${ex.name} ${ex.muscle} ${INSIDE[ex.muscle] ?? ""} ${GRIP.test(ex.name) ? "underhand supinated" : ""} ${extra}`);
  // "pressdown" means a pushdown (triceps) or a pulldown (lats); accept either.
  return want.every((w) =>
    have.some((h) => h.startsWith(w) || (w === "pressdown" && (h === "pushdown" || h === "pulldown"))),
  );
}

/** The same forgiving match for any text, e.g. a template's name, summary and tags. */
export function textMatches(query: string, text: string): boolean {
  const want = words(query);
  if (!want.length) return true;
  const have = words(text);
  return want.every((w) => have.some((h) => h.startsWith(w)));
}
