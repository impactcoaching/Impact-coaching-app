"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { VAULT_BUCKET, VAULT_MAX_MB } from "@/lib/vault";
import { vaultNeedsSql } from "@/lib/vault-server";

const uuid = z.string().uuid();
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null);
const share = z.enum(["nobody", "everyone", "coached", "chosen"]);

function refresh(folderId?: string) {
  revalidatePath("/coach/vault");
  if (folderId) revalidatePath(`/coach/vault/${folderId}`);
  revalidatePath("/app/vault", "layout");
  revalidatePath("/app");
}

/** Make a new folder (hidden until Adam picks who sees it). */
export async function createVaultFolder(form: FormData) {
  const { supabase } = await requireCoach();
  const title = z.string().trim().min(1).max(80).safeParse(form.get("title"));
  if (!title.success) redirect("/coach/vault?error=title");
  const { data: last } = await supabase.from("vault_folders").select("position").order("position", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase
    .from("vault_folders")
    .insert({ title: title.data, position: (last?.position ?? -1) + 1 })
    .select("id")
    .single();
  if (error || !data) redirect(`/coach/vault?error=${vaultNeedsSql(error) ? "sql" : "save"}`);
  refresh();
  redirect(`/coach/vault/${data.id}?new=1`);
}

/** Folder name, line underneath, and who sees it. */
export async function saveVaultFolder(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/vault");
  const back = `/coach/vault/${id.data}`;
  const parsed = z
    .object({ title: z.string().trim().min(1).max(80), blurb: opt(300), share })
    .safeParse({ title: form.get("title"), blurb: form.get("blurb") ?? "", share: form.get("share") });
  if (!parsed.success) redirect(`${back}?error=fields`);
  const clients = form
    .getAll("clients")
    .map((v) => String(v))
    .filter((v) => uuid.safeParse(v).success);
  if (parsed.data.share === "chosen" && !clients.length) redirect(`${back}?error=clients`);
  const { error } = await supabase.from("vault_folders").update(parsed.data).eq("id", id.data);
  if (error) redirect(`${back}?error=save`);
  // Ticked clients are kept even when the folder goes to everyone, so switching back remembers them.
  if (parsed.data.share === "chosen") {
    await supabase.from("vault_folder_clients").delete().eq("folder_id", id.data).not("client_id", "in", `(${clients.join(",")})`);
    await supabase.from("vault_folder_clients").upsert(
      clients.map((c) => ({ folder_id: id.data, client_id: c })),
      { onConflict: "folder_id,client_id", ignoreDuplicates: true },
    );
  }
  refresh(id.data);
  redirect(`${back}?saved=1`);
}

/** Delete a folder, its items and its files. */
export async function deleteVaultFolder(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) redirect("/coach/vault");
  const { data: files } = await supabase.from("vault_items").select("file_path").eq("folder_id", id.data).not("file_path", "is", null);
  const paths = (files ?? []).map((f) => f.file_path as string);
  if (paths.length) await supabase.storage.from(VAULT_BUCKET).remove(paths);
  await supabase.from("vault_folders").delete().eq("id", id.data);
  refresh();
  redirect("/coach/vault?deleted=1");
}

/** Move a folder up or down the list. */
export async function moveVaultFolder(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const dir = form.get("dir") === "up" ? -1 : 1;
  if (!id.success) redirect("/coach/vault");
  const { data } = await supabase.from("vault_folders").select("id, position").order("position").order("created_at");
  await swap(supabase, "vault_folders", data ?? [], id.data, dir);
  refresh();
  redirect("/coach/vault");
}

// ---------- Items ----------

async function nextItemPosition(supabase: Awaited<ReturnType<typeof requireCoach>>["supabase"], folderId: string) {
  const { data } = await supabase.from("vault_items").select("position").eq("folder_id", folderId).order("position", { ascending: false }).limit(1).maybeSingle();
  return (data?.position ?? -1) + 1;
}

/** A link: a YouTube video, an article, a shop page. */
export async function addVaultLink(form: FormData) {
  const { supabase } = await requireCoach();
  const folder = uuid.safeParse(form.get("folder_id"));
  if (!folder.success) redirect("/coach/vault");
  const back = `/coach/vault/${folder.data}`;
  let raw = String(form.get("url") ?? "").trim();
  if (raw && !/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  const parsed = z
    .object({ url: z.string().url().max(2000).regex(/^https?:\/\//i), title: z.string().trim().min(1).max(120), note: opt(500) })
    .safeParse({ url: raw, title: form.get("title"), note: form.get("note") ?? "" });
  if (!parsed.success) redirect(`${back}?error=link`);
  const { error } = await supabase
    .from("vault_items")
    .insert({ folder_id: folder.data, kind: "link", ...parsed.data, position: await nextItemPosition(supabase, folder.data) });
  if (error) redirect(`${back}?error=save`);
  refresh(folder.data);
  redirect(`${back}?added=1`);
}

/** Called by the upload box once a file is in storage. Returns an error message, or nothing. */
export async function addVaultFile(input: { folderId: string; path: string; title: string; type: string; size: number }) {
  const { supabase } = await requireCoach();
  const parsed = z
    .object({
      folderId: uuid,
      path: z.string().max(300),
      title: z.string().trim().min(1).max(120),
      type: z.string().max(100),
      size: z.number().int().min(0).max(VAULT_MAX_MB * 1024 * 1024),
    })
    .safeParse(input);
  if (!parsed.success || !parsed.data.path.startsWith(`${parsed.data.folderId}/`)) return { error: "That file couldn't be added." };
  const { folderId, path, title, type, size } = parsed.data;
  const { error } = await supabase
    .from("vault_items")
    .insert({ folder_id: folderId, kind: "file", title, file_path: path, file_type: type || null, file_size: size, position: await nextItemPosition(supabase, folderId) });
  if (error) {
    await supabase.storage.from(VAULT_BUCKET).remove([path]);
    return { error: vaultNeedsSql(error) ? "Run 0065_vault.sql in Supabase first." : "That file couldn't be added. Please try again." };
  }
  refresh(folderId);
  return {};
}

/** Rename an item or change its note (and a link's address). */
export async function saveVaultItem(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const folder = uuid.safeParse(form.get("folder_id"));
  if (!id.success || !folder.success) redirect("/coach/vault");
  const back = `/coach/vault/${folder.data}`;
  const parsed = z.object({ title: z.string().trim().min(1).max(120), note: opt(500) }).safeParse({ title: form.get("title"), note: form.get("note") ?? "" });
  if (!parsed.success) redirect(`${back}?error=fields`);
  const patch: Record<string, string | null> = { ...parsed.data };
  if (form.has("url")) {
    let raw = String(form.get("url") ?? "").trim();
    if (raw && !/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
    const url = z.string().url().max(2000).regex(/^https?:\/\//i).safeParse(raw);
    if (!url.success) redirect(`${back}?error=link`);
    patch.url = url.data;
  }
  const { error } = await supabase.from("vault_items").update(patch).eq("id", id.data);
  if (error) redirect(`${back}?error=save`);
  refresh(folder.data);
  redirect(`${back}?saved=1`);
}

export async function deleteVaultItem(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const folder = uuid.safeParse(form.get("folder_id"));
  if (!id.success || !folder.success) redirect("/coach/vault");
  const { data } = await supabase.from("vault_items").select("file_path").eq("id", id.data).maybeSingle();
  if (data?.file_path) await supabase.storage.from(VAULT_BUCKET).remove([data.file_path]);
  await supabase.from("vault_items").delete().eq("id", id.data);
  refresh(folder.data);
  redirect(`/coach/vault/${folder.data}?removed=1`);
}

export async function moveVaultItem(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  const folder = uuid.safeParse(form.get("folder_id"));
  const dir = form.get("dir") === "up" ? -1 : 1;
  if (!id.success || !folder.success) redirect("/coach/vault");
  const { data } = await supabase.from("vault_items").select("id, position").eq("folder_id", folder.data).order("position").order("created_at");
  await swap(supabase, "vault_items", data ?? [], id.data, dir);
  refresh(folder.data);
  redirect(`/coach/vault/${folder.data}`);
}

/** Swap a row with its neighbour, renumbering the list 0, 1, 2... so ties can't stick. */
async function swap(
  supabase: Awaited<ReturnType<typeof requireCoach>>["supabase"],
  table: "vault_folders" | "vault_items",
  rows: { id: string; position: number }[],
  id: string,
  dir: number,
) {
  const order = rows.map((r) => r.id);
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  const changed = order.map((rid, n) => ({ rid, n })).filter(({ rid, n }) => rows.find((r) => r.id === rid)?.position !== n);
  await Promise.all(changed.map(({ rid, n }) => supabase.from(table).update({ position: n }).eq("id", rid)));
}
