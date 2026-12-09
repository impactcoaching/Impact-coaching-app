import Link from "next/link";
import { VaultTabs } from "@/components/VaultTabs";
import { requireClientView } from "@/lib/auth";
import { loadClientVault } from "@/lib/vault-server";
import { isNew } from "@/lib/vault";
import { getBrand } from "@/lib/brand-server";

/** The client's Vault: the folders the coach has shared with them. */
export default async function VaultPage() {
  const { COACH_NAME } = await getBrand();
  const { supabase, profile } = await requireClientView();
  const { folders, items } = await loadClientVault(supabase, profile);
  return (
    <>
      <span className="eyebrow">Vault</span>
      <h1>
        Your Vault<span>guides, videos and recipes from {COACH_NAME}</span>
      </h1>
      <VaultTabs base="/app/vault" on="folders" />
      {folders.length ? (
        <div className="vault-folders">
          {folders.map((f) => {
            const mine = items.filter((i) => i.folder_id === f.id);
            const fresh = mine.filter((i) => isNew(i.created_at)).length;
            return (
              <Link key={f.id} href={`/app/vault/${f.id}`} className="card">
                <b>{f.title}</b>
                {f.blurb ? <span className="small muted">{f.blurb}</span> : null}
                <span className="small muted">
                  {mine.length} item{mine.length === 1 ? "" : "s"}
                  {fresh ? <span className="chip pink" style={{ marginLeft: 6 }}>{fresh} new</span> : null}
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Nothing here yet. When {COACH_NAME} shares guides, videos or useful links with you, they&apos;ll be here to come back to.
          </p>
        </div>
      )}
    </>
  );
}
