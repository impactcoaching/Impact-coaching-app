"use client";

import { useState } from "react";
import { HOW_OFTEN, MAX_SUPPLEMENTS, supplementDetail, type HowOften, type Supplement } from "@/lib/supplements";

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blank = { name: "", amount: "", often: "daily" as HowOften, timing: "", notes: "" };

/** Adam's supplement list for one client: name, amount, how often, and optional timing and notes. */
export function SupplementsEditor({ initial, first }: { initial: Supplement[]; first: string }) {
  const [list, setList] = useState<Supplement[]>(initial);
  const [f, setF] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const save = () => {
    const name = f.name.trim();
    if (!name) return setErr("Add the supplement's name first.");
    if (!editing && list.length >= MAX_SUPPLEMENTS) return setErr(`Up to ${MAX_SUPPLEMENTS} supplements.`);
    const item: Supplement = {
      id: editing ?? newId(),
      name: name.slice(0, 80),
      amount: f.amount.trim().slice(0, 60),
      often: f.often,
      ...(f.timing.trim() ? { timing: f.timing.trim().slice(0, 80) } : {}),
      ...(f.notes.trim() ? { notes: f.notes.trim().slice(0, 200) } : {}),
    };
    setList((l) => (editing ? l.map((s) => (s.id === editing ? item : s)) : [...l, item]));
    setF(blank);
    setEditing(null);
    setErr("");
  };
  const edit = (s: Supplement) => {
    setEditing(s.id);
    setF({ name: s.name, amount: s.amount, often: s.often, timing: s.timing ?? "", notes: s.notes ?? "" });
    setErr("");
  };
  const move = (i: number, d: number) =>
    setList((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="supplement_list" value={JSON.stringify(list)} />
      {list.length ? (
        <div>
          {list.map((s, i) => (
            <div key={s.id} className="habit-row">
              <div style={{ minWidth: 0 }}>
                <b>{s.name}</b>
                <span className="small muted" style={{ display: "block" }}>
                  {supplementDetail(s)}
                </span>
                {s.notes ? (
                  <span className="small muted" style={{ display: "block", fontStyle: "italic" }}>
                    {s.notes}
                  </span>
                ) : null}
              </div>
              <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                <button type="button" className={`mini${editing === s.id ? " pink" : ""}`} onClick={() => edit(s)}>
                  Edit
                </button>
                <button type="button" className="mini" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${s.name} up`}>
                  ↑
                </button>
                <button
                  type="button"
                  className="mini"
                  onClick={() => {
                    setList((l) => l.filter((x) => x.id !== s.id));
                    if (editing === s.id) {
                      setEditing(null);
                      setF(blank);
                    }
                  }}
                  aria-label={`Remove ${s.name}`}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          No supplements for {first}. That&apos;s fine, this is optional. Add one below if you want them to take any.
        </p>
      )}

      <div className="card" style={{ background: "rgba(0,0,0,0.25)", gap: 10 }}>
        <b className="small">{editing ? "Edit supplement" : "Add a supplement"}</b>
        <input className="ctl" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Creatine monohydrate" aria-label="Supplement" maxLength={80} />
        <div className="habit-kind">
          <input className="ctl" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="Amount, e.g. 5 g or 2 capsules" aria-label="Amount" maxLength={60} />
          <select className="ctl" value={f.often} onChange={(e) => setF({ ...f, often: e.target.value as HowOften })} aria-label="How often">
            {Object.entries(HOW_OFTEN).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <input className="ctl" value={f.timing} onChange={(e) => setF({ ...f, timing: e.target.value })} placeholder="When (optional), e.g. with breakfast" aria-label="When to take it" maxLength={80} />
        <input className="ctl" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Note (optional), e.g. take with food" aria-label="Note" maxLength={200} />
        {err ? (
          <p className="alert error small" role="alert" style={{ margin: 0 }}>
            {err}
          </p>
        ) : null}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn" onClick={save}>
            {editing ? "Update" : "Add supplement"}
          </button>
          {editing ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setEditing(null);
                setF(blank);
                setErr("");
              }}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
