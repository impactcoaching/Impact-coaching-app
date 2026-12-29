import type { SupabaseClient } from "@supabase/supabase-js";

/** Set videos are cleared this long after the workout, unless Adam taps Keep. */
export const SET_VIDEO_DAYS = 56;

/**
 * Deletes set videos older than 8 weeks that Adam hasn't kept, a batch at a time.
 * Runs with Adam's own login when he opens his dashboard, so no extra keys or scheduled jobs are needed.
 * Does nothing (quietly) until 0035_set_video_cleanup.sql has been run.
 */
export async function clearOldSetVideos(supabase: SupabaseClient, batch = 50): Promise<number> {
  const cutoff = new Date(Date.now() - SET_VIDEO_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("set_logs")
    .select("id, video_path")
    .not("video_path", "is", null)
    .eq("video_keep", false)
    .lt("created_at", cutoff)
    .limit(batch);
  if (error || !data?.length) return 0;
  const paths = data.map((r) => r.video_path as string);
  const { error: rmErr } = await supabase.storage.from("set-videos").remove(paths);
  if (rmErr) return 0;
  await supabase.from("set_logs").update({ video_path: null }).in("id", data.map((r) => r.id));
  return data.length;
}

/** One set video, ready for the side-by-side compare screen. */
export type CompareClip = {
  path: string;
  url: string;
  kg: number | null;
  reps: number | null;
  set: number;
  /** "Tue 6 Oct", in the client's time zone. */
  date: string;
  kept: boolean;
  /** When the 8-week tidy-up will clear it, or null if Adam has kept it. */
  clears: string | null;
  /** Days until it clears (negative once due). */
  daysLeft: number | null;
};

type ClipRow = { video_path: string; exercise_name: string; set_number: number; weight_kg: number | null; reps: number | null; created_at: string; video_keep?: boolean };

/**
 * The clip at `path` and every earlier clip of the same exercise for the same client (newest first).
 * Works for the coach (any client) and a client (their own clips only, by RLS). No new tables or columns.
 */
export async function loadCompare(supabase: SupabaseClient, clientId: string, path: string, timeZone: string | null) {
  const cols = "video_path, exercise_name, set_number, weight_kg, reps, created_at";
  // video_keep comes with 0035_set_video_cleanup.sql; read without it if that hasn't been run.
  const one = async (withKeep: boolean) =>
    supabase.from("set_logs").select(withKeep ? `${cols}, video_keep` : cols).eq("client_id", clientId).eq("video_path", path).maybeSingle<ClipRow>();
  let canKeep = true;
  let res = await one(true);
  if (res.error) {
    canKeep = false;
    res = await one(false);
  }
  const now = res.data;
  if (!now) return null;
  const { data: earlier } = await supabase
    .from("set_logs")
    .select(canKeep ? `${cols}, video_keep` : cols)
    .eq("client_id", clientId)
    .eq("exercise_name", now.exercise_name)
    .not("video_path", "is", null)
    .neq("video_path", path)
    .lt("created_at", now.created_at)
    .order("created_at", { ascending: false })
    .limit(40)
    .returns<ClipRow[]>();
  const rows = [now, ...(earlier ?? [])];
  const { data: signed } = await supabase.storage.from("set-videos").createSignedUrls(rows.map((r) => r.video_path), 3600);
  const urls = new Map((signed ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl]));
  const tz = timeZone || "Europe/London";
  const fmt = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz });
  const clip = (r: ClipRow): CompareClip | null => {
    const url = urls.get(r.video_path);
    if (!url) return null;
    const at = new Date(r.created_at);
    const kept = !!r.video_keep;
    const clearAt = new Date(at.getTime() + SET_VIDEO_DAYS * 86_400_000);
    return {
      path: r.video_path,
      url,
      kg: r.weight_kg === null ? null : Number(r.weight_kg),
      reps: r.reps,
      set: r.set_number,
      date: fmt(at),
      kept,
      clears: kept ? null : fmt(clearAt),
      daysLeft: kept ? null : Math.ceil((clearAt.getTime() - Date.now()) / 86_400_000),
    };
  };
  const current = clip(now);
  if (!current) return null;
  return { exercise: now.exercise_name, now: current, earlier: (earlier ?? []).map(clip).filter((c): c is CompareClip => !!c), canKeep };
}

/** A form video the coach can draw on while replying to a check-in. */
export type FormClip = { path: string; title: string; date: string };

/**
 * The client's form videos that go with a check-in: everything sent after the check-in before it (4 weeks at most)
 * and, for an older check-in, up to the one that followed. Newest first.
 */
export async function clipsForCheckin(supabase: SupabaseClient, clientId: string, window: { checkinAt: string; after: string | null; before: string | null }, timeZone: string): Promise<FormClip[]> {
  const furthest = new Date(new Date(window.checkinAt).getTime() - 28 * 86_400_000).toISOString();
  const from = window.after && new Date(window.after) > new Date(furthest) ? window.after : furthest;
  let q = supabase
    .from("set_logs")
    .select("video_path, exercise_name, set_number, weight_kg, reps, created_at")
    .eq("client_id", clientId)
    .not("video_path", "is", null)
    .gt("created_at", from);
  if (window.before) q = q.lte("created_at", window.before);
  const { data } = await q.order("created_at", { ascending: false }).limit(30);
  return (data ?? []).map((r) => ({
    path: r.video_path as string,
    title: `${r.exercise_name}, ${r.weight_kg === null ? "bodyweight" : `${Number(r.weight_kg)} kg`}${r.reps ? ` × ${r.reps}` : ""}`,
    date: `${new Date(r.created_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone })} · set ${r.set_number}`,
  }));
}

/** Of these clips, which have an earlier clip of the same exercise (so a Compare button makes sense)? */
export async function clipsWithEarlier(supabase: SupabaseClient, clientId: string, paths: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!paths.length) return out;
  const { data } = await supabase
    .from("set_logs")
    .select("video_path, exercise_name, created_at")
    .eq("client_id", clientId)
    .not("video_path", "is", null)
    .order("created_at", { ascending: true })
    .limit(500);
  const first = new Map<string, string>();
  (data ?? []).forEach((r) => {
    if (!first.has(r.exercise_name)) first.set(r.exercise_name, r.created_at);
  });
  const want = new Set(paths);
  (data ?? []).forEach((r) => {
    if (want.has(r.video_path) && r.created_at > (first.get(r.exercise_name) ?? r.created_at)) out.add(r.video_path);
  });
  return out;
}
