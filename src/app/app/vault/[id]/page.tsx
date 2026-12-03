import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { loadClientVault, signVaultFiles } from "@/lib/vault-server";
import { KIND_LABEL, KIND_TAG, fileKind, fileSize, isNew, linkHost } from "@/lib/vault";

export default async function VaultFolderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireClientView();
  // Only folders shared with this client (the coach's "View as client" sees the same).
  const { folders, items: all } = await loadClientVault(supabase, profile);
  const folder = folders.find((f) => f.id === id);
  if (!folder) notFound();
  const items = all.filter((i) => i.folder_id === id);
  const urls = await signVaultFiles(supabase, items);
  return (
    <>
      <Link href="/app/vault" className="small">
        ← Vault
      </Link>
      <span className="eyebrow">Vault</span>
      <h1>{folder.title}</h1>
      {folder.blurb ? <p className="muted" style={{ marginTop: -6 }}>{folder.blurb}</p> : null}
      {items.length ? (
        <div className="stack" style={{ gap: 10 }}>
          {items.map((it) => {
            const kind = it.kind === "link" ? "link" : fileKind(it.file_type, it.file_path);
            const href = it.kind === "link" ? it.url : it.file_path ? urls[it.file_path] : null;
            const sub = [KIND_LABEL[kind], it.kind === "link" ? linkHost(it.url) : fileSize(it.file_size)].filter(Boolean).join(" · ");
            return (
              <div key={it.id} className="card vault-item">
                <div className="row" style={{ gap: 10, flexWrap: "nowrap", alignItems: "flex-start" }}>
                  <span className={`vault-ico k-${kind}`} aria-hidden>
                    {KIND_TAG[kind]}
                  </span>
                  <div className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <b>
                      {it.title}
                      {isNew(it.created_at) ? <span className="chip pink" style={{ marginLeft: 6 }}>New</span> : null}
                    </b>
                    <span className="small muted">{sub}</span>
                  </div>
                </div>
                {it.note ? <p className="small" style={{ margin: 0 }}>{it.note}</p> : null}
                {href && kind === "video" ? (
                  <video src={href} controls playsInline preload="metadata" className="vault-media" />
                ) : href && kind === "image" ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={href} alt={it.title} className="vault-media" loading="lazy" />
                  </a>
                ) : href && kind === "audio" ? (
                  <audio src={href} controls preload="metadata" style={{ width: "100%" }} />
                ) : null}
                {href && (kind === "pdf" || kind === "file" || kind === "link") ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="btn block">
                    {kind === "link" ? "Open link" : kind === "pdf" ? "Open PDF" : "Open file"}
                  </a>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="muted">Nothing in this folder yet.</p>
      )}
    </>
  );
}
