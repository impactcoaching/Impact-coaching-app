"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { addClient, type AddClientResult } from "@/app/actions/invite";
import { InviteLink } from "@/components/InviteLink";

export function AddClientForm() {
  const [round, setRound] = useState(0);
  return <Inner key={round} again={() => setRound((r) => r + 1)} />;
}

function Inner({ again }: { again: () => void }) {
  const [state, action, pending] = useActionState<AddClientResult, FormData>(addClient, {});
  if (state.id) {
    return (
      <div className="card stack">
        <h2>{state.name} is added</h2>
        {state.link ? (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Send them this link to pick a password and fill in their details.
            </p>
            <InviteLink link={state.link} name={state.name ?? ""} />
          </>
        ) : (
          <p className="alert error" role="alert">
            {state.error}
          </p>
        )}
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn" href={`/coach/clients/${state.id}`}>
            Open their profile
          </Link>
          <button type="button" className="btn" onClick={again}>
            Add another
          </button>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="card stack">
      <label className="field">
        Name
        <input className="ctl" name="full_name" autoComplete="off" required maxLength={120} />
      </label>
      <label className="field">
        Email
        <input className="ctl" name="email" type="email" autoComplete="off" required />
      </label>
      {state.error ? (
        <p className="alert error" role="alert">
          {state.error}
        </p>
      ) : null}
      <button className="btn primary" disabled={pending} aria-busy={pending}>
        {pending ? "Adding…" : "Add client"}
      </button>
    </form>
  );
}
