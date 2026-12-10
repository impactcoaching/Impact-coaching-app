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
  bodyPart: string | null;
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
    bodyPart: str(r.bodyPart),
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

const CATALOGUE_CACHE_SECONDS = 7 * 24 * 60 * 60;
const PAGE = 100; // the most WorkoutX gives per request on paid plans
const MAX_CATALOGUE_REQUESTS = 150;

/** Names of a filter list (/bodyParts, /equipment), whether WorkoutX sends strings or objects. */
async function filterValues(path: string): Promise<string[]> {
  const json = await wx(path);
  const o = obj(json);
  const list = Array.isArray(json) ? json : (["results", "data", "items", "bodyParts", "equipment"].map((k) => o?.[k]).find(Array.isArray) as unknown[] | undefined) ?? [];
  return list.map((x) => (typeof x === "string" ? x : first(obj(x), ["name", "id", "slug", "value"]))).filter((x): x is string => Boolean(x));
}

/**
 * Every WorkoutX exercise (names, models, kit; no links), fetched a page at a time by body part and
 * cached for everyone for a week. About 20 to 40 requests, instead of several per exercise when
 * matching name by name. If WorkoutX ignores offset, a full body part is split by equipment instead.
 */
const cachedCatalogue = unstable_cache(async () => {
  const seen = new Map<string, WxExercise>();
  let used = 0;
  const pages = async (params: Record<string, string>): Promise<boolean> => {
    // true when the whole list came back; false when it looks capped at one page.
    for (let offset = 0; used < MAX_CATALOGUE_REQUESTS; offset += PAGE) {
      used++;
      const rows = listOf(await wx(`/exercises?${new URLSearchParams({ ...params, limit: String(PAGE), offset: String(offset) })}`))
        .map(toExercise)
        .filter((x): x is WxExercise => x !== null);
      const fresh = rows.filter((r) => !seen.has(r.id));
      rows.forEach((r) => seen.set(r.id, { ...r, poster: null }));
      if (rows.length < PAGE) return true;
      if (offset > 0 && fresh.length === 0) return false; // offset ignored: same page again
    }
    return false;
  };
  const parts = await filterValues("/bodyParts").catch(() => [] as string[]);
  used++;
  if (!parts.length) await pages({});
  let kit: string[] | null = null;
  for (const part of parts) {
    if (await pages({ bodyPart: part })) continue;
    kit ??= await filterValues("/equipment").catch(() => []);
    for (const k of kit) await pages({ bodyPart: part, equipment: k });
  }
  return [...seen.values()];
}, ["workoutx-catalogue-v1"], { revalidate: CATALOGUE_CACHE_SECONDS });

export async function workoutxCatalogue(): Promise<WxExercise[]> {
  return cachedCatalogue();
}

/** For the platform owner's test button: what WorkoutX sends back, with links shortened. No caching. */
export async function probeWorkoutX(): Promise<string> {
  const short = (v: unknown): unknown =>
    typeof v === "string" ? (v.length > 60 ? `${v.slice(0, 60)}…` : v) : Array.isArray(v) ? v.slice(0, 2).map(short) : obj(v) ? Object.fromEntries(Object.entries(v as Raw).map(([k, x]) => [k, short(x)])) : v;
  const out: string[] = [];
  try {
    const res = await fetch(`${BASE}/exercises?${new URLSearchParams({ name: "squat", limit: "2" })}`, {
      headers: { "X-WorkoutX-Key": process.env.WORKOUTX_API_KEY ?? "", Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) throw new WorkoutXError(res.status === 401 ? "WorkoutX didn't accept the key." : `WorkoutX answered ${res.status}.`, res.status);
    const json = await res.json();
    const left = res.headers.get("X-Quota-Remaining");
    const limit = res.headers.get("X-Quota-Limit");
    if (left) out.push(`Requests left this month: ${left}${limit ? ` of ${limit}` : ""}`);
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
