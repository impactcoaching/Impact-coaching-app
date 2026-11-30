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
