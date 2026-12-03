import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { SaveButton } from "@/components/SaveButton";
import { KIND_LABEL, KIND_TAG, fileKind, fileSize, linkHost, type VaultFolder, type VaultItem } from "@/lib/vault";
import { signVaultFiles } from "@/lib/vault-server";
import { addVaultLink, deleteVaultFolder, deleteVaultItem, moveVaultItem, saveVaultFolder, saveVaultItem } from "@/app/actions/vault";
import { ShareField } from "../ShareField";
import { VaultUpload } from "../VaultUpload";

const STATUS: Record<string, string> = { pending: "to review", trial: "trial", self_guided: "self-guided", active: "", paused: "paused" };
const ERRORS: Record<string, string> = {
  fields: "Please fill in the name.",
  clients: "Tick at least one client, or pick another option.",
  link: "That link doesn't look right. Paste the full web address.",
  save: "That didn't save. Please try again.",
};

export default async function VaultFolderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; added?: string; removed?: string; error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireCoach();
  const [{ data: folder }, { data: rows }, { data: shares }, { data: people }] = await Promise.all([
    supabase.from("vault_folders").select("id, title, blurb, share, position, created_at").eq("id", id).maybeSingle<VaultFolder>(),
    supabase.from("vault_items").select("id, folder_id, kind, title, note, url, file_path, file_type, file_size, position, created_at").eq("folder_id", id).order("position").order("created_at"),
    supabase.from("vault_folder_clients").select("client_id").eq("folder_id", id),
    supabase.from("profiles").select("id, full_name, status").eq("role", "client").not("status", "in", "(signing_up,ended)").order("full_name"),
  ]);
  if (!folder) notFound();
  const items = (rows ?? []) as VaultItem[];
  const urls = await signVaultFiles(supabase, items);
  const clients = (people ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string) || "No name yet", status: STATUS[p.status as string] ?? "" }));

  return (
    <>
      <Link href="/coach/vault" className="small">
        ← Vault
      </Link>
      <span className="eyebrow">Vault folder</span>
      <h1>
        {folder.title}
        <span>
          {items.length} item{items.length === 1 ? "" : "s"}
        </span>
      </h1>
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.error] ?? ERRORS.save}</p> : null}
      {sp.saved ? <p className="alert ok small" style={{ margin: 0 }}>Saved.</p> : null}
      {sp.added ? <p className="alert ok small" style={{ margin: 0 }}>Link added.</p> : null}
      {sp.removed ? <p className="alert ok small" style={{ margin: 0 }}>Removed.</p> : null}

      <form action={saveVaultFolder} className="card stack" style={{ gap: 10 }}>
        <input type="hidden" name="id" value={folder.id} />
        <label className="stack" style={{ gap: 4 }}>
          <b className="small">Name</b>
          <input name="title" defaultValue={folder.title} maxLength={80} required />
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <b className="small">Line underneath (optional)</b>
          <input name="blurb" defaultValue={folder.blurb ?? ""} maxLength={300} placeholder="e.g. Start here in your first week" />
        </label>
        <ShareField initial={folder.share} clients={clients} chosen={(shares ?? []).map((s) => s.client_id as string)} />
        <SaveButton label="Save folder" />
      </form>

      <span className="eyebrow">In this folder</span>
      {items.length ? (
        <div className="help-list">
          {items.map((it, i) => {
            const kind = it.kind === "link" ? "link" : fileKind(it.file_type, it.file_path);
            const href = it.kind === "link" ? it.url : it.file_path ? urls[it.file_path] : null;
            const sub = [KIND_LABEL[kind], it.kind === "link" ? linkHost(it.url) : fileSize(it.file_size)].filter(Boolean).join(" · ");
            return (
              <div key={it.id} className="help-row" style={{ flexWrap: "wrap" }}>
                <span className={`vault-ico k-${kind}`} aria-hidden>
                  {KIND_TAG[kind]}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {it.title}
                    </a>
                  ) : (
                    it.title
                  )}
                  <small>{it.note ? `${sub} · ${it.note}` : sub}</small>
                </span>
                <form action={moveVaultItem} className="row" style={{ gap: 2, flexWrap: "nowrap" }}>
                  <input type="hidden" name="id" value={it.id} />
                  <input type="hidden" name="folder_id" value={folder.id} />
                  <button className="link small" name="dir" value="up" disabled={i === 0} aria-label={`Move ${it.title} up`}>
                    ↑
                  </button>
                  <button className="link small" name="dir" value="down" disabled={i === items.length - 1} aria-label={`Move ${it.title} down`}>
                    ↓
                  </button>
                </form>
                <details className="vault-edit">
                  <summary className="link small">Edit</summary>
                  <form action={saveVaultItem} className="stack" style={{ gap: 8, paddingTop: 8 }}>
                    <input type="hidden" name="id" value={it.id} />
                    <input type="hidden" name="folder_id" value={folder.id} />
                    <input name="title" defaultValue={it.title} maxLength={120} required aria-label="Title" />
                    {it.kind === "link" ? <input name="url" defaultValue={it.url ?? ""} maxLength={2000} required aria-label="Web address" inputMode="url" /> : null}
                    <textarea name="note" defaultValue={it.note ?? ""} maxLength={500} rows={2} placeholder="Short note (optional)" aria-label="Note" />
                    <SaveButton label="Save" />
                  </form>
                  <form action={deleteVaultItem} style={{ paddingTop: 6 }}>
                    <input type="hidden" name="id" value={it.id} />
                    <input type="hidden" name="folder_id" value={folder.id} />
                    <button className="link small danger">Remove from the Vault</button>
                  </form>
                </details>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>Nothing in here yet.</p>
      )}

      <div className="card stack" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Add files</h2>
        <VaultUpload folderId={folder.id} />
      </div>

      <form action={addVaultLink} className="card stack" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Add a link</h2>
        <input type="hidden" name="folder_id" value={folder.id} />
        <input name="url" required maxLength={2000} inputMode="url" placeholder="https://" aria-label="Web address" />
        <input name="title" required maxLength={120} placeholder="Title, e.g. How to read a food label" aria-label="Title" />
        <input name="note" maxLength={500} placeholder="Short note (optional)" aria-label="Note" />
        <button className="btn" style={{ alignSelf: "flex-start" }}>
          Add link
        </button>
      </form>

      <details className="card">
        <summary className="small" style={{ cursor: "pointer", fontWeight: 700 }}>
          Delete this folder
        </summary>
        <form action={deleteVaultFolder} className="stack" style={{ gap: 8, paddingTop: 8 }}>
          <input type="hidden" name="id" value={folder.id} />
          <span className="small muted">Removes the folder and everything in it, files included.</span>
          <button className="btn danger" style={{ alignSelf: "flex-start" }}>
            Delete folder
          </button>
        </form>
      </details>
    </>
  );
}
