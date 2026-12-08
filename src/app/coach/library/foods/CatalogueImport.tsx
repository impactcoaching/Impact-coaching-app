"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { importOffPage } from "@/app/actions/food-catalogue";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Loads a country's supermarket products page by page, at the pace Open Food Facts allows. */
export function CatalogueImport({ countries }: { countries: { code: string; label: string }[] }) {
  const router = useRouter();
  const [country, setCountry] = useState(countries[0]?.code ?? "NZ");
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    let page = 1;
    let pages = 1;
    let saved = 0;
    let busy = 0;
    while (page <= pages && !stop.current) {
      setStatus(pages > 1 ? `Page ${page} of ${pages} · ${saved} foods saved` : "Starting…");
      const r = await importOffPage(country, page);
      if (r.error === "busy" && busy < 5) {
        busy++;
        setStatus(`Open Food Facts is busy, trying again in ${busy * 20} seconds…`);
        await wait(busy * 20000);
        continue;
      }
      if (r.error) {
        setError(r.error);
        break;
      }
      busy = 0;
      pages = Math.max(r.pages, 1);
      saved += r.saved;
      page++;
      if (page <= pages) await wait(6500); // about 10 searches a minute
    }
    setRunning(false);
    setStatus(stop.current ? `Stopped · ${saved} foods saved` : `Done · ${saved} foods saved`);
    router.refresh();
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <select className="ctl" value={country} onChange={(e) => setCountry(e.target.value)} disabled={running} aria-label="Country" style={{ width: "auto" }}>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        {running ? (
          <button className="btn" onClick={() => (stop.current = true)}>
            Stop
          </button>
        ) : (
          <button className="btn primary" onClick={run}>
            Update supermarket foods
          </button>
        )}
      </div>
      {running ? <p className="muted small" style={{ margin: 0 }}>Takes about 10 minutes. Keep this page open.</p> : null}
      {status ? <p className="small" style={{ margin: 0 }}>{status}</p> : null}
      {error ? <p className="alert error small" style={{ margin: 0 }}>{error}</p> : null}
    </div>
  );
}
