// Build a programme template with AI: the set questions, the brief they write, and the checks on what comes back.
// Shared by the form (Library > Programmes > Build with AI) and the server action that drafts it.

import { CLASS_FOCUS, EQUIPMENT, EQUIPMENT_GROUPS, GYM_PRESETS, missingKit, type EquipmentKey } from "@/lib/options";
import { exerciseMatches } from "@/lib/exercise-search";
import { SETS, capSets, isAbs, workingSets } from "@/lib/own-plans";
import { INTENSIFIERS, type IntensifierType } from "@/lib/training";
import type { TemplateWorkout, TrainingBody } from "@/lib/templates";

export type Answers = {
  who: "female" | "male" | "any";
  comp: "no" | "offseason" | "prep";
  cls: string;
  goal: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  days: number;
  split: SplitKey;
  mins: number;
  focus: string[];
  less: string[];
  /** What leg work leans towards: balanced, quads and hamstrings, or glutes and hamstrings. */
  lower: "bal" | "qh" | "gh";
  place: "big" | "small" | "home" | "none";
  kit: string[];
  style: "free" | "bal" | "mach";
  sets: number;
  reps: "low" | "mix" | "high";
  rir: number;
  hard: "no" | "few" | "each";
  ss: "no" | "yes";
  abs: "no" | "two" | "all";
  care: string[];
  must: string;
  ban: string;
  more: string;
};
export type SplitKey = "auto" | "full" | "ul" | "ppl" | "lower" | "part";

// ---------- the choices ----------

/** Training goals, and the training style each one means to the AI. */
const GOAL_STYLE: Record<string, string> = {
  "Muscle gain": "enough hard sets, moderate rests",
  Strength: "heavy main lifts, longer rests",
  "Muscle endurance": "higher reps, short rests",
  "Fat loss": "keep muscle while dieting",
  Recomp: "build muscle, stay lean",
  "General fitness": "all-round, easy to stick to",
};
export const BRIEF_GOALS = Object.keys(GOAL_STYLE);
/** The rep range a goal starts on. The coach can still change it. */
export const GOAL_REPS: Record<string, Answers["reps"]> = { "Muscle gain": "mix", Strength: "low", "Muscle endurance": "high" };
export const AREA_GROUPS = [
  { label: "Upper body", areas: ["Chest", "Back", "Shoulders", "Arms", "Abs"] },
  { label: "Lower body", areas: ["Quads", "Hamstrings", "Glutes", "Calves"] },
];
export const AREAS = AREA_GROUPS.flatMap((g) => g.areas);
export const MAX_LESS = 3;
export const CARE = ["Knees", "Lower back", "Shoulders", "Hips", "Wrists and elbows"];
export const CLASSES: Record<"female" | "male", string[]> = {
  female: ["Bikini", "Wellness", "Figure", "Women's physique", "Women's bodybuilding"],
  male: ["Men's physique", "Classic physique", "Men's bodybuilding"],
};
/** Lifting kit only: cardio machines don't change which lifts fit. */
export const KIT_GROUPS = EQUIPMENT_GROUPS.filter((g) => g.label !== "Cardio");
export const LIFT_KIT: EquipmentKey[] = KIT_GROUPS.flatMap((g) => g.keys);
export const PLACES: Record<Answers["place"], { label: string; kit: EquipmentKey[] }> = {
  big: { label: GYM_PRESETS.big.label, kit: LIFT_KIT },
  small: { label: GYM_PRESETS.small.label, kit: GYM_PRESETS.small.kit.filter((k) => LIFT_KIT.includes(k)) },
  home: { label: GYM_PRESETS.home.label, kit: GYM_PRESETS.home.kit },
  none: { label: "No kit", kit: [] },
};
export const SPLITS: Record<SplitKey, { label: string; days: number[] }> = {
  auto: { label: "Let AI pick", days: [2, 3, 4, 5, 6] },
  full: { label: "Full body", days: [2, 3, 4] },
  ul: { label: "Upper / lower", days: [2, 3, 4, 5, 6] },
  ppl: { label: "Push / pull / legs", days: [3, 5, 6] },
  lower: { label: "Legs and glutes led", days: [3, 4, 5, 6] },
  part: { label: "Body part split", days: [4, 5, 6] },
};

const LOWER: Record<number, string[]> = {
  3: ["Glutes and hamstrings", "Upper", "Quads and glutes"],
  4: ["Glutes and hamstrings", "Upper push", "Quads and glutes", "Upper pull"],
  5: ["Glutes and hamstrings", "Upper push", "Quads", "Upper pull", "Glutes"],
  6: ["Glutes and hamstrings", "Push", "Quads", "Pull", "Glutes", "Shoulders and arms"],
};
const PART: Record<number, string[]> = {
  4: ["Chest and triceps", "Legs", "Back and biceps", "Shoulders and arms"],
  5: ["Chest", "Back", "Legs", "Shoulders", "Arms"],
  6: ["Chest", "Back", "Quads", "Shoulders", "Hamstrings and glutes", "Arms"],
};

/** Session names when leg work leans to quads and hamstrings, so no session is named for glutes. */
const NO_GLUTES: Record<string, string> = { "Glutes and hamstrings": "Hamstrings", "Quads and glutes": "Quads", Glutes: "Legs", "Hamstrings and glutes": "Hamstrings" };

/** What each session is, in order. Null when the AI picks the split. */
export function weekOf({ split, days, lower }: Pick<Answers, "split" | "days" | "lower">): string[] | null {
  const lean = (a: string[] | undefined) => a?.map((x) => (lower === "qh" ? (NO_GLUTES[x] ?? x) : x)) ?? null;
  const cycle = (a: string[]) => Array.from({ length: days }, (_, i) => a[i % a.length]);
  if (split === "full") return ["A", "B", "C", "D"].slice(0, days).map((x) => `Full body ${x}`);
  if (split === "ul") return cycle(["Upper", "Lower"]);
  if (split === "ppl") return days === 5 ? ["Push", "Pull", "Legs", "Upper", "Lower"] : cycle(["Push", "Pull", "Legs"]);
  if (split === "lower") return lean(LOWER[days]);
  if (split === "part") return lean(PART[days]);
  return null;
}

export const START: Answers = {
  who: "female",
  comp: "no",
  cls: "",
  goal: "Muscle gain",
  level: "Intermediate",
  days: 4,
  split: "lower",
  mins: 60,
  focus: ["Glutes"],
  less: [],
  lower: "bal",
  place: "big",
  kit: LIFT_KIT,
  style: "bal",
  sets: SETS.typical,
  reps: "mix",
  rir: 2,
  hard: "few",
  ss: "no",
  abs: "two",
  care: [],
  must: "",
  ban: "",
  more: "",
};
export const PRESETS: Record<string, Partial<Answers>> = {
  "Women, glutes": {},
  "Men, upper body": { who: "male", split: "ul", focus: ["Chest", "Shoulders"], lower: "qh" },
  "Beginner, full body": { who: "any", goal: "General fitness", level: "Beginner", days: 3, split: "full", mins: 45, focus: [], style: "mach", sets: 9, rir: 3, hard: "no" },
  "Home, dumbbells": { who: "any", goal: "Fat loss", days: 3, split: "full", mins: 45, focus: [], place: "home", sets: 9, hard: "no", ss: "yes", reps: "high" },
  "Bikini, off-season": { comp: "offseason", cls: "Bikini", level: "Advanced", days: 5, focus: ["Glutes", "Shoulder caps"], rir: 1, hard: "each" },
  "Men's physique, prep": { who: "male", comp: "prep", cls: "Men's physique", level: "Advanced", days: 5, split: "ppl", focus: ["Upper chest", "Shoulder width"], lower: "qh", hard: "each" },
};
export const presetAnswers = (name: string): Answers => {
  const a = { ...START, ...PRESETS[name] };
  return { ...a, kit: PLACES[a.place].kit };
};

/** Body areas, with the class's own ones first for a competitor. */
export const focusChoices = (a: Pick<Answers, "comp" | "cls">) => [...new Set([...((a.comp !== "no" && CLASS_FOCUS[a.cls]) || []), ...AREAS])];

/** Drops answers that no longer fit the others (a class after switching to men, a 3-day split on 5 days). */
export function fitAnswers(a: Answers): Answers {
  const comp = a.who === "any" ? "no" : a.comp;
  const cls = comp !== "no" && a.who !== "any" && CLASSES[a.who].includes(a.cls) ? a.cls : "";
  const areas = focusChoices({ comp, cls });
  const focus = a.focus.filter((f) => areas.includes(f)).slice(0, 2);
  return {
    ...a,
    comp,
    cls,
    focus,
    goal: BRIEF_GOALS.includes(a.goal) ? a.goal : START.goal,
    split: SPLITS[a.split].days.includes(a.days) ? a.split : "auto",
    less: a.less.filter((l) => AREAS.includes(l) && !focus.includes(l)).slice(0, MAX_LESS),
    kit: a.kit.filter((k) => (LIFT_KIT as string[]).includes(k)),
    care: a.care.filter((c) => CARE.includes(c)),
  };
}

// ---------- the brief ----------

const kitLabel = (k: string) => EQUIPMENT[k as EquipmentKey];
const REPS = { low: "5 to 8 on main lifts, 8 to 12 on the rest", mix: "6 to 12", high: "10 to 20" };
const WHO = { female: "Female", male: "Male", any: "Female or male" };

/** The answers as plain lines, always in the same order. `forNotes` is for pasting into a client's Draft with AI, which can't set intensifiers. */
export function briefText(a: Answers, forNotes = false): string {
  const week = weekOf(a);
  const gone = LIFT_KIT.filter((k) => !a.kit.includes(k)).map(kitLabel);
  const kit = !a.kit.length
    ? "none, bodyweight only"
    : !gone.length
      ? "full commercial gym"
      : gone.length <= a.kit.length
        ? `full commercial gym without ${gone.join(", ")}`
        : `only ${a.kit.map(kitLabel).join(", ")}`;
  const note = forNotes ? ", written in the exercise note" : "";
  return [
    `For: ${WHO[a.who]}, ${a.comp === "no" ? "not competing" : `${a.cls || "stage"} competitor, ${a.comp === "prep" ? "in prep" : "off-season"}`}`,
    `Training goal: ${a.goal} (${GOAL_STYLE[a.goal]})`,
    `Level: ${a.level}`,
    `Days a week: ${a.days}`,
    week ? `Split: ${week.map((x, i) => `Day ${i + 1} ${x}`).join(", ")}` : "Split: your choice, no muscle group trained hard two days running",
    `Session length: ${a.mins} minutes`,
    `Focus: ${a.focus.length ? `${a.focus.join(" and ")} (train first, most weekly sets)` : "balanced, no priority area"}`,
    a.less.length ? `Less work on: ${a.less.join(", ")} (just enough to maintain, 6 direct sets a week at most)` : null,
    a.lower === "bal" ? null : `Leg work: ${a.lower === "qh" ? "mainly quads and hamstrings, little direct glute work" : "mainly glutes and hamstrings, less direct quad work"}`,
    `Equipment: ${kit}`,
    a.place === "big" || a.place === "small" ? `Preference: ${{ free: "mostly free weights", bal: "balance of free weights and machines", mach: "mostly machines and cables" }[a.style]}` : null,
    `Working sets: about ${a.sets} a session, never over ${SETS.max} (abs and warm-ups not counted)`,
    `Reps: ${REPS[a.reps]}, ${a.rir} RIR`,
    `Intensifiers: ${a.hard === "no" ? "none" : `${a.hard === "few" ? "2 or 3 across the week" : "one each session"}, last set of an isolation exercise${note}`}`,
    `Supersets: ${a.ss === "yes" ? "yes, to save time" : "none"}`,
    `Abs: ${a.abs === "no" ? "none" : `${a.abs === "two" ? "twice a week" : "every session"}, crunch and leg raise types only`}`,
    a.care.length ? `Go easy on: ${a.care.join(", ")}` : null,
    a.must.trim() ? `Must include: ${a.must.trim()}` : null,
    a.ban.trim() ? `Leave out: ${a.ban.trim()}` : null,
    a.more.trim() ? `Also: ${a.more.trim()}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Rough session length in minutes, to the nearest 5. */
export const estMinutes = (a: Answers) => Math.round((8 + a.sets * (a.ss === "yes" ? 2.8 : 3.5) + (a.abs === "all" ? 6 : 0)) / 5) * 5;

/** Answers that pull against each other. Warnings only: the coach can still draft. */
export function clashes(a: Answers): string[] {
  const est = estMinutes(a);
  return [
    a.comp !== "no" && !a.cls ? "Pick a class." : null,
    (a.goal === "Strength" && a.reps === "high") || (a.goal === "Muscle endurance" && a.reps === "low") ? `Those rep ranges don't match ${a.goal.toLowerCase()}.` : null,
    est > a.mins ? `${a.sets} working sets takes about ${est} minutes. Drop the sets or allow longer than ${a.mins}.` : null,
    a.lower === "qh" && a.focus.some((f) => /glute/i.test(f)) ? "Glutes are a focus, but leg work leans to quads and hamstrings." : null,
    a.level === "Beginner" && (a.hard !== "no" || a.rir === 1) ? "Beginners usually do better with 2 or 3 reps left and no intensifiers." : null,
    a.level === "Beginner" && a.days > 4 ? `${a.days} days is a lot for a beginner. 3 is a good start.` : null,
  ].filter((x): x is string => !!x);
}

// ---------- the draft ----------

export type LibEx = { id: string; name: string; muscle: string; equipment: string[] | null };

/** "Hip thrust, seated leg curl" as separate names. */
const names = (s: string) =>
  s
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 2);

/** A typed exercise name against a real one, with or without the plural ("burpees" finds "Burpee"). */
const fits = (typed: string, e: { name: string; muscle: string }) => exerciseMatches(typed, e) || exerciseMatches(typed.replace(/(\w{3,})s\b/g, "$1"), e);

/** The exercises the AI may use: ones the kit covers, without anything listed under Leave out. */
export function usableFor(a: Answers, library: LibEx[]): LibEx[] {
  const ban = names(a.ban);
  return library.filter(
    (e) => e.muscle !== "Cardio" && e.muscle !== "Mobility" && missingKit(e.equipment ?? [], a.kit).length === 0 && !ban.some((b) => fits(b, { name: e.name, muscle: "" })),
  );
}

export type DraftEx = {
  /** The exercise's number in the list the AI was given. */
  n: number;
  superset_with_previous: boolean;
  warmup_sets: number;
  work_sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  tempo: string;
  intensifier: IntensifierType | "none";
  notes: string;
};
export type DraftProgramme = { summary: string; notes: string; workouts: { name: string; exercises: DraftEx[] }[] };

const int = (v: number, lo: number, hi: number, or: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : or)));

/** Turns the AI's draft into template sessions, holding it to the answers wherever that can be done exactly. */
export function draftWorkouts(d: DraftProgramme, a: Answers, usable: LibEx[]): TemplateWorkout[] {
  const byId = new Map(usable.map((e) => [e.id, e]));
  const week = weekOf(a);
  let hardLeft = a.hard === "no" ? 0 : a.hard === "few" ? 3 : a.days;
  return d.workouts
    .map((w) => {
      const seen = new Set<string>();
      const list = w.exercises.flatMap((e) => {
        const ex = usable[e.n - 1];
        if (!ex || seen.has(ex.id)) return [];
        seen.add(ex.id);
        return [{ ...e, exercise_id: ex.id, name: ex.name, work_sets: int(e.work_sets, 1, 6, 3) }];
      });
      capSets(list, byId, Math.min(SETS.max, a.sets + 2));
      return { name: w.name, list: list.slice(0, 15) };
    })
    .filter((w) => w.list.length)
    .slice(0, a.days)
    .map((w, wi) => {
      const label = week?.[wi] ?? w.name.replace(/^day\s*\d+\s*[:.-]?\s*/i, "").trim();
      let used = false;
      return {
        name: (label ? `Day ${wi + 1}: ${label}` : `Day ${wi + 1}`).slice(0, 60),
        weekdays: [],
        exercises: w.list.map((e, i) => {
          const lo = int(e.reps_min, 1, 50, 8);
          const hi = Math.max(lo, int(e.reps_max, 1, 50, lo));
          const hard = e.intensifier !== "none" && !used && hardLeft > 0;
          if (hard) {
            used = true;
            hardLeft -= 1;
          }
          return {
            exercise_id: e.exercise_id,
            exercise: e.name,
            linked_to_previous: a.ss === "yes" && i > 0 && e.superset_with_previous,
            warmup_sets: int(e.warmup_sets, 0, 4, 0),
            work_sets: e.work_sets,
            reps_type: lo === hi ? ("fixed" as const) : ("range" as const),
            reps_min: lo,
            reps_max: hi,
            tempo: /^[\dXx]-[\dXx]-[\dXx]-[\dXx]$/.test(e.tempo.trim()) ? e.tempo.trim() : null,
            effort_type: "RIR" as const,
            effort_value: String(a.rir),
            rest_seconds: int(e.rest_seconds, 0, 300, 90),
            intensifier: hard && e.intensifier !== "none" ? INTENSIFIERS[e.intensifier].blank : null,
            intensifier_on: "last" as const,
            film_set: null,
            notes: e.notes.trim().slice(0, 300) || null,
          };
        }),
      };
    });
}

/** "Glutes and Back, Strength, 4 days". No colon, so it can never be taken for one of the templates given to trials automatically. */
export function templateName(a: Answers): string {
  const who = a.comp === "no" ? null : `${a.cls || "Competitor"}${a.comp === "offseason" ? " off-season" : " prep"}`;
  return `${[who, a.focus.join(" and "), a.goal, `${a.days} days`].filter(Boolean).join(", ")}${a.place === "home" || a.place === "none" ? ", home" : ""}`.slice(0, 80);
}

/** The template's tags, so the filters find it. */
export function templateTags(a: Answers) {
  return {
    goal: a.comp === "prep" ? "Contest prep" : a.comp === "offseason" ? "Off-season" : a.goal,
    level: a.level,
    location: a.place === "big" || a.place === "small" ? ("Gym" as const) : ("Home" as const),
    audience: a.who,
    competitor: a.comp === "no" ? ("no" as const) : ("yes" as const),
    tags: ["ai draft", ...a.focus.map((f) => f.toLowerCase())],
  };
}

// ---------- checks ----------

/** The library muscle groups behind a focus area, including the class ones ("Shoulder caps", "Glute-ham tie-in"). */
export function focusMuscles(area: string): string[] {
  const has = (re: RegExp) => re.test(area);
  return [
    has(/glute/i) ? ["Glutes"] : [],
    has(/ham/i) ? ["Hamstrings"] : [],
    has(/quad/i) ? ["Quads"] : [],
    has(/legs/i) ? ["Quads", "Hamstrings", "Glutes"] : [],
    has(/calves/i) ? ["Calves"] : [],
    has(/chest/i) ? ["Chest"] : [],
    has(/back/i) ? ["Back"] : [],
    has(/shoulder/i) ? ["Shoulders"] : [],
    has(/arms/i) ? ["Biceps", "Triceps", "Arms"] : [],
    has(/abs/i) ? ["Core"] : [],
  ].flat();
}

export type Check = { ok: boolean; text: string };

/** How a drafted template measures up to the answers behind it. */
export function draftChecks(body: Pick<TrainingBody, "workouts">, a: Answers, library: LibEx[]): Check[] {
  const byId = new Map(library.map((e) => [e.id, e]));
  const days = body.workouts.map((w) =>
    w.exercises.flatMap((e) => {
      const ex = e.exercise_id ? byId.get(e.exercise_id) : undefined;
      return ex ? [{ ...ex, work_sets: e.work_sets }] : [];
    }),
  );
  const all = days.flat();
  const setsOf = (list: typeof all, muscles: string[]) => list.filter((e) => muscles.includes(e.muscle)).reduce((n, e) => n + e.work_sets, 0);
  const out: Check[] = [];

  const count = days.length;
  out.push({ ok: count === a.days, text: count === a.days ? `${count} sessions, as asked` : `${count} ${count === 1 ? "session" : "sessions"}, but you asked for ${a.days}` });

  const sets = days.map(workingSets);
  const lo = Math.min(...sets);
  const hi = Math.max(...sets);
  out.push({ ok: lo >= a.sets - 2 && hi <= Math.min(SETS.max, a.sets + 2), text: `${lo === hi ? lo : `${lo} to ${hi}`} working sets a session, abs not counted (you asked for about ${a.sets})` });

  for (const f of a.focus) {
    const m = focusMuscles(f);
    const on = days.filter((d) => setsOf(d, m) > 0).length;
    out.push({ ok: on >= Math.min(2, a.days - 1), text: `${f}: ${setsOf(all, m)} direct sets a week over ${on} ${on === 1 ? "session" : "sessions"}` });
  }

  for (const l of a.less) {
    const n = setsOf(all, focusMuscles(l));
    out.push({ ok: n <= 6, text: `${l}: ${n} direct sets a week (you asked for less)` });
  }
  if (a.lower !== "bal") {
    const [main, other] = a.lower === "qh" ? [["Quads", "Hamstrings"], ["Glutes"]] : [["Glutes", "Hamstrings"], ["Quads"]];
    const [m, o] = [setsOf(all, main), setsOf(all, other)];
    out.push({ ok: m > o, text: `Legs: ${m} direct sets for ${main.join(" and ").toLowerCase()}, ${o} for ${other[0].toLowerCase()}` });
  }

  if (a.split !== "full" && a.days >= 4) {
    const twice = [...new Set(all.map((e) => e.muscle))].filter((m) => m !== "Core" && days.some((d, i) => i > 0 && setsOf(d, [m]) >= 6 && setsOf(days[i - 1], [m]) >= 6));
    out.push({ ok: !twice.length, text: twice.length ? `${twice.join(" and ")} trained hard two sessions running` : "No muscle group trained hard two sessions running" });
  }

  const abs = days.filter((d) => d.some(isAbs)).length;
  const want = a.abs === "no" ? 0 : a.abs === "two" ? Math.min(2, a.days) : a.days;
  if (abs !== want) out.push({ ok: false, text: `Abs in ${abs} ${abs === 1 ? "session" : "sessions"}, but you asked for ${want || "none"}` });

  const noKit = all.filter((e) => missingKit(e.equipment ?? [], a.kit).length);
  out.push({ ok: !noKit.length, text: noKit.length ? `Needs kit you didn't tick: ${[...new Set(noKit.map((e) => e.name))].join(", ")}` : "Every exercise uses the kit you picked" });

  for (const m of names(a.must)) {
    const hit = all.some((e) => fits(m, e));
    out.push({ ok: hit, text: hit ? `Includes ${m}` : `Couldn't find ${m} in it. Add it, or check it's in your Library` });
  }
  return out;
}
