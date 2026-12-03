import type { SupabaseClient } from "@supabase/supabase-js";
import { VAULT_BUCKET, sharedWith, type VaultFolder, type VaultItem } from "@/lib/vault";

type Supa = SupabaseClient;

/** A missing table means SQL 0065 hasn't been run yet. */
export const vaultNeedsSql = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || /relation .* does not exist|schema cache/i.test(e.message ?? ""));

/** The folders this client sees, in Adam's order, with their items. Empty (not an error) before SQL 0065. */
export async function loadClientVault(supabase: Supa, client: { id: string; status: string }) {
  const [f, c] = await Promise.all([
    supabase.from("vault_folders").select("id, title, blurb, share, position, created_at").neq("share", "nobody").order("position").order("created_at"),
    supabase.from("vault_folder_clients").select("folder_id").eq("client_id", client.id),
  ]);
  if (f.error) return { folders: [] as VaultFolder[], items: [] as VaultItem[] };
  const chosen = new Set((c.data ?? []).map((r) => r.folder_id as string));
  const folders = ((f.data ?? []) as VaultFolder[]).filter((x) => sharedWith(x, client, chosen));
  if (!folders.length) return { folders, items: [] as VaultItem[] };
  const { data: items } = await supabase
    .from("vault_items")
    .select("id, folder_id, kind, title, note, url, file_path, file_type, file_size, position, created_at")
    .in("folder_id", folders.map((x) => x.id))
    .order("position")
    .order("created_at");
  return { folders, items: (items ?? []) as VaultItem[] };
}

/** Signed links (6 hours) for the files in a list of items, by path. */
export async function signVaultFiles(supabase: Supa, items: VaultItem[]) {
  const paths = items.map((i) => i.file_path).filter((p): p is string => !!p);
  const out: Record<string, string> = {};
  if (!paths.length) return out;
  const { data } = await supabase.storage.from(VAULT_BUCKET).createSignedUrls(paths, 6 * 3600);
  (data ?? []).forEach((d) => {
    if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  });
  return out;
}
