import Link from "next/link";
import { Brand } from "@/components/Brand";
import { BrandLogo } from "@/components/BrandLogo";
import { AuthForm } from "@/components/AuthForm";
import { signIn, sendReset } from "@/app/actions/auth";
import { getBrand } from "@/lib/brand-server";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  const { COACH_NAME, HE } = await getBrand();
  const sp = await searchParams;
  const reset = sp.reset === "1";
  return (
    <main className="narrow">
      <Brand sub="COACHING" text />
      <BrandLogo />
      <h1>
        {reset ? "Reset" : "Welcome"}
        <span>{reset ? "password" : sp.error === "link" ? "aboard" : "back"}</span>
      </h1>
      {sp.error === "profile" ? <p className="alert">Your account isn&apos;t fully set up yet. Please message {COACH_NAME} so {HE} can sort it out.</p> : null}
      {sp.error === "link" ? (
        // Email apps often open the link in their own browser, which can't finish signing in. The address is confirmed by then.
        <p className="alert ok">
          <b>Thanks for confirming your email!</b> Log in below to get started.
        </p>
      ) : null}
      <div className="card">
        {reset ? (
          <AuthForm action={sendReset} submit="Send reset link" fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} />
        ) : (
          <AuthForm
            action={signIn}
            submit="Sign in"
            fields={[
              { name: "email", label: "Email", type: "email", autoComplete: "email" },
              { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
            ]}
          />
        )}
        <div className="row small" style={{ justifyContent: "space-between" }}>
          {reset ? <Link href="/login">Back to sign in</Link> : <Link href="/login?reset=1">Forgotten your password?</Link>}
          <Link href="/join">New client? Join here</Link>
        </div>
      </div>
      <p className="small muted" style={{ textAlign: "center", margin: 0 }}>
        <Link href="/privacy">Privacy policy</Link>
      </p>
    </main>
  );
}
