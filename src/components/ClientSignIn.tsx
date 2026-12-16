"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { sendClientReset, setClientEmail, setClientPassword, type ClientSignInResult } from "@/app/actions/client-sign-in";

function Submit({ label, busy, disabled }: { label: string; busy: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" disabled={pending || disabled} aria-busy={pending}>
      {pending ? busy : label}
    </button>
  );
}

// No 0/O or 1/l/I, so it reads out cleanly over a message.
const CHARS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
function makePassword(n = 12) {
  const r = crypto.getRandomValues(new Uint32Array(n));
  return Array.from(r, (x) => CHARS[x % CHARS.length]).join("");
}

function Note({ s }: { s: ClientSignInResult }) {
  if (s.error)
    return (
      <p className="alert error" role="alert" style={{ margin: 0 }}>
        {s.error}
      </p>
    );
  if (s.ok)
    return (
      <p className="alert ok" role="status" style={{ margin: 0 }}>
        {s.ok}
      </p>
    );
  return null;
}

/** For a client who can't sign in: email them a reset link, set a new password, or fix their sign-in email. Inside a fold on the client's Overview. */
export function ClientSignIn({ id, email }: { id: string; email: string | null }) {
  const [resetState, resetAction] = useActionState<ClientSignInResult, FormData>(sendClientReset, {});
  const [pwState, pwAction] = useActionState<ClientSignInResult, FormData>(setClientPassword, {});
  const [emailState, emailAction] = useActionState<ClientSignInResult, FormData>(setClientEmail, {});
  const [pw, setPw] = useState("");
  const [newEmail, setNewEmail] = useState("");

  return (
    <section className="stack">
      {email ? (
        <p className="small" style={{ margin: 0 }}>
          Signs in with <strong>{email}</strong>
        </p>
      ) : null}

      <div className="stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Send a reset link</h3>
        <p className="muted small" style={{ margin: 0 }}>
          They pick their own new password. Ask them to check junk.
        </p>
        <form action={resetAction}>
          <input type="hidden" name="id" value={id} />
          <Submit label="Email reset link" busy="Sending…" />
        </form>
        <Note s={resetState} />
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Set a new password</h3>
        <p className="muted small" style={{ margin: 0 }}>
          Send it to them privately. They can change it later from Help.
        </p>
        <form action={pwAction} className="stack" style={{ gap: 8 }}>
          <input type="hidden" name="id" value={id} />
          <div className="row" style={{ gap: 8 }}>
            <input
              name="password"
              type="text"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              minLength={10}
              maxLength={200}
              placeholder="At least 10 characters"
              aria-label="New password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              style={{ flex: 1, minWidth: 180 }}
            />
            <button type="button" className="btn small" onClick={() => setPw(makePassword())}>
              Make one
            </button>
          </div>
          <div>
            <Submit label="Set password" busy="Saving…" disabled={pw.trim().length < 10} />
          </div>
        </form>
        <Note s={pwState} />
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Change sign-in email</h3>
        <p className="muted small" style={{ margin: 0 }}>
          Works straight away. Their password stays the same.
        </p>
        <form action={emailAction} className="row" style={{ gap: 8 }}>
          <input type="hidden" name="id" value={id} />
          <input
            name="email"
            type="email"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="New email"
            aria-label="New sign-in email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            style={{ flex: 1, minWidth: 180 }}
          />
          <Submit label="Change email" busy="Saving…" disabled={!newEmail.includes("@")} />
        </form>
        <Note s={emailState} />
      </div>
    </section>
  );
}
