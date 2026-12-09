// WorkoutX stock exercise demos (server only: the key must never reach the browser).
// Licence: we may play their clips but not copy or store them. We store exercise ids only,
// and ask for fresh signed links (they expire after about a day).
//
// One key serves every coach on the platform, so requests are shared and cached across all of
// them in Next's data cache (unstable_cache, which also works inside server actions, where a
// plain fetch is never cached): a clip's links for 12 hours, a name search for a week. Ten
// clients of five coaches watching the same squat clip today cost one request, not fifty.
// Errors are never cached.

import { unstable_cache } from "next/cache";

const BASE = "https://api.workoutxapp.com/v2";
const LINK_CACHE_SECONDS = 12 * 60 * 60;
const SEARCH_CACHE_SECONDS = 7 * 24 * 60 * 60;

/** WorkoutX ids we accept (stored in exercises.wx_female / wx_male). */
export const WX_ID = /^[A-Za-z0-9_-]{1,40}$/;

export type WxExercise = {
  id: string;
  name: string;
  model: "male" | "female" | null;
  counterpartId: string | null;
  equipment: string | null;
  target: string | null;
  poster: string | null;
};

export type WxMedia = { mp4: string; poster: string | null; watermarked: boolean };

export function workoutxReady() {
  return Boolean(process.env.WORKOUTX_API_KEY);
}

export class WorkoutXError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function wx(path: string): Promise<unknown> {
  const key = process.env.WORKOUTX_API_KEY;
  if (!key) throw new WorkoutXError("WorkoutX isn't set up yet.", 0);
  const res = await fetch(`${BASE}${path}`, {
    headers: { "X-WorkoutX-Key": key, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    const msg =
      res.status === 401
        ? "WorkoutX didn't accept the key. Check WORKOUTX_API_KEY in Vercel."
        : res.status === 403
          ? "WorkoutX says the plan doesn't include that."
          : res.status === 429
            ? "WorkoutX says we've hit this month's limit (or too many at once). Try again shortly."
            : "WorkoutX didn't answer properly. Try again in a minute.";
    throw new WorkoutXError(msg, res.status);
  }
  return res.json();
}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : null);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const first = (r: Raw | null, keys: string[]) => {
  for (const k of keys) {
    const v = r ? str(r[k]) : null;
    if (v) return v;
  }
  return null;
};

/** The list in a search answer, whatever WorkoutX calls it. */
function listOf(json: unknown): Raw[] {
  if (Array.isArray(json)) return json.filter((x): x is Raw => Boolean(obj(x)));
  const o = obj(json);
  for (const k of ["results", "data", "exercises", "items"]) if (o && Array.isArray(o[k])) return listOf(o[k]);
  return [];
}

function toExercise(r: Raw): WxExercise | null {
  const id = str(r.id);
  const name = str(r.name);
  if (!id || !name || !WX_ID.test(id)) return null;
  const media = obj(r.media);
  const m = str(r.model ?? r.gender ?? r.sex)?.toLowerCase();
  const model = m === "male" || m === "female" ? m : null;
  const counterpart = first(r, ["counterpartId", "counterpart_id"]);
  return {
    id,
    name,
    model,
    counterpartId: counterpart && WX_ID.test(counterpart) ? counterpart : null,
    equipment: str(r.equipment),
    target: str(r.target),
    poster: first(media, ["poster", "thumbnail"]) ?? first(r, ["poster", "thumbnail"]),
  };
}

const cachedSearch = unstable_cache(async (name: string, limit: number) => {
  const q = new URLSearchParams({ name, limit: String(limit) });
  return listOf(await wx(`/exercises?${q}`));
}, ["workoutx-search-v1"], { revalidate: SEARCH_CACHE_SECONDS });

/** Search WorkoutX by name. One request from the allowance, then cached for everyone for a week. */
export async function searchWorkoutX(name: string, limit = 10): Promise<WxExercise[]> {
  const raw = await cachedSearch(name.trim().toLowerCase(), limit);
  return raw.map(toExercise).filter((x): x is WxExercise => x !== null);
}

const cachedMedia = unstable_cache(async (id: string) => {
  const json = obj(await wx(`/exercises/${encodeURIComponent(id)}/media`));
  const media = obj(json?.media) ?? json;
  const mp4 = first(media, ["mp4", "video", "videoUrl", "url"]);
  if (!mp4 || !/^https:\/\//i.test(mp4)) return null;
  return { mp4, poster: first(media, ["poster", "thumbnail"]), watermarked: media?.watermarked === true } satisfies WxMedia;
}, ["workoutx-media-v1"], { revalidate: LINK_CACHE_SECONDS });

/** Playable links for one WorkoutX clip, shared by every coach and client for 12 hours. */
export async function workoutxMedia(id: string): Promise<WxMedia | null> {
  if (!WX_ID.test(id)) return null;
  return cachedMedia(id);
}

/** For the platform owner's test button: what WorkoutX sends back, with links shortened. No caching. */
export async function probeWorkoutX(): Promise<string> {
  const short = (v: unknown): unknown =>
    typeof v === "string" ? (v.length > 60 ? `${v.slice(0, 60)}…` : v) : Array.isArray(v) ? v.slice(0, 2).map(short) : obj(v) ? Object.fromEntries(Object.entries(v as Raw).map(([k, x]) => [k, short(x)])) : v;
  const out: string[] = [];
  try {
    const json = await wx(`/exercises?${new URLSearchParams({ name: "squat", limit: "2" })}`);
    out.push("Search for squat: OK", JSON.stringify(short(json), null, 1));
    const hit = listOf(json).map(toExercise).find(Boolean);
    if (!hit) out.push("Couldn't read an exercise from that answer.");
    else {
      const media = await wx(`/exercises/${encodeURIComponent(hit.id)}/media`);
      out.push(`Clip for ${hit.id}: OK`, JSON.stringify(short(media), null, 1));
    }
  } catch (e) {
    out.push(e instanceof WorkoutXError ? `Failed (${e.status}): ${e.message}` : "Failed: no answer from WorkoutX.");
  }
  return out.join("\n");
}

// Our names and WorkoutX's often differ in small ways. These turn ours into the more common wording.
const SYNONYMS: [RegExp, string][] = [
  [/\bsingle[- ]arm\b/gi, "one arm"],
  [/\bsingle[- ]leg\b/gi, "one leg"],
  [/\bez[- ]bar\b/gi, "ez barbell"],
  [/\bdb\b/gi, "dumbbell"],
  [/\bbb\b/gi, "barbell"],
  [/\brdl\b/gi, "romanian deadlift"],
  [/\bskull ?crushers?\b/gi, "lying triceps extension"],
  [/\bpushdown\b/gi, "triceps pushdown"],
  [/\bkickback\b/gi, "triceps kickback"],
  [/\bhip thrusts?\b/gi, "hip thrust"],
  [/\bpull[- ]?ups?\b/gi, "pull up"],
  [/\bchin[- ]?ups?\b/gi, "chin up"],
  [/\bpush[- ]?ups?\b/gi, "push up"],
  [/\bsit[- ]?ups?\b/gi, "sit up"],
  [/\bdips\b/gi, "dip"],
  [/\bflyes\b/gi, "fly"],
];
const KIT = /\b(machine|dumbbells?|barbell|cable|seated|standing|lying|smith|banded|band|kettlebell|weighted|bodyweight)\b/gi;

/** Words of a name, lower case, singular, for comparing ours with theirs. */
function words(name: string) {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/** Pick the best match for one of our exercise names, trying simpler names if the full one finds nothing. */
export async function bestWorkoutXMatch(name: string): Promise<{ female: string | null; male: string | null; name: string } | null> {
  const plain = name.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  let swapped = plain;
  for (const [re, to] of SYNONYMS) swapped = swapped.replace(re, to);
  const noKit = swapped.replace(KIT, "").replace(/\s+/g, " ").trim();
  const w = plain.split(/[\s-]+/).filter(Boolean);
  const tries = [plain, plain.replace(/-/g, " "), swapped, noKit];
  if (w.length > 2) tries.push(w.slice(-2).join(" "));

  const wanted = new Set([...words(plain), ...words(swapped)]);
  const core = words(plain).at(-1) ?? "";
  // Shared words count; a missing main word (squat, row, curl) or extra words count against.
  const score = (x: WxExercise) => {
    const theirs = words(x.name);
    const shared = theirs.filter((t) => wanted.has(t)).length;
    return shared + (theirs.includes(core) ? 1 : -2) - (theirs.length - shared) * 0.3;
  };
  const pick = (found: WxExercise[], min: number) => {
    const best = [...found].sort((a, b) => score(b) - score(a))[0];
    return best && score(best) >= min ? best : null;
  };

  let best: WxExercise | null = null;
  for (const t of [...new Set(tries.map((t) => t.toLowerCase()))].filter((t) => t.length >= 3)) {
    best = pick(await searchWorkoutX(t, 20), 1);
    if (best) break;
  }
  // Last go: everything with the main movement word, and only take a close one.
  if (!best && core.length >= 3) best = pick(await searchWorkoutX(core, 50), Math.min(3, wanted.size + 1));
  if (!best) return null;
  const female = best.model === "female" ? best.id : best.model === "male" ? best.counterpartId : null;
  const male = best.model === "male" ? best.id : best.model === "female" ? best.counterpartId : best.id;
  return { female, male, name: best.name };
}
