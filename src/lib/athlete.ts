// Athletes (0099_athlete_setup.sql): sport, position and season on the client, sessions split into blocks,
// and logging that fits the exercise. Only used for clients the coach has marked as athletes.
// Shared by server and client components, so nothing server-only in here.

import { isDate } from "@/lib/nutrition";

export const SPORTS = ["Rugby", "Football", "Netball", "Hockey", "Basketball", "Racket sports", "Combat sports", "Cricket", "Distance running", "Other"] as const;
export type Sport = (typeof SPORTS)[number];
/** Only rugby has templates by position so far. */
export const POSITIONS: Partial<Record<Sport, string[]>> = {
  Rugby: ["prop", "hooker", "second row", "flanker", "number 8", "scrum-half", "fly-half", "centre", "winger", "full-back"],
};
export const SEASONS = ["off-season", "pre-season", "in-season"] as const;
export type Season = (typeof SEASONS)[number];

export type Athlete = {
  sport: Sport;
  position: string | null;
  season: Season;
  /** When this part of the season started, for "week 3". */
  since: string | null;
  /** 1 Monday to 7 Sunday. In season only. */
  match_day: number | null;
  /** Club training days. Not used off-season. */
  club_days: number[];
};

const isDay = (d: unknown): d is number => Number.isInteger(d) && (d as number) >= 1 && (d as number) <= 7;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Null = not an athlete (or 0099 hasn't been run). Tidies anything that doesn't fit the season. */
export function readAthlete(raw: unknown): Athlete | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const sport = SPORTS.find((s) => s === a.sport);
  const season = SEASONS.find((s) => s === a.season);
  if (!sport || !season) return null;
  const match_day = season === "in-season" && isDay(a.match_day) ? a.match_day : null;
  const club = season !== "off-season" && Array.isArray(a.club_days) ? a.club_days.filter(isDay) : [];
  return {
    sport,
    position: POSITIONS[sport]?.find((p) => p === a.position) ?? null,
    season,
    since: isDate(a.since as string | undefined) ? (a.since as string) : null,
    match_day,
    club_days: [...new Set(club)].filter((d) => d !== match_day).sort(),
  };
}

/** "Rugby, prop. Pre-season, week 3" */
export function athleteLine(a: Athlete, today: string) {
  const days = a.since ? Math.round((+new Date(`${today}T12:00:00Z`) - +new Date(`${a.since}T12:00:00Z`)) / 86_400_000) : -1;
  const who = a.sport === "Other" ? "Athlete" : a.position ? `${a.sport}, ${a.position}` : a.sport;
  return `${who}. ${cap(a.season)}${days >= 0 ? `, week ${Math.floor(days / 7) + 1}` : ""}`;
}

/** Match or club training on a weekday (1 to 7). */
export const sportOn = (a: Athlete | null, day: number): "Match" | "Club training" | null =>
  !a ? null : a.match_day === day ? "Match" : a.club_days.includes(day) ? "Club training" : null;

/** Short enough for a day in the week strip. */
export const sportShort = (a: Athlete | null, day: number) => sportOn(a, day)?.replace(" training", "") ?? null;

// ---------- the suggested template and the week it makes ----------

export const gymDayChoices = (a: Athlete) => (a.sport === "Other" ? [2, 3] : a.sport === "Rugby" ? (a.season === "in-season" ? [2, 3] : [3, 4]) : a.season === "in-season" ? [2] : [3]);

/** Templates are found by name (supabase/templates/src/sports.py). Null = nothing to suggest yet. */
export function templateName(a: Athlete, days: number): string | null {
  if (a.sport === "Other") return `Athlete foundations, ${days} days`;
  if (POSITIONS[a.sport] && !a.position) return null;
  return `${a.position ? `${a.sport} ${a.position}` : a.sport}, ${a.season}, ${days} days`;
}

/** Which weekday each session goes on, in the template's own order. In season they count back from the match. */
export function gymWeek(a: Athlete, days: number): number[] {
  if (a.match_day) {
    const back = (n: number) => ((a.match_day! - n + 6) % 7) + 1;
    return [back(5), back(3), back(1)].slice(0, days);
  }
  return days === 2 ? [1, a.sport !== "Other" && a.season === "in-season" ? 3 : 4] : days === 3 ? [1, 3, 5] : [1, 2, 4, 5];
}

// ---------- blocks ----------

export const BLOCKS = ["Speed", "Power", "Strength", "Robustness", "Trunk"] as const;
export type SessionBlock = (typeof BLOCKS)[number];
export const BLOCK_INFO: Record<SessionBlock, { label: string; hint: string }> = {
  Speed: { label: "Speed", hint: "Flat out, full rest" },
  Power: { label: "Power", hint: "Every rep fast" },
  Strength: { label: "Strength", hint: "Heavy, with good form" },
  Robustness: { label: "Robustness", hint: "Keeps you fit to play" },
  Trunk: { label: "Core and neck", hint: "Strong and steady" },
};
export const readBlock = (v: unknown): SessionBlock | null => BLOCKS.find((b) => b === v) ?? null;

type Ex = { name: string; muscle?: string | null; reps_type?: string; block?: string | null };

/** The part of the session an exercise belongs to: the coach's choice, or worked out from what it is. */
export function blockOf(e: Ex): SessionBlock {
  const set = readBlock(e.block);
  if (set) return set;
  const k = measureOf(e);
  if (k === "time") return "Speed";
  if (k === "jump" || /\b(jumps?|bounds?|hops?|pogo|landings?|throws?|toss|slams?|med ball|explosive|power clean|cleans?|snatch|jerk|push press|high pull|prowler|swings?)\b/i.test(e.name)) return "Power";
  if (/\bneck\b/i.test(e.name) || (e.muscle === "Core" && !/copenhagen/i.test(e.name) && k !== "carry")) return "Trunk";
  if (k === "carry" || /nordic|copenhagen|face pull|external rotation|tibialis|leg curl|calf raise/i.test(e.name)) return "Robustness";
  return "Strength";
}

// ---------- what a set logs ----------

/** lift: kg and reps. time: seconds. jump: cm. carry: kg and metres. tick: nothing to write down. */
export type Measure = "lift" | "time" | "jump" | "carry" | "tick";

export function measureOf(e: Ex): Measure {
  const n = e.name;
  if (/\bsprints?\b|\bshuttle\b|zigzag|cone run/i.test(n)) return "time";
  if (/farmer|\bcarry\b|prowler|\bsled\b|\byoke\b|bear crawl/i.test(n)) return "carry";
  if (/med ball|medicine ball/i.test(n)) return "tick";
  if (e.reps_type === "time" || /\bplank\b|\bhold\b/i.test(n)) return "tick";
  if (/pogo|\bhops?\b|skater|landing|\bbounds?\b/i.test(n)) return "tick";
  // Loaded jumps log the weight, like a lift.
  if (/\bjumps?\b/i.test(n)) return /trap bar|dumbbell|barbell|kettlebell|rope|jack/i.test(n) ? "lift" : "jump";
  return "lift";
}

/** The boxes on a set row. The first is kept in the draft as "weight", the second as "reps". */
export const FIELDS: Record<Measure, { label: string; unit: string }[]> = {
  lift: [{ label: "kg", unit: "kg" }, { label: "Reps", unit: "reps" }],
  time: [{ label: "Best rep, seconds", unit: "s" }],
  jump: [{ label: "Best jump, cm", unit: "cm" }],
  carry: [{ label: "kg", unit: "kg" }, { label: "Metres", unit: "m" }],
  tick: [],
};

export type SetNumbers = { weight_kg: number | null; reps: number | null; secs?: number | null; cm?: number | null; metres?: number | null };
const has = (v: number | null | undefined): v is number => v !== null && v !== undefined;

/** Two boxes' worth of numbers, as the tracker keeps "last time" ("90 × 10"). Null = nothing worth showing. */
export function lastPair(m: Measure, s: SetNumbers): string | null {
  if (m === "tick") return null;
  if (m === "time") return has(s.secs) ? `${Number(s.secs)} × –` : null;
  if (m === "jump") return has(s.cm) ? `${Number(s.cm)} × –` : null;
  if (m === "carry") return has(s.metres) || has(s.weight_kg) ? `${s.weight_kg ?? "BW"} × ${has(s.metres) ? Number(s.metres) : "–"}` : null;
  return `${s.weight_kg ?? "BW"} × ${s.reps ?? "–"}`;
}
/** "1.92 s", "61 cm", "60 kg × 20 m", or "90 × 10" for a lift. */
export function lastWords(m: Measure, pair: string): string {
  const [a, b] = pair.split(" × ");
  if (m === "time") return `${a} s`;
  if (m === "jump") return `${a} cm`;
  if (m === "carry") return `${a === "BW" ? "No weight" : `${a} kg`}${b === "–" ? "" : ` × ${b} m`}`;
  return pair;
}

/** What to save for a set, from the two boxes. */
export function toNumbers(m: Measure, first: number | null, second: number | null): SetNumbers {
  const none = { weight_kg: null, reps: null };
  if (m === "tick") return none;
  if (m === "time") return first === null ? none : { ...none, secs: first };
  if (m === "jump") return first === null ? none : { ...none, cm: first };
  if (m === "carry") return { weight_kg: first, reps: null, ...(second === null ? {} : { metres: second }) };
  return { weight_kg: first, reps: second === null ? null : Math.round(second) };
}

/** Seconds, cm or metres, if that's what a logged set has. Null = show it as kg and reps. */
export function measured(s: SetNumbers): string | null {
  if (has(s.secs)) return `${Number(s.secs)} s`;
  if (has(s.cm)) return `${Number(s.cm)} cm`;
  if (has(s.metres)) return `${has(s.weight_kg) ? `${Number(s.weight_kg)} kg × ` : ""}${Number(s.metres)} m`;
  return null;
}
/** A finished set in a list: "90×10", "1.92 s", or "Done" for a set that was only ticked. */
export function setNumbers(s: SetNumbers): string {
  return measured(s) ?? (!has(s.weight_kg) && !has(s.reps) ? "Done" : `${has(s.weight_kg) ? Number(s.weight_kg) : "BW"}×${s.reps ?? "–"}`);
}

/** Times only compare like with like: a sled or a hill changes from week to week. */
export const keepsBest = (m: Measure, name: string) => (m === "time" ? !/sled|resisted|hill/i.test(name) : m === "jump");
export const better = (m: Measure, a: number, b: number) => (m === "time" ? a < b : a > b);

/** The templates' notes explain the kg and reps boxes. With the right boxes there's no need. */
export const tidyNote = (note: string | null) => note?.replace(/\s*(Leave the weight blank|Reps are metres)\./g, "").trim() || null;
