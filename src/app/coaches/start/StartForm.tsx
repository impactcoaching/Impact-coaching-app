"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { checkSlug, startCoachSignup } from "@/app/actions/coach-signup";
import { slugFrom } from "@/lib/coach-billing";

export function StartForm({ platform, price }: { platform: string; price: number }) {
  const [state, action, pending] = useActionState(startCoachSignup, undefined);
  const [business, setBusiness] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  const [check, setCheck] = useState<{ ok: boolean; why?: string } | null>(null);

  // The web address follows the business name until they change it themselves.
  useEffect(() => {
    if (!touched) setSlug(slugFrom(business));
  }, [business, touched]);

  useEffect(() => {
    setCheck(null);
    if (slug.length < 3) return;
    const t = setTimeout(() => checkSlug(slug).then(setCheck), 450);
    return () => clearTimeout(t);
  }, [slug]);

  if (state?.ok)
    return (
      <div className="card stack" style={{ gap: 8 }}>
        <h2 style={{ margin: 0 }}>Nearly there</h2>
        <p style={{ margin: 0 }}>{state.ok}</p>
      </div>
    );

  return (
    <form action={action} className="stack" style={{ gap: 12 }}>
      <label className="field">
        Your name
        <input className="ctl" name="full_name" autoComplete="name" required maxLength={80} />
      </label>
      <label className="field">
        Business name <span className="hint">what your clients see</span>
        <input className="ctl" name="business_name" required maxLength={60} value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="Northside Strength" />
      </label>
      <label className="field">
        Your app&apos;s web address
        <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
          <input
            className="ctl"
            name="slug"
            required
            maxLength={30}
            value={slug}
            onChange={(e) => {
              setTouched(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
            }}
            placeholder="northside"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            style={{ minWidth: 0 }}
          />
          <span className="muted small" style={{ whiteSpace: "nowrap" }}>.{platform}</span>
        </span>
        {check ? <span className={`hint small${check.ok ? "" : " err"}`} style={check.ok ? undefined : { color: "#ff8a8a" }}>{check.ok ? "Free to use" : check.why}</span> : null}
      </label>
      <label className="field">
        Email
        <input className="ctl" name="email" type="email" autoComplete="email" required />
      </label>
      <label className="field">
        Password <span className="hint">at least 10 characters</span>
        <input className="ctl" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      <label className="row" style={{ gap: 10, alignItems: "flex-start", flexWrap: "nowrap" }}>
        <input type="checkbox" name="agree" required style={{ marginTop: 4 }} />
        <span className="small">
          I agree to the{" "}
          <Link href="/coaches/agreement" target="_blank">
            Coach Agreement and Data Processing Agreement
          </Link>
          . First month free, then NZ${price} a month. Cancel any time.
        </span>
      </label>
      {state?.error ? (
        <p className="alert error" role="alert">
          {state.error}
        </p>
      ) : null}
      <button className="btn primary block" disabled={pending || check?.ok === false}>
        {pending ? "One moment…" : "Create my account"}
      </button>
      <p className="muted small" style={{ margin: 0, textAlign: "center" }}>
        Next you&apos;ll add a card on Stripe&apos;s secure page. Nothing is charged for a month.
      </p>
    </form>
  );
}
