// Warm-ups, cool-downs and extra mobility around a workout (Adam, 2 Dec 2026 NZ).
// Built from the session's own muscles, so they fit the day. None of it counts as working sets.
// Shared by the client tracker and Adam's controls; no server-only code here.

export type Move = { name: string; dose: string };
/** What the client sees for one block. */
export type Block = { title: string; minutes: number; steps: { label: string; moves: Move[] }[] };

/** A session's own setting: null = built automatically. */
export type BlockSetting = { off: true } | { moves: Move[] } | null;

export type WarmSettings = { warmups: boolean; cooldowns: boolean; ramp_sets: boolean; mobility: MobilityArea[] };
export const WARM_DEFAULTS: WarmSettings = { warmups: true, cooldowns: true, ramp_sets: true, mobility: [] };

/** How a client got on, saved on the workout log. */
export type WarmDone = Partial<Record<"warmup" | "cooldown" | "mobility", "done" | "part" | "skipped">>;

// ---------- the moves ----------
// Names match the exercise library (SQL 0054), so a demo Adam adds there plays here too.
const M = (name: string, dose: string): Move => ({ name, dose });

const PULSE = {
  bike: M("Bike, easy", "2 min, warm and a little out of breath"),
  rower: M("Rower, easy", "2 min, warm and a little out of breath"),
  cross: M("Cross-trainer, easy", "2 min, warm and a little out of breath"),
  home: M("March or jog on the spot", "2 min, warm and a little out of breath"),
  any: M("Easy cardio, your choice", "2 min on a bike, rower or brisk walk"),
};

const LOOSEN = {
  legSwings: M("Leg swings", "10 each way, each leg"),
  wgs: M("World's greatest stretch", "5 each side, slow"),
  bwSquat: M("Bodyweight squat", "10, slow, sit deep"),
  bridge: M("Glute bridge", "12, squeeze at the top"),
  armCircles: M("Arm circles", "10 forwards, 10 back"),
  scapPushUp: M("Scapular push-up", "10, arms straight"),
  pullApart: M("Band pull-apart", "15, squeeze shoulder blades"),
  wallSlide: M("Wall slide", "10, slow"),
  catCow: M("Cat-cow", "8, slow"),
  thread: M("Thread the needle", "6 each side"),
  deadHang: M("Dead hang", "20 to 30 s, relax into it"),
  yRaise: M("Prone Y raise", "10, light and slow"),
};

const STRETCH: Record<string, Move> = {
  Quads: M("Couch stretch", "30 s each leg"),
  Hamstrings: M("Standing hamstring stretch", "30 s each leg"),
  Glutes: M("Figure-four glute stretch", "30 s each side"),
  Calves: M("Wall calf stretch", "30 s each leg"),
  Chest: M("Doorway chest stretch", "30 s each side"),
  Back: M("Child's pose reach", "40 s, reach left then right"),
  Shoulders: M("Cross-body shoulder stretch", "30 s each arm"),
  Triceps: M("Overhead triceps stretch", "30 s each arm"),
  Biceps: M("Wall biceps stretch", "30 s each arm"),
  Forearms: M("Wrist flexor stretch", "30 s each arm"),
  Arms: M("Overhead triceps stretch", "30 s each arm"),
};
const WALK = M("Walk it off", "30 s to 1 min easy, slow your breathing");
const EXTRA = [M("Pigeon stretch", "45 s each side"), M("Hip circles", "8 each way, each leg"), M("Lat stretch on a bench", "40 s each side")];

export const MOBILITY = {
  hips: { label: "Hips", moves: [M("90/90 hip switch", "8 each side"), M("Half-kneeling hip flexor stretch", "40 s each side")] },
  ankles: { label: "Ankles", moves: [M("Knee-to-wall ankle rock", "10 each ankle"), M("Deep squat hold", "30 to 45 s")] },
  upperback: { label: "Upper back", moves: [M("Open book rotation", "8 each side"), M("Cat-cow", "8, slow")] },
  shoulders: { label: "Shoulders", moves: [M("Wall slide", "10, slow"), M("Band or broomstick pass-through", "10, wide grip")] },
  hamstrings: { label: "Hamstrings", moves: [M("Lying hamstring stretch", "40 s each leg"), M("Inchworm", "5, slow")] },
  lowerback: { label: "Lower back", moves: [M("Child's pose", "45 s, breathe slowly"), M("Lying spinal twist", "30 s each side")] },
} as const;
export type MobilityArea = keyof typeof MOBILITY;
export const MOBILITY_AREAS = Object.keys(MOBILITY) as MobilityArea[];

/** Every move Adam can pick for a custom warm-up or cool-down, with its usual amount. */
export const ALL_MOVES: Move[] = (() => {
  const all = [...Object.values(PULSE), ...Object.values(LOOSEN), ...Object.values(STRETCH), WALK, ...EXTRA, ...Object.values(MOBILITY).flatMap((a) => a.moves)];
  const seen = new Set<string>();
  return all.filter((m) => !seen.has(m.name) && seen.add(m.name)).sort((a, b) => a.name.localeCompare(b.name));
})();

// ---------- reading the session ----------

type SessionExercise = { muscle?: string | null; name: string; work_sets: number; equipment?: string[] | null };
export type SessionKind = "lower" | "glutes" | "push" | "pull" | "upper" | "full";

const LOWER = ["Quads", "Hamstrings", "Glutes", "Calves"];
const GYM_KIT = ["barbell", "rack", "smith", "legpress", "hacksquat", "pendulum", "legext", "legcurl", "hipthrust", "abductor", "glutekick", "calf", "chestpress", "pecdeck", "shpress", "pulldown", "rowmachine", "assist", "cable", "backext"];
const isCurl = (name: string) => /curl/i.test(name) && !/leg curl|hamstring/i.test(name);

/** Working sets by muscle (abs left out, like the 15-set cap). Triceps count as push, biceps and forearms as pull (old "Arms" rows split by name). */
function setsBy(list: SessionExercise[]) {
  const by: Record<string, number> = {};
  let push = 0;
  let pull = 0;
  for (const e of list) {
    const m = e.muscle ?? "";
    if (!m || m === "Core" || m === "Cardio" || m === "Mobility") continue;
    const n = Math.max(0, e.work_sets || 0);
    by[m] = (by[m] ?? 0) + n;
    if (m === "Chest" || m === "Shoulders" || m === "Triceps" || (m === "Arms" && !isCurl(e.name))) push += n;
    if (m === "Back" || m === "Biceps" || m === "Forearms" || (m === "Arms" && isCurl(e.name))) pull += n;
  }
  return { by, push, pull };
}

export function sessionKind(list: SessionExercise[]): SessionKind {
  const { by, push, pull } = setsBy(list);
  const full = by["Full body"] ?? 0;
  const lower = LOWER.reduce((a, m) => a + (by[m] ?? 0), 0);
  const upper = push + pull;
  const all = lower + upper + full;
  if (!all) return "full";
  if (lower >= all * 0.7) return (by.Glutes ?? 0) + (by.Hamstrings ?? 0) > (by.Quads ?? 0) ? "glutes" : "lower";
  if (upper >= all * 0.7) return push >= pull * 2 ? "push" : pull >= push * 2 ? "pull" : "upper";
  return "full";
}

/** Where the session happens: "home" (named so, or bodyweight and bands only), "gym" (needs gym kit) or "either" (dumbbells and the like). */
export function venue(list: SessionExercise[], name = ""): "home" | "gym" | "either" {
  const kit = list.flatMap((e) => e.equipment ?? []);
  if (/\bhome\b/i.test(name) || kit.every((k) => k === "bands")) return "home";
  return kit.some((k) => GYM_KIT.includes(k)) ? "gym" : "either";
}

const KIND_LABEL: Record<SessionKind, string> = { lower: "legs", glutes: "legs and glutes", push: "chest, shoulders and arms", pull: "back and arms", upper: "upper body", full: "the whole body" };

// ---------- building the blocks ----------

export function autoWarmup(list: SessionExercise[], name = ""): Move[] {
  const kind = sessionKind(list);
  const where = venue(list, name);
  const home = where === "home";
  const pulse = home ? PULSE.home : where === "either" ? PULSE.any : kind === "lower" || kind === "glutes" ? PULSE.bike : kind === "full" ? PULSE.cross : PULSE.rower;
  const L = LOOSEN;
  const loosen: Record<SessionKind, Move[]> = {
    lower: [L.legSwings, L.wgs, L.bwSquat],
    glutes: [L.legSwings, L.wgs, L.bridge],
    push: [L.armCircles, L.scapPushUp, home ? L.wallSlide : L.pullApart],
    pull: [L.catCow, L.thread, home ? L.yRaise : L.deadHang],
    upper: [L.armCircles, L.thread, home ? L.wallSlide : L.pullApart],
    full: [L.legSwings, L.wgs, L.armCircles],
  };
  return [pulse, ...loosen[kind]];
}

export function autoCooldown(list: SessionExercise[]): Move[] {
  const { by } = setsBy(list);
  const top = Object.entries(by)
    .filter(([m]) => STRETCH[m])
    .sort((a, b) => b[1] - a[1])
    .map(([m]) => STRETCH[m]);
  const pad = [STRETCH.Back, STRETCH.Glutes, STRETCH.Hamstrings, STRETCH.Chest];
  const picks: Move[] = [];
  for (const m of [...top, ...pad]) if (picks.length < 3 && !picks.some((p) => p.name === m.name)) picks.push(m);
  return [WALK, ...picks];
}

/** Roughly how long a list of moves takes, in whole minutes. */
export function minutesFor(moves: Move[]) {
  const secs = moves.reduce((a, m) => {
    const min = /^(\d+) min/.exec(m.dose);
    if (min) return a + Number(min[1]) * 60;
    const each = /each (side|leg|arm|ankle|way)/.test(m.dose) ? 2 : 1;
    const s = /(\d+)(?: to (\d+))? s\b/.exec(m.dose);
    if (s) return a + (Number(s[2] ?? s[1]) + 5) * each;
    return a + 35 * each;
  }, 0);
  return Math.max(1, Math.round(secs / 60));
}

const readSetting = (v: unknown): BlockSetting => {
  if (!v || typeof v !== "object") return null;
  if ((v as { off?: unknown }).off === true) return { off: true };
  const moves = (v as { moves?: unknown }).moves;
  if (Array.isArray(moves)) return { moves: moves.filter((m): m is Move => !!m && typeof m.name === "string").map((m) => ({ name: m.name.slice(0, 80), dose: String(m.dose ?? "").slice(0, 80) })) };
  return null;
};
export const blockSetting = readSetting;

export function readWarmSettings(row: Record<string, unknown> | null | undefined): WarmSettings {
  if (!row) return WARM_DEFAULTS;
  const b = (k: keyof WarmSettings, d: boolean) => (typeof row[k] === "boolean" ? (row[k] as boolean) : d);
  const mob = Array.isArray(row.mobility) ? (row.mobility as string[]).filter((a): a is MobilityArea => a in MOBILITY) : [];
  return { warmups: b("warmups", true), cooldowns: b("cooldowns", true), ramp_sets: b("ramp_sets", true), mobility: mob };
}

/** The three blocks a client sees for one session (any of them can be null). */
export function blocksFor(list: SessionExercise[], s: WarmSettings, warmup: BlockSetting, cooldown: BlockSetting, name = "") {
  const pick = (setting: BlockSetting, auto: () => Move[]) => (setting && "off" in setting ? null : setting && "moves" in setting ? (setting.moves.length ? setting.moves : null) : auto());
  const kind = sessionKind(list);
  const wMoves = s.warmups ? pick(warmup, () => autoWarmup(list, name)) : null;
  const cMoves = s.cooldowns ? pick(cooldown, () => autoCooldown(list)) : null;
  const custom = !!(warmup && "moves" in warmup);
  const warm: Block | null = wMoves
    ? {
        title: "Warm-up",
        minutes: minutesFor(wMoves),
        steps: custom || !Object.values(PULSE).some((p) => p.name === wMoves[0].name)
          ? [{ label: "", moves: wMoves }]
          : [
              { label: "Get warm", moves: wMoves.slice(0, 1) },
              { label: `Loosen up for ${KIND_LABEL[kind]}`, moves: wMoves.slice(1) },
            ],
      }
    : null;
  const cool: Block | null = cMoves ? { title: "Cool-down", minutes: minutesFor(cMoves), steps: [{ label: "", moves: cMoves }] } : null;
  const mobMoves = s.mobility.flatMap((a) => MOBILITY[a].moves).filter((m, i, all) => all.findIndex((x) => x.name === m.name) === i);
  const mobility: Block | null = mobMoves.length
    ? { title: s.mobility.map((a) => MOBILITY[a].label).join(" & ").replace(/ & (?=.* & )/g, ", "), minutes: minutesFor(mobMoves), steps: [{ label: "", moves: mobMoves }] }
    : null;
  return { warm, cool, mobility };
}

/** The first lift that should get build-up sets, if it has none: the first non-abs exercise using kit. */
export function rampIndex(list: (SessionExercise & { warmup_sets: number; reps_type?: string })[]) {
  const i = list.findIndex((e) => e.muscle !== "Core" && e.muscle !== "Mobility" && e.muscle !== "Cardio");
  if (i < 0) return -1;
  const e = list[i];
  if (e.warmup_sets > 0 || e.reps_type === "time" || !(e.equipment ?? []).some((k) => k !== "bands")) return -1;
  return i;
}
export const RAMP_SETS = 2;
export const RAMP_HINTS = ["About half your working weight", "About three quarters"];
