// Exercise demos: what the coach has set, and how the app shows it.

export type DemoFields = {
  demo_path: string | null;
  wx_female: string | null;
  wx_male: string | null;
  demo_url: string | null;
};

export type DemoSource = "own" | "stock" | "link" | "none";

/** Which demo a client sees. The coach's own video always wins over stock. Stock only counts while WorkoutX is switched on. */
export function demoSource(e: DemoFields, stockOn = true): DemoSource {
  if (e.demo_path) return "own";
  if (stockOn && (e.wx_female || e.wx_male)) return "stock";
  if (e.demo_url) return "link";
  return "none";
}

export const DEMO_LABEL: Record<DemoSource, string> = {
  own: "Your video",
  stock: "Stock demo",
  link: "Link",
  none: "No demo yet",
};

/** Seconds from a YouTube time value: "75", "75s", "1m15s" or "1:15". */
function ytSeconds(v: string | null): number | null {
  if (!v) return null;
  const t = v.trim();
  let n: number | null = null;
  if (/^\d+s?$/.test(t)) n = parseInt(t, 10);
  else if (/^(\d+h)?(\d+m)?(\d+s)?$/.test(t)) {
    const [, h, m, sec] = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/) ?? [];
    n = (Number(h) || 0) * 3600 + (Number(m) || 0) * 60 + (Number(sec) || 0);
  } else if (/^\d{1,2}:\d{2}$/.test(t)) {
    const [m, sec] = t.split(":").map(Number);
    n = m * 60 + sec;
  }
  return n != null && n > 0 && n < 6 * 3600 ? n : null;
}

/**
 * A YouTube link as a privacy-friendly embed, or null for anything else.
 * Keeps a start and end time from the link (?t=12, &start=12, &end=20) so only the movement plays.
 * rel=0 keeps suggestions to the same channel; the player loops the clip rather than showing them.
 */
export function youtubeEmbed(url: string | null): { src: string; start: number; end: number | null } | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
    }
    if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) return null;
    const start = ytSeconds(u.searchParams.get("start") ?? u.searchParams.get("t")) ?? 0;
    let end = ytSeconds(u.searchParams.get("end"));
    if (end != null && end <= start) end = null;
    const q = new URLSearchParams({ playsinline: "1", rel: "0", modestbranding: "1", iv_load_policy: "3", enablejsapi: "1" });
    if (start) q.set("start", String(start));
    if (end) q.set("end", String(end));
    return { src: `https://www.youtube-nocookie.com/embed/${id}?${q.toString()}`, start, end };
  } catch {
    return null;
  }
}

export type Demo =
  | { kind: "video"; src: string; poster: string | null; stock: boolean; watermarked: boolean }
  | { kind: "embed"; src: string; start: number }
  | { kind: "link"; href: string }
  | { kind: "none"; reason: string };
