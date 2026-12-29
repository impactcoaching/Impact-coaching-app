/** A form video the coach has drawn on, sent with a check-in reply (0097). */
export type ReplyClip = { path: string; title: string };

/** The drawn-on videos on a check-in row. Empty until 0097_drawn_videos.sql has been run. */
export function replyClipsOf(row: unknown): ReplyClip[] {
  const list = (row as { reply_clips?: unknown } | null | undefined)?.reply_clips;
  return Array.isArray(list) ? (list as ReplyClip[]).filter((c) => c && typeof c.path === "string") : [];
}

/** Drawn-on form videos in a check-in reply, for the client and the coach. */
export function ReplyClips({ clips, urls, preload = "metadata" }: { clips: ReplyClip[]; urls: Record<string, string>; preload?: "metadata" | "none" }) {
  const shown = clips.filter((c) => urls[c.path]);
  if (!shown.length) return null;
  return (
    <div className="stack" style={{ gap: 10 }}>
      {shown.map((c) => (
        <figure key={c.path} className="stack" style={{ gap: 4, margin: 0 }}>
          <figcaption className="small">
            <b>Your form:</b> {c.title}
          </figcaption>
          <video className="replyvid" src={urls[c.path]} controls playsInline preload={preload} />
        </figure>
      ))}
    </div>
  );
}
