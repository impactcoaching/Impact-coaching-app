// Scheduled messages, sequences and the check-in nudge (SQL 0087). Shared by server and browser.

export const FIRST_NAME = "{first name}";

export const STARTS_ON = [
  { value: "accept", label: "I accept a client", short: "When you accept a client" },
  { value: "signup", label: "They sign up", short: "When they sign up" },
  { value: "manual", label: "I add them by hand", short: "Added by hand" },
] as const;
export type StartsOn = (typeof STARTS_ON)[number]["value"];
export const startsOnShort = (v: string) => STARTS_ON.find((s) => s.value === v)?.short ?? "Added by hand";

/** A starter welcome sequence a coach can copy and make their own. No coach or business names in it. */
export const STARTER_SEQUENCE = {
  name: "New client welcome",
  steps: [
    { day_offset: 0, send_time: "08:00", body: `Welcome ${FIRST_NAME}! Have a look round the app when you get a minute. Your training is on Train and your food on Food.` },
    { day_offset: 3, send_time: "07:00", body: `How's it going so far, ${FIRST_NAME}? If anything's confusing, just ask. No question is daft.` },
    { day_offset: 7, send_time: "07:00", body: "One week in. Your first check-in is due: photos in good light, same spot each time." },
    { day_offset: 14, send_time: "07:00", body: "Two weeks done. Keep stacking the good days, it all adds up." },
  ],
};

export const DEFAULT_NUDGE = `Hey ${FIRST_NAME}, it's check-in day! It only takes a few minutes: weigh-in, photos and how the week went.`;

/** "07:00:00" or "07:00" -> "7:00 am". */
export function niceTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  const ap = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m || 0).padStart(2, "0")} ${ap}`;
}

/** "2026-12-15" -> "Tue 15 Dec". */
export function niceDate(d: string) {
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** Today's date and the time now ("YYYY-MM-DD", "HH:MM") in a time zone. */
export function nowIn(tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** The moment "date at time" happens in a time zone, as a Date. */
export function zonedMoment(date: string, time: string, tz: string) {
  const guess = new Date(`${date}T${time.slice(0, 5)}:00Z`);
  // How far the zone is from UTC at about that moment, then correct once more for clock changes.
  const offset = (d: Date) => {
    const p = nowInAt(d, tz);
    return Date.UTC(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10), +p.time.slice(0, 2), +p.time.slice(3, 5)) - d.getTime();
  };
  let t = guess.getTime() - offset(guess);
  t = guess.getTime() - offset(new Date(t));
  return new Date(t);
}

function nowInAt(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** A Date shown as "Tue 15 Dec, 8:00 pm" in a time zone. */
export function niceMoment(d: Date, tz: string) {
  const p = nowInAt(d, tz);
  return `${niceDate(p.date)}, ${niceTime(p.time)}`;
}

export function safeZone(tz: string | null | undefined) {
  if (!tz) return "Europe/London";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return "Europe/London";
  }
}

/** A friendly place name from a zone: "Europe/London" -> "London". */
export const zonePlace = (tz: string) => tz.split("/").pop()?.replace(/_/g, " ") ?? tz;

export const SCHEDULE_ERRORS: Record<string, string> = {
  to: "Pick at least one client.",
  group: "Pick a group.",
  body: "Write a message.",
  when: "Pick a date and time.",
  save: "That didn't save. If it keeps happening, run 0087_scheduled_messages.sql in Supabase.",
};

