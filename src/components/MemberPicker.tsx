"use client";

import { useState } from "react";

export type PickClient = { id: string; name: string; tag: "prep" | "offseason" | null };

/** Tick boxes for choosing group members, with quick picks. Sends each ticked id as "member". */
export function MemberPicker({ clients, initial = [] }: { clients: PickClient[]; initial?: string[] }) {
  const [on, setOn] = useState<Set<string>>(new Set(initial));
  const pick = (ids: string[]) => setOn(new Set(ids));
  const prep = clients.filter((c) => c.tag === "prep");
  const off = clients.filter((c) => c.tag === "offseason");
  if (!clients.length) return <p className="muted small" style={{ margin: 0 }}>No clients to add.</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn small" onClick={() => pick(clients.map((c) => c.id))}>
          All ({clients.length})
        </button>
        {prep.length ? (
          <button type="button" className="btn small" onClick={() => pick(prep.map((c) => c.id))}>
            In prep ({prep.length})
          </button>
        ) : null}
        {off.length ? (
          <button type="button" className="btn small" onClick={() => pick(off.map((c) => c.id))}>
            Off-season ({off.length})
          </button>
        ) : null}
        <button type="button" className="btn small" onClick={() => pick([])}>
          Clear
        </button>
      </div>
      <div className="choices tight">
        {clients.map((c) => (
          <label key={c.id} className="choice">
            <input
              type="checkbox"
              name="member"
              value={c.id}
              checked={on.has(c.id)}
              onChange={(e) => {
                const n = new Set(on);
                if (e.target.checked) n.add(c.id);
                else n.delete(c.id);
                setOn(n);
              }}
            />
            {c.name}
          </label>
        ))}
      </div>
      <span className="small muted">{on.size} picked</span>
    </div>
  );
}
