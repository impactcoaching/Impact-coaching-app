/** The Vault: Adam's folders of guides, files and links for clients (SQL 0065). */

export const VAULT_BUCKET = "vault";
export const VAULT_MAX_MB = 200;
/** What the upload box accepts. The bucket allows the same types. */
export const VAULT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/mp4,audio/x-m4a,.pdf,.heic,.mov,.m4a,.mp3";

export type VaultShare = "nobody" | "everyone" | "coached" | "chosen";
export const SHARES: { value: VaultShare; label: string; short: string }[] = [
  { value: "nobody", label: "Nobody yet", short: "Hidden" },
  { value: "everyone", label: "All clients", short: "All clients" },
  { value: "coached", label: "Coaching clients only", short: "Coaching clients" },
  { value: "chosen", label: "Chosen clients", short: "Chosen" },
];
export const shareShort = (s: string, n = 0) => (s === "chosen" ? `${n} client${n === 1 ? "" : "s"}` : SHARES.find((x) => x.value === s)?.short ?? s);

export type VaultFolder = { id: string; title: string; blurb: string | null; share: VaultShare; position: number; created_at: string };
export type VaultItem = {
  id: string;
  folder_id: string;
  kind: "file" | "link";
  title: string;
  note: string | null;
  url: string | null;
  file_path: string | null;
  file_type: string | null;
  file_size: number | null;
  position: number;
  created_at: string;
};

export type FileKind = "pdf" | "image" | "video" | "audio" | "file";
export function fileKind(type: string | null, path?: string | null): FileKind {
  const t = (type ?? "").toLowerCase();
  const ext = (path ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (t === "application/pdf" || ext === "pdf") return "pdf";
  if (t.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"].includes(ext)) return "image";
  if (t.startsWith("video/") || ["mp4", "mov", "webm"].includes(ext)) return "video";
  if (t.startsWith("audio/") || ["mp3", "m4a"].includes(ext)) return "audio";
  return "file";
}
export const KIND_LABEL: Record<FileKind | "link", string> = { pdf: "PDF", image: "Image", video: "Video", audio: "Audio", file: "File", link: "Link" };

/** Three or four letters for the little tile beside each item. */
export const KIND_TAG: Record<FileKind | "link", string> = { pdf: "PDF", image: "IMG", video: "VID", audio: "AUD", file: "FILE", link: "LINK" };

export function fileSize(bytes: number | null) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** "youtube.com" from a link, for the small grey line under it. */
export function linkHost(url: string | null) {
  try {
    return new URL(url ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** A file name without its extension, tidied, as a starting title. */
export function titleFromName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 120) || "Untitled";
}

/** Added in the last 7 days. */
export const isNew = (createdAt: string) => Date.now() - +new Date(createdAt) < 7 * 86_400_000;

/**
 * Does this client see the folder? Mirrors vault_can_see() in the database, so the coach's
 * "View as client" shows exactly the client's Vault (the coach can read every folder).
 */
export function sharedWith(f: Pick<VaultFolder, "id" | "share">, client: { id: string; status: string }, chosen: Set<string>) {
  if (client.status === "signing_up" || client.status === "ended") return false;
  if (f.share === "everyone") return true;
  if (f.share === "coached") return client.status === "active" || client.status === "paused";
  if (f.share === "chosen") return chosen.has(f.id);
  return false;
}
