"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { setStock, stockClip, stockOptions, type StockOption } from "@/app/actions/demos";

type Row = { id: string; name: string; muscle: string };

/** One exercise at a time: watch the matched clip, then keep it, swap to a close one, or clear it. */
export function ReviewMatches({ rows }: { rows: Row[] }) {
  const [i, setI] = useState(0);
  const [done, setDone] = useState(0);
  const [opts, setOpts] = useState<{ current: StockOption | null; others: StockOption[] } | null>(null);
  const [showing, setShowing] = useState<StockOption | null>(null);
  const [clip, setClip] = useState<{ src?: string; poster?: string | null; error?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const row = rows[i];

  useEffect(() => {
    if (!row) return;
    let live = true;
    setOpts(null);
    setShowing(null);
    setMsg(null);
    stockOptions(row.id).then((o) => {
      if (!live) return;
      if (o.error) setMsg(o.error);
      setOpts(o);
      setShowing(o.current ?? o.others[0] ?? null);
    });
    return () => {
      live = false;
    };
  }, [row]);

  useEffect(() => {
    setClip(null);
    const id = showing?.female ?? showing?.male;
    if (!id) return;
    let live = true;
    stockClip(id).then((c) => live && setClip(c));
    return () => {
      live = false;
    };
  }, [showing]);

  async function save(o: StockOption | null) {
    if (!row) return;
    setSaving(true);
    const r = await setStock(row.id, o?.female ?? null, o?.male ?? null);
    setSaving(false);
    if (r.error) return setMsg(r.error);
    setDone((d) => d + 1);
    setI((x) => x + 1);
  }

  if (!row) {
    return (
      <div className="card stack">
        <h2 style={{ margin: 0 }}>All checked</h2>
        <p className="small muted" style={{ margin: 0 }}>
          {done} done. Anything you cleared shows under No demo in the Library.
        </p>
        <Link className="btn primary" href="/coach/library">
          Back to Library
        </Link>
      </div>
    );
  }

  const options = opts ? [...(opts.current ? [opts.current] : []), ...opts.others] : [];
  const isCurrent = (o: StockOption | null) => Boolean(o && opts?.current && o.female === opts.current.female && o.male === opts.current.male);

  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <span className="eyebrow">{row.muscle}</span>
          <h2 style={{ margin: 0 }}>{row.name}</h2>
        </div>
        <span className="muted small">
          {i + 1} of {rows.length}
        </span>
      </div>

      <div style={{ aspectRatio: "1 / 1", maxHeight: 360, background: "rgba(255,255,255,0.04)", borderRadius: 12, overflow: "hidden", display: "grid", placeItems: "center" }}>
        {clip?.src ? (
          <video key={clip.src} src={clip.src} poster={clip.poster ?? undefined} autoPlay loop muted playsInline style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        ) : (
          <span className="muted small">{clip?.error ?? (opts && !options.length ? "No close clips found." : "Loading…")}</span>
        )}
      </div>
      {showing ? (
        <p className="small" style={{ margin: 0 }}>
          Showing: <b>{showing.name}</b>
          {isCurrent(showing) ? " (matched)" : ""}
        </p>
      ) : null}

      {options.length > 1 ? (
        <div className="row" style={{ gap: 6 }}>
          {options.map((o) => (
            <button key={`${o.female}-${o.male}`} className={`mini${showing === o ? " done" : ""}`} onClick={() => setShowing(o)}>
              {o.name}
            </button>
          ))}
        </div>
      ) : null}

      {msg ? (
        <p className="alert error" role="alert" style={{ margin: 0 }}>
          {msg}
        </p>
      ) : null}

      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={saving || !showing} onClick={() => save(showing)}>
          {isCurrent(showing) ? "Looks right" : "Use this one"}
        </button>
        <button className="btn danger" disabled={saving} onClick={() => save(null)}>
          None fit
        </button>
        <button className="link small" disabled={saving} onClick={() => setI((x) => x + 1)}>
          Skip
        </button>
      </div>
    </div>
  );
}
