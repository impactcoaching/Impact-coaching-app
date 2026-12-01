// Training days (0056_training_days.sql): the weekdays a client usually trains, and how their sessions sit on them.
// arrangeWeek() mirrors the database's arrange_week() so the app can show "How your week will look" before saving.
import { WEEKDAYS } from "@/lib/cardio";

/** Working sets per muscle in one session. Abs, cardio and mobility are left out: they don't count as a clash. */
export type Muscles = Record<string, number>;
export type DaySession = { id: string; name: string; weekdays: number[]; muscles: Muscles };
export type WeekRow = { day: number; id: string; name: string; muscles: Muscles };
export type Clash = { from: number; to: number; shared: string[] };

const LEGS = ["Quads", "Hamstrings", "Glutes", "Calves"];
const SKIP = ["Core", "Cardio", "Mobility", "Full body", ""];

/** Muscle totals from a workout's exercises ({ work_sets, exercises: { muscle } }). */
export function musclesOf(rows: { work_sets: number | null; exercises: { muscle: string | null } | { muscle: string | null }[] | null }[]): Muscles {
  const out: Muscles = {};
  for (const r of rows) {
    const ex = Array.isArray(r.exercises) ? r.exercises[0] : r.exercises;
    const m = ex?.muscle ?? "";
    if (SKIP.includes(m)) continue;
    out[m] = (out[m] ?? 0) + (r.work_sets ?? 0);
  }
  return out;
}

const legSets = (m: Muscles) => LEGS.reduce((s, k) => s + (m[k] ?? 0), 0);

/** How much two sessions train the same muscles (same sum as session_overlap() in the database). */
export function overlap(a: Muscles, b: Muscles) {
  let s = 0;
  for (const k of Object.keys(a)) if (b[k]) s += Math.min(a[k], b[k]);
  return s + 0.5 * Math.min(legSets(a), legSets(b));
}

/** Main muscles in a session, biggest first, e.g. "Quads, glutes, hamstrings". */
export function muscleLine(m: Muscles, n = 3) {
  const top = Object.entries(m)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => k.toLowerCase());
  if (!top.length) return "";
  return top[0][0].toUpperCase() + top[0].slice(1) + (top.length > 1 ? ", " + top.slice(1).join(", ") : "");
}

export const nextDay = (d: number) => (d % 7) + 1;
export const cleanDays = (days: number[]) => [...new Set(days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b);

/** Days in the list that sit next to each other, e.g. [[3, 4]] for Mon, Wed, Thu. Sunday to Monday counts. */
export function backToBack(days: number[]) {
  const set = new Set(days);
  return cleanDays(days)
    .filter((d) => set.has(nextDay(d)))
    .map((d) => [d, nextDay(d)] as [number, number]);
}

/** Which sessions get arranged: those with days set (twice if on two days); if none have days, all of them. */
function sessionsOf(list: DaySession[]) {
  const anyDays = list.some((w) => w.weekdays.length);
  return list.filter((w) => !anyDays || w.weekdays.length).flatMap((w) => Array.from({ length: Math.max(1, w.weekdays.length) }, () => w));
}

/** Puts sessions on the days with the least overlap on back-to-back days; ties keep the programme's order. */
export function arrangeWeek(list: DaySession[], picked: number[]) {
  const days = cleanDays(picked);
  const ses = sessionsOf(list);
  const n = ses.length;
  const k = days.length;
  if (!n || !k || n > 7) return { week: [] as WeekRow[], spare: [] as string[], clash: 0 };
  const ov = ses.map((a) => ses.map((b) => overlap(a.muscles, b.muscles)));
  let best: number[] | null = null;
  let bestScore = Infinity;
  let bestKey = "";
  const zeros = Math.max(0, n - k);
  const a: number[] = [];
  const score = (x: number[]) => {
    let s = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (x[i] && x[j] === nextDay(x[i])) s += ov[i][j];
    return s;
  };
  const walk = (z: number) => {
    if (a.length === n) {
      const s = score(a);
      const key = a.map((d) => String(d || 8)).join("");
      if (s < bestScore - 1e-9 || (Math.abs(s - bestScore) < 1e-9 && key < bestKey)) {
        best = [...a];
        bestScore = s;
        bestKey = key;
      }
      return;
    }
    for (const d of [...days, 0]) {
      if (d === 0 ? z >= zeros : a.includes(d)) continue;
      a.push(d);
      walk(z + (d === 0 ? 1 : 0));
      a.pop();
    }
  };
  walk(0);
  const pick = best as number[] | null;
  if (!pick) return { week: [], spare: [], clash: 0 };
  const week = ses
    .map((s, i) => ({ day: pick[i], id: s.id, name: s.name, muscles: s.muscles }))
    .filter((r) => r.day)
    .sort((x, y) => x.day - y.day);
  const spare = [...new Set(ses.filter((_, i) => !pick[i]).map((s) => s.name))];
  return { week, spare, clash: bestScore };
}

/** The back-to-back days in a week that share muscles, with what they share. */
export function clashes(week: WeekRow[]): Clash[] {
  const out: Clash[] = [];
  for (const r of week) {
    const next = week.find((w) => w.day === nextDay(r.day));
    if (!next) continue;
    const shared = Object.keys(r.muscles).filter((m) => next.muscles[m]);
    const legs = legSets(r.muscles) && legSets(next.muscles) && !shared.some((m) => LEGS.includes(m));
    if (shared.length || legs) out.push({ from: r.day, to: next.day, shared: legs ? [...shared, "Legs"] : shared });
  }
  return out;
}

/** The week as it is now (from each session's own days). */
export function currentWeek(list: DaySession[]): WeekRow[] {
  return list.flatMap((w) => w.weekdays.map((d) => ({ day: d, id: w.id, name: w.name, muscles: w.muscles }))).sort((a, b) => a.day - b.day);
}

/** An auto-given 3-day non-competitor plan of full body sessions can swap to Full body, Upper, Lower (swap_full_upper_lower). */
export function canSwapUpperLower(templateName: string | null | undefined, list: { name: string }[]) {
  return !!templateName && /^(Women|Men): (Fat loss|Build muscle|Strength and fitness), 3 days(, home)?$/.test(templateName) && list.filter((w) => /full body/i.test(w.name)).length >= 3;
}

export const dayList = (days: number[]) => cleanDays(days).map((d) => WEEKDAYS[d - 1]).join(", ");
const FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const fullDay = (d: number) => FULL[d - 1];
/** "Wednesday and Thursday" */
export const pairText = (a: number, b: number) => `${fullDay(a)} and ${fullDay(b)}`;
/** Without "Day 2: " and the part after a second colon, e.g. "Upper A". */
export const shortName = (name: string) => name.replace(/^Day \d+: /, "").replace(/:.*$/, "");

/** Their usual days from the last four weeks of finished workouts: any weekday trained twice or more. */
export function daysFromLogs(dates: string[]) {
  const count = new Map<number, number>();
  for (const iso of dates) {
    const d = new Date(iso + "T12:00:00Z").getUTCDay();
    const wd = d === 0 ? 7 : d;
    count.set(wd, (count.get(wd) ?? 0) + 1);
  }
  return cleanDays([...count.entries()].filter(([, c]) => c >= 2).map(([d]) => d));
}

/** Total overlap on back-to-back days in a week (0 = none), to compare with what arrangeWeek() could do. */
export function weekScore(week: WeekRow[]) {
  let s = 0;
  for (const r of week) for (const n of week) if (n.day === nextDay(r.day)) s += overlap(r.muscles, n.muscles);
  return s;
}
