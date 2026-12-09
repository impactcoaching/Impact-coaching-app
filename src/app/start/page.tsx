import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { getBrand } from "@/lib/brand-server";

// A hidden page for Adam's current clients moving over from HubFit. Not linked from anywhere in the app;
// Adam sends the link himself (e.g. by Instagram message). Kept out of search engines.
export const metadata: Metadata = {
  title: "Moving to the new app | Impact Coaching",
  description: "How to set up your Impact Coaching account.",
  robots: { index: false, follow: false },
};

const SIGN_UP = "/join?start=apply";

export default async function StartPage() {
  const { IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) notFound(); // Impact only: prices, self-guided terms and the HubFit move guide
  return (
    <main className="narrow">
      <Brand sub="COACHING" />
      <span className="eyebrow">For current clients</span>
      <h1>
        Moving to
        <span>the new app</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        I&apos;ve built my own coaching app, and I&apos;m moving everyone over from HubFit. Your training, nutrition, check-ins and messages
        with me, all in one place. Getting set up takes about 10 minutes.
      </p>

      <div className="card start-step">
        <b className="start-num">1</b>
        <div>
          <h3>Open this page in Safari or Chrome</h3>
          <p className="muted small">
            If you tapped the link in Instagram, it&apos;s opened inside Instagram. Tap the <b>three dots</b> in the top corner, then{" "}
            <b>Open in external browser</b> (or <b>Open in Safari</b> or <b>Open in Chrome</b>). It makes adding the app to your home screen work later.
          </p>
        </div>
      </div>

      <div className="card start-step">
        <b className="start-num">2</b>
        <div>
          <h3>Create your account</h3>
          <p className="muted small">
            Tap the button below. Pop in your name, email and a password (at least 10 characters), then tap <b>Create my account</b>.
          </p>
          <p className="muted small">
            If it asks you to check your email, open the confirmation email and tap the link inside. Can&apos;t see it? Have a look in your junk folder.
          </p>
          <Link href={SIGN_UP} className="btn primary block">
            Create my account
          </Link>
          <p className="muted small">This takes you to the sign-up for current clients, so you won&apos;t end up in the free trial by mistake.</p>
        </div>
      </div>

      <div className="card start-step">
        <b className="start-num">3</b>
        <div>
          <h3>Answer the sign-up questions</h3>
          <p className="muted small">
            7 quick steps: about you, your goal, training, where you train, food, a few health questions and your consent. I know you&apos;ve told
            me some of this before, but please fill it all in honestly. It&apos;s what your plan in the app is built from.
          </p>
        </div>
      </div>

      <div className="card start-step">
        <b className="start-num">4</b>
        <div>
          <h3>That&apos;s you done for now</h3>
          <p className="muted small">
            You&apos;ll see a message saying your answers are with me. I&apos;ll set up your training and nutrition in the app and let you know when
            it&apos;s ready. Until then, carry on with HubFit as normal.
          </p>
        </div>
      </div>

      <div className="card start-step">
        <b className="start-num">5</b>
        <div>
          <h3>Add it to your home screen</h3>
          <p className="muted small">It then opens like a normal app. No App Store needed.</p>
          <p className="small">
            <b className="start-dev">iPhone</b> In <b>Safari</b>, tap the <b>Share</b> button (the square with an arrow), scroll down, tap{" "}
            <b>Add to Home Screen</b>, then <b>Add</b>.
          </p>
          <p className="small">
            <b className="start-dev">Android</b> In <b>Chrome</b>, tap the <b>three dots</b> in the top corner, then <b>Add to Home screen</b> (or{" "}
            <b>Install app</b>), then <b>Add</b>.
          </p>
        </div>
      </div>

      <div className="card">
        <span className="eyebrow">Next time</span>
        <p className="muted small" style={{ margin: 0 }}>
          Tap the Impact icon on your home screen and sign in with the same email and password. Forgotten your password? There&apos;s a reset
          link on the <Link href="/login">sign-in page</Link>.
        </p>
      </div>

      <p className="muted small" style={{ margin: 0 }}>
        As you&apos;re one of the first in, you might spot the odd thing that&apos;s not quite right. If anything looks off or confuses you, just
        message me in the app, even if it seems small. Your data&apos;s kept private and secure. Only you and I can see it. See our{" "}
        <Link href="/privacy">privacy policy</Link>.
      </p>
      <p style={{ margin: 0 }}>Any problems at all, give me a shout and I&apos;ll sort it.</p>
      <div>
        <span className="brand">
          ADAM<b>.</b>
        </span>
        <p className="muted small" style={{ margin: "4px 0 0" }}>
          Impact Coaching
        </p>
      </div>
    </main>
  );
}
