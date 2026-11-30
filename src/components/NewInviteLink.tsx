"use client";

import { useActionState } from "react";
import { newInviteLink, type InviteLinkResult } from "@/app/actions/invite";
import { InviteLink } from "@/components/InviteLink";

/** On the profile of a client Adam added who hasn't finished signing up: make a fresh link to send them. */
export function NewInviteLink({ id, name, started }: { id: string; name: string; started: boolean }) {
  const [state, action, pending] = useActionState<InviteLinkResult, FormData>(newInviteLink, {});
  return (
    <div className="card stack">
      <h2>Invite link</h2>
      {state.link ? (
        <InviteLink link={state.link} name={name} />
      ) : (
        <form action={action} className="row" style={{ gap: 10 }}>
          <input type="hidden" name="id" value={id} />
          <span className="muted" style={{ flex: 1, minWidth: 180 }}>
            {started ? "They've set a password and are filling in the sign-up form." : "Added by you. They haven't opened their link yet."}
          </span>
          <button className="btn" disabled={pending} aria-busy={pending}>
            {pending ? "Making…" : "New invite link"}
          </button>
        </form>
      )}
      {state.error ? (
        <p className="alert error" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
