"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { uploadFile } from "@/lib/upload";
import { VAULT_ACCEPT, VAULT_BUCKET, VAULT_MAX_MB, titleFromName } from "@/lib/vault";
import { addVaultFile } from "@/app/actions/vault";

/** Pick one or more files; each goes up to storage, then into the folder, titled from its file name. */
export function VaultUpload({ folderId }: { folderId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState(0);

  async function go(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    const errs: string[] = [];
    let ok = 0;
    for (const [n, file] of list.entries()) {
      setBusy(list.length > 1 ? `Uploading ${n + 1} of ${list.length}…` : "Uploading…");
      const up = await uploadFile(VAULT_BUCKET, folderId, file, VAULT_MAX_MB);
      if (!up.path) {
        errs.push(`${file.name}: ${up.error}`);
        continue;
      }
      const res = await addVaultFile({ folderId, path: up.path, title: titleFromName(file.name), type: file.type, size: file.size });
      if (res.error) errs.push(`${file.name}: ${res.error}`);
      else ok++;
    }
    setBusy(null);
    setErrors(errs);
    setDone(ok);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <label className={`btn primary${busy ? " disabled" : ""}`} style={{ alignSelf: "flex-start", cursor: busy ? "progress" : "pointer" }}>
        {busy ?? "Upload files"}
        <input ref={input} type="file" multiple accept={VAULT_ACCEPT} disabled={!!busy} onChange={(e) => go(e.target.files)} style={{ display: "none" }} />
      </label>
      <span className="muted small">PDFs, photos, videos or audio. Up to {VAULT_MAX_MB} MB each.</span>
      {done ? <p className="alert ok small" style={{ margin: 0 }}>{done === 1 ? "File added." : `${done} files added.`} Tap Edit to rename.</p> : null}
      {errors.map((e) => (
        <p key={e} className="alert error small" style={{ margin: 0 }}>
          {e}
        </p>
      ))}
    </div>
  );
}
