"use client";

// Two-step sign-in screens: the code prompt after signing in (SecondStep) and the coach Settings card (TwoStepSettings).
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { clearBackupCodes, makeBackupCodes, redeemBackupCode } from "@/app/actions/two-step";

function CodeBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      className="ctl"
      name="otp"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]*"
      maxLength={6}
      placeholder="123456"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      style={{ letterSpacing: "0.3em", textAlign: "center", fontSize: 22 }}
      required
    />
  );
}

/** After the password: the 6-digit code from the authenticator app, or a backup code. */
export function SecondStep({ next }: { next: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backup, setBackup] = useState(false);
  const [bState, bAction, bPending] = useActionState(redeemBackupCode, undefined);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return setError("Enter the 6-digit code.");
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data, error: listErr } = await supabase.auth.mfa.listFactors();
    const factors = data?.totp ?? [];
    if (listErr || !factors.length) {
      setBusy(false);
      return setError("Couldn't check your code. Sign out and in again.");
    }
    // Usually one authenticator; with two, the code can come from either.
    for (const f of factors) {
      const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code });
      if (!vErr) {
        window.location.assign(next);
        return;
      }
    }
    setBusy(false);
    setCode("");
    setError("That code isn't right. Codes change every 30 seconds, so try the newest one.");
  }

  if (backup) {
    return (
      <div className="card stack">
        <p className="small muted" style={{ margin: 0 }}>
          A backup code turns two-step sign-in off, so you can set it up again on your new phone.
        </p>
        <form action={bAction} className="stack">
          <label className="field">
            Backup code
            <input className="ctl" name="code" autoComplete="off" autoCapitalize="characters" placeholder="ABCDE-23456" required />
          </label>
          {bState?.error ? <p className="alert error" role="alert">{bState.error}</p> : null}
          <button className="btn primary block" disabled={bPending}>
            {bPending ? "One moment…" : "Use backup code"}
          </button>
        </form>
        <button className="btn small" type="button" onClick={() => setBackup(false)}>
          Back to the 6-digit code
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      <p className="small muted" style={{ margin: 0 }}>
        Open your authenticator app and enter the code for this account. We only ask on a new device or after signing out.
      </p>
      <form onSubmit={verify} className="stack">
        <CodeBox value={code} onChange={setCode} />
        {error ? <p className="alert error" role="alert">{error}</p> : null}
        <button className="btn primary block" disabled={busy}>
          {busy ? "Checking…" : "Continue"}
        </button>
      </form>
      <button className="btn small" type="button" onClick={() => setBackup(true)}>
        Lost your phone? Use a backup code
      </button>
    </div>
  );
}

type Factor = { id: string; name: string; added: string };

function svgSrc(qr: string) {
  // Supabase gives "data:image/svg+xml;utf-8,<svg…>". Encode it so every browser shows it.
  const svg = qr.replace(/^data:image\/svg\+xml;utf-8,/, "");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Coach Settings: turn on, add a second phone, new backup codes, turn off. */
export function TwoStepSettings({ factors, backupLeft, justReset }: { factors: Factor[]; backupLeft: number | null; justReset: boolean }) {
  const router = useRouter();
  const on = factors.length > 0;
  const [setup, setSetup] = useState<{ id: string; qr: string; uri: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [copied, setCopied] = useState(false);

  async function start() {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    // Tidy away any half-finished set-up first.
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    const { data: e, error: err } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${stamp}` });
    setBusy(false);
    if (err || !e || e.type !== "totp") return setError("Couldn't start set-up. Two-step sign-in may be switched off in Supabase (Authentication > Multi-factor).");
    setSetup({ id: e.id, qr: svgSrc(e.totp.qr_code), uri: e.totp.uri, secret: e.totp.secret });
    setCode("");
  }

  async function finish(e: React.FormEvent) {
    e.preventDefault();
    if (!setup) return;
    if (code.length !== 6) return setError("Enter the 6-digit code from the app.");
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.id, code });
    if (vErr) {
      setBusy(false);
      setCode("");
      return setError("That code isn't right. Try the newest one in the app.");
    }
    // New backup codes each time a phone is added, so the old printout can't be used.
    const r = await makeBackupCodes();
    setBusy(false);
    setSetup(null);
    if (r.error) setError(r.error);
    if (r.codes) setCodes(r.codes);
    else router.refresh();
  }

  async function newCodes() {
    setBusy(true);
    setError(null);
    const r = await makeBackupCodes();
    setBusy(false);
    if (r.error) return setError(r.error);
    if (r.codes) setCodes(r.codes);
  }

  async function turnOff() {
    if (!confirmOff) return setConfirmOff(true);
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data } = await supabase.auth.mfa.listFactors();
    // Codes go first: they need the second step, which ends once the last authenticator is removed.
    await clearBackupCodes();
    for (const f of data?.all ?? []) {
      const { error: uErr } = await supabase.auth.mfa.unenroll({ factorId: f.id });
      if (uErr) {
        setBusy(false);
        return setError("Couldn't turn it off. Sign out, sign in with your code, then try again.");
      }
    }
    await supabase.auth.refreshSession();
    setBusy(false);
    setConfirmOff(false);
    router.refresh();
  }

  if (codes) {
    return (
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Your backup codes</h3>
        <p className="small muted" style={{ margin: 0 }}>
          Save these somewhere safe, away from your phone. Each works once if you lose your phone. You won&apos;t see them again.
        </p>
        <pre style={{ margin: 0, fontSize: 17, lineHeight: 1.7, userSelect: "all" }}>{codes.join("\n")}</pre>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn small"
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(codes.join("\n"));
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy codes"}
          </button>
          <button
            className="btn primary small"
            type="button"
            onClick={() => {
              setCodes(null);
              setCopied(false);
              router.refresh();
            }}
          >
            I&apos;ve saved them
          </button>
        </div>
      </div>
    );
  }

  if (setup) {
    return (
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Add your authenticator</h3>
        <p className="small muted" style={{ margin: 0 }}>
          On this phone, tap the button. On a computer, scan the code with your phone. Any authenticator works (iPhone Passwords, Google Authenticator, 1Password).
        </p>
        <a className="btn" href={setup.uri}>
          Open in authenticator app
        </a>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} style={{ background: "#fff", padding: 8, borderRadius: 12, alignSelf: "center" }} />
        <p className="small muted" style={{ margin: 0, wordBreak: "break-all" }}>
          Or type this key: <b style={{ userSelect: "all" }}>{setup.secret}</b>
        </p>
        <form onSubmit={finish} className="stack">
          <label className="field">
            Code from the app
            <CodeBox value={code} onChange={setCode} />
          </label>
          {error ? <p className="alert error" role="alert">{error}</p> : null}
          <button className="btn primary block" disabled={busy}>
            {busy ? "Checking…" : "Turn on"}
          </button>
        </form>
        <button className="btn small" type="button" onClick={() => setSetup(null)} disabled={busy}>
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      {justReset && !on ? <p className="alert ok" style={{ margin: 0 }}>Backup code used. Set two-step sign-in up again on your new phone.</p> : null}
      <p className="small muted" style={{ margin: 0 }}>
        {on
          ? "On. We ask for a code from your authenticator app on a new device or after signing out."
          : "A code from an authenticator app, on top of your password, on a new device or after signing out."}
      </p>
      {on ? (
        <>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {factors.map((f) => (
              <li key={f.id}>Authenticator added {f.added}</li>
            ))}
          </ul>
          <p className="small muted" style={{ margin: 0 }}>
            {backupLeft === null ? "No backup codes yet." : `${backupLeft} backup code${backupLeft === 1 ? "" : "s"} left.`}
          </p>
        </>
      ) : null}
      {error ? <p className="alert error" role="alert">{error}</p> : null}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {on ? (
          <>
            <button className="btn small" type="button" onClick={newCodes} disabled={busy}>
              New backup codes
            </button>
            <button className="btn small" type="button" onClick={start} disabled={busy}>
              Add another phone
            </button>
            <button className={confirmOff ? "btn danger small" : "btn small"} type="button" onClick={turnOff} disabled={busy}>
              {confirmOff ? "Tap again to turn off" : "Turn off"}
            </button>
          </>
        ) : (
          <button className="btn primary small" type="button" onClick={start} disabled={busy}>
            {busy ? "One moment…" : "Turn on two-step sign-in"}
          </button>
        )}
      </div>
    </div>
  );
}
