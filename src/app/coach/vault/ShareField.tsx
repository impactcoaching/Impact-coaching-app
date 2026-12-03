"use client";

import { useState } from "react";
import { SHARES, type VaultShare } from "@/lib/vault";

type Client = { id: string; name: string; status: string };

/** Who sees the folder. The client list only shows for "Chosen clients". */
export function ShareField({ initial, clients, chosen }: { initial: VaultShare; clients: Client[]; chosen: string[] }) {
  const [share, setShare] = useState<VaultShare>(initial);
  const picked = new Set(chosen);
  return (
    <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>
        Who sees it
      </legend>
      <div className="choices tight">
        {SHARES.map((s) => (
          <label key={s.value} className="choice">
            <input type="radio" name="share" value={s.value} checked={share === s.value} onChange={() => setShare(s.value)} />
            {s.label}
          </label>
        ))}
      </div>
      {/* Kept in the form (just hidden) so ticks aren't lost when switching back and forth. */}
      <div className="vault-pick" hidden={share !== "chosen"}>
        {clients.length ? (
          clients.map((c) => (
            <label key={c.id} className="row" style={{ gap: 8 }}>
              <input type="checkbox" name="clients" value={c.id} defaultChecked={picked.has(c.id)} style={{ width: "auto" }} />
              <span>
                {c.name} <span className="muted small">{c.status}</span>
              </span>
            </label>
          ))
        ) : (
          <span className="muted small">No clients yet.</span>
        )}
      </div>
    </fieldset>
  );
}
