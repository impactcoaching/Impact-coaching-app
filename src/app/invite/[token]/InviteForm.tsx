"use client";

import { useActionState } from "react";
import { acceptInvite, type AcceptInviteResult } from "@/app/actions/invite";

export function InviteForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<AcceptInviteResult, FormData>(acceptInvite, {});
  return (
    <form action={action} className="stack">
      <input type="hidden" name="token" value={token} />
      {/* Lets password managers save the login against the right email. */}
      <label className="field">
        Email
        <input className="ctl" name="email" type="email" value={email} readOnly autoComplete="username" />
      </label>
      <label className="field">
        Pick a password
        <input className="ctl" name="password" type="password" autoComplete="new-password" required minLength={10} />
        <span className="hint small">At least 10 characters.</span>
      </label>
      {state.error ? (
        <p className="alert error" role="alert">
          {state.error}
        </p>
      ) : null}
      <button className="btn primary block" disabled={pending}>
        {pending ? "One moment…" : "Carry on"}
      </button>
    </form>
  );
}
