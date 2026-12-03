import Link from "next/link";
import { VaultTabs } from "@/components/VaultTabs";
import { requireCoach } from "@/lib/auth";
import { shareShort, type VaultFolder } from "@/lib/vault";
import { createVaultFolder, moveVaultFolder } from "@/app/actions/vault";

const ERRORS: Record<string, string> = { title: "Give the folder a name.", save: "That didn't save. Please try again.", sql: "Run 0065_vault.sql in Supabase first." };

/** Adam's Vault: folders of guides, files and links he shares with clients. */
export default async function CoachVaultPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { supabase } = await requireCoach();
  const sp = await searchParams;
  const [f, items, shares] = await Promise.all([
    supabase.from("vault_folders").select("id, title, blurb, share, position, created_at").order("position").order("created_at"),
    supabase.from("vault_items").select("folder_id"),
    supabase.from("vault_folder_clients").select("folder_id"),
  ]);
  const folders = (f.data ?? []) as VaultFolder[];
  const count = (rows: { folder_id: string }[] | null, id: string) => (rows ?? []).filter((r) => r.folder_id === id).length;
  return (
    <>
      <span className="eyebrow">Vault</span>
      <h1>
        Vault<span>guides, files, links and recipes</span>
      </h1>
      <VaultTabs base="/coach/vault" on="folders" />
      {f.error ? <p className="alert small" style={{ margin: 0 }}>{ERRORS.sql}</p> : null}
      {sp.error ? <p className="alert error small" style={{ margin: 0 }}>{ERRORS[sp.error] ?? ERRORS.save}</p> : null}
      {sp.deleted ? <p className="alert ok small" style={{ margin: 0 }}>Folder deleted.</p> : null}
      <form action={createVaultFolder} className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
        <input name="title" maxLength={80} required placeholder="New folder, e.g. Nutrition guides" aria-label="New folder name" style={{ flex: 1, minWidth: 0 }} />
        <button className="btn primary">Add</button>
      </form>
      {folders.length ? (
        <div className="help-list">
          {folders.map((x, i) => (
            <div key={x.id} className="help-row">
              <Link href={`/coach/vault/${x.id}`} style={{ flex: 1 }}>
                <span>
                  {x.title}
                  <small>
                    {count(items.data, x.id)} item{count(items.data, x.id) === 1 ? "" : "s"}
                  </small>
                </span>
              </Link>
              <span className={`chip${x.share === "nobody" ? "" : " pink"}`}>{shareShort(x.share, count(shares.data, x.id))}</span>
              <form action={moveVaultFolder} className="row" style={{ gap: 2, flexWrap: "nowrap" }}>
                <input type="hidden" name="id" value={x.id} />
                <button className="link small" name="dir" value="up" disabled={i === 0} aria-label={`Move ${x.title} up`}>
                  ↑
                </button>
                <button className="link small" name="dir" value="down" disabled={i === folders.length - 1} aria-label={`Move ${x.title} down`}>
                  ↓
                </button>
              </form>
            </div>
          ))}
        </div>
      ) : !f.error ? (
        <p className="muted small" style={{ margin: 0 }}>No folders yet.</p>
      ) : null}
    </>
  );
}
