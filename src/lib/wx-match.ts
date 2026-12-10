// Matching our exercise names to WorkoutX's, locally against their whole list (workoutxCatalogue).
// Strict on purpose: a wrong clip is worse than none, because the coach then has to find and fix it.
// The movement (curl, row, squat) must match, the kit must not clash (dumbbell vs barbell), and
// modifiers must not clash (incline vs decline). Anything not clearly right is left for the coach.
// No imports from the server, so it can be tried out on its own.

export type WxCandidate = { id: string; name: string; model: "male" | "female" | null; counterpartId: string | null; equipment: string | null; target: string | null; bodyPart: string | null };

/** At or above this, a match is set automatically (still marked "check it"). */
export const AUTO_SCORE = 0.7;
/** At or above this, it's shown as a suggestion on the review screen. */
export const SUGGEST_SCORE = 0.35;

const PHRASES: [RegExp, string][] = [
  [/\b(single|one)[- ]?arm(ed)?\b|\bunilateral\b/g, " onearm "],
  [/\b(single|one)[- ]?leg(ged)?\b/g, " oneleg "],
  [/\bpull[- ]?ups?\b/g, " pullup "],
  [/\bchin[- ]?ups?\b/g, " chinup "],
  [/\bpush[- ]?ups?\b|\bpress[- ]?ups?\b/g, " pushup "],
  [/\bsit[- ]?ups?\b/g, " situp "],
  [/\bstep[- ]?ups?\b/g, " stepup "],
  [/\bpull[- ]?downs?\b/g, " pulldown "],
  [/\bpush[- ]?downs?\b/g, " pushdown "],
  [/\bkick[- ]?backs?\b/g, " kickback "],
  [/\bskull[- ]?crushers?\b/g, " lying triceps extension "],
  [/\brdls?\b/g, " romanian deadlift "],
  [/\bback squats?\b/g, " squat "],
  [/\bstiff[- ]?leg(ged)?\b/g, " stiff "],
  [/\bez[- ]?(bar|barbell|curl bar)\b/g, " ezbar "],
  [/\btrap[- ]?bar\b|\bhex[- ]?bar\b/g, " trapbar "],
  [/\bbody[- ]?weight\b/g, " bodyweight "],
  [/\b(military|overhead) press\b/g, " shoulder press "],
  [/\bside (lateral )?raises?\b/g, " lateral raise "],
  [/\bhyper[- ]?extensions?\b/g, " back extension "],
  [/\brear delt(oid)? fl(y|ye|yes|ies)\b|\breverse fl(y|ye|yes|ies)\b/g, " reverse fly "],
  [/\bfl(ye|yes|ies)\b/g, " fly "],
  [/\bdb\b/g, " dumbbell "],
  [/\bbb\b/g, " barbell "],
  [/\bkb\b/g, " kettlebell "],
  [/\bbicep\b/g, " biceps "],
  [/\btricep\b/g, " triceps "],
  [/\blever(age)?\b/g, " machine "],
];

const STOP = new Set(["the", "with", "on", "to", "and", "of", "a", "an", "grip", "exercise", "version", "v2", "v3", "female", "male", "s"]);

// Kit words name the equipment, not the movement. Each maps to a family that mustn't clash.
const KIT: Record<string, string> = {
  dumbbell: "dumbbell",
  barbell: "barbell",
  ezbar: "barbell",
  trapbar: "barbell",
  olympic: "barbell",
  cable: "cable",
  rope: "cable",
  machine: "machine",
  sled: "machine",
  smith: "smith",
  band: "band",
  banded: "band",
  resistance: "band",
  kettlebell: "kettlebell",
  bodyweight: "bodyweight",
};

// Words that change the exercise. Missing or extra ones count double; clashing ones rule a match out.
const MODIFIERS = new Set(["incline", "decline", "close", "wide", "reverse", "onearm", "oneleg", "seated", "standing", "lying", "kneeling", "preacher", "hammer", "sumo", "romanian", "stiff", "front", "overhead", "bulgarian", "split", "jump", "sissy", "hack", "pendulum", "goblet", "deficit", "pause", "alternating", "negative", "assisted", "weighted", "spider", "concentration", "zottman", "jefferson", "landmine", "frog", "curtsy", "lateral", "behind", "upright"]);
const CLASHES = [["incline", "decline"], ["seated", "standing", "lying", "kneeling"], ["close", "wide"], ["sumo", "romanian", "stiff"]];

function words(text: string): string[] {
  let t = ` ${text.toLowerCase().replace(/[’']/g, "")} `;
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  return t
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !/(ss|us|ps|is)$/.test(w) ? w.slice(0, -1) : w));
}

type Parsed = { content: string[]; kit: string | null; mods: Set<string> };

function parse(name: string): Parsed {
  const all = words(name);
  const kits = [...new Set(all.filter((w) => KIT[w]).map((w) => KIT[w]))];
  const content = all.filter((w) => !KIT[w]);
  return { content, kit: kits.length === 1 ? kits[0] : null, mods: new Set(content.filter((w) => MODIFIERS.has(w))) };
}

/** Their kit family from WorkoutX's equipment field. */
function theirKit(equipment: string | null): string | null {
  const e = (equipment ?? "").toLowerCase();
  if (!e) return null;
  if (e.includes("smith")) return "smith";
  if (e.includes("dumbbell")) return "dumbbell";
  if (e.includes("kettlebell")) return "kettlebell";
  if (e.includes("cable") || e.includes("rope")) return "cable";
  if (e.includes("band")) return "band";
  if (/barbell|ez|trap|olympic/.test(e)) return "barbell";
  if (/lever|machine|sled/.test(e)) return "machine";
  if (/body ?weight|assisted|none/.test(e)) return "bodyweight";
  return null;
}

/** Our kit family from the exercise's kit list, when the name doesn't say. */
const OUR_KIT_KEYS: Record<string, string> = { db: "dumbbell", barbell: "barbell", kb: "kettlebell", smith: "smith", cable: "cable", pulldown: "cable", bands: "band" };
const MACHINE_KEYS = new Set(["legpress", "hacksquat", "pendulum", "legext", "legcurl", "hipthrust", "abductor", "glutekick", "calf", "chestpress", "pecdeck", "shpress", "rowmachine", "assist"]);
function kitFromKeys(keys: readonly string[]): string | null {
  const fams = new Set<string>();
  for (const k of keys) {
    if (OUR_KIT_KEYS[k]) fams.add(OUR_KIT_KEYS[k]);
    else if (MACHINE_KEYS.has(k)) fams.add("machine");
  }
  if (fams.size === 1) return [...fams][0];
  if (fams.size === 0 && keys.length && keys.every((k) => ["bench", "adjbench", "pullup", "dip", "backext", "rack"].includes(k))) return "bodyweight";
  return null;
}

export type OurExercise = { name: string; muscle?: string | null; equipment?: readonly string[] | null };

/** 0 to about 1.3; null when it can't be the same exercise. */
export function matchScore(ours: OurExercise, theirs: WxCandidate): number | null {
  // Words in brackets, "Cable kickback (triceps)", are a hint, not part of the name.
  const a = parse(ours.name.replace(/\([^)]*\)/g, " "));
  const hint = new Set(words((ours.name.match(/\(([^)]*)\)/g) ?? []).join(" ")));
  const b = parse(theirs.name);
  if (!a.content.length || !b.content.length) return null;

  // The movement: our last word that isn't a modifier (curl, row, squat, thrust, pulldown).
  const core = [...a.content].reverse().find((w) => !MODIFIERS.has(w)) ?? a.content[a.content.length - 1];
  if (!b.content.includes(core)) return null;

  const ourKit = a.kit ?? kitFromKeys(ours.equipment ?? []);
  const kit2 = b.kit ?? theirKit(theirs.equipment);
  if (ourKit && kit2 && ourKit !== kit2) return null;

  for (const group of CLASHES) {
    const x = group.filter((g) => a.mods.has(g));
    const y = group.filter((g) => b.mods.has(g));
    if (x.length && y.length && !x.some((g) => y.includes(g))) return null;
  }

  const A = new Set(a.content);
  const B = new Set(b.content);
  const weight = (w: string) => (MODIFIERS.has(w) ? 2 : 1);
  let shared = 0;
  let missing = 0;
  let extra = 0;
  A.forEach((w) => (B.has(w) ? (shared += weight(w)) : (missing += weight(w))));
  // Their extra words that our bracket hint or muscle explain (e.g. "triceps" kickback) don't count.
  const muscle = (ours.muscle ?? "").toLowerCase();
  B.forEach((w) => {
    if (A.has(w) || hint.has(w) || (muscle && w.length > 3 && muscle.includes(w.slice(0, 4)))) return;
    extra += weight(w);
  });
  let score = shared / (shared + missing + extra * 0.5);
  if (ourKit && kit2 && ourKit === kit2) score += 0.15;
  const where = `${theirs.target ?? ""} ${theirs.bodyPart ?? ""}`.toLowerCase();
  if (muscle && where && muscle.split(/[^a-z]+/).some((m) => m.length > 3 && where.includes(m.slice(0, 4)))) score += 0.1;
  for (const h of hint) if (where.includes(h.slice(0, 4))) score += 0.1;
  return score;
}

/**
 * The best few WorkoutX exercises for one of ours, best first, one per movement (the female
 * version where there is one, with its male counterpart).
 */
export function rankMatches(ours: OurExercise, catalogue: readonly WxCandidate[], max = 3): { female: string | null; male: string | null; name: string; score: number }[] {
  const scored: { c: WxCandidate; score: number }[] = [];
  for (const c of catalogue) {
    const score = matchScore(ours, c);
    if (score !== null && score >= SUGGEST_SCORE) scored.push({ c, score });
  }
  scored.sort((x, y) => y.score - x.score || (x.c.model === "female" ? -1 : 1));
  const out: { female: string | null; male: string | null; name: string; score: number }[] = [];
  const taken = new Set<string>();
  for (const { c, score } of scored) {
    if (taken.has(c.id)) continue;
    const female = c.model === "female" ? c.id : c.model === "male" ? c.counterpartId : null;
    const male = c.model === "male" ? c.id : c.model === "female" ? c.counterpartId : c.id;
    [female, male].forEach((x) => x && taken.add(x));
    out.push({ female, male, name: c.name, score: Math.round(score * 100) / 100 });
    if (out.length >= max) break;
  }
  return out;
}
