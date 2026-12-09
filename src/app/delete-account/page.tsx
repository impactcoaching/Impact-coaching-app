import type { Metadata } from "next";
import { getBrand } from "@/lib/brand-server";
import Link from "next/link";
import { Brand } from "@/components/Brand";

export const metadata: Metadata = { title: "Delete your account · Impact Coaching" };

/** Public page for Google Play's account deletion URL. Works without signing in. */
export default async function DeleteAccountInfoPage() {
  const { BRAND_NAME, CONTACT_EMAIL } = await getBrand();
  return (
    <main className="narrow policy">
      <Brand sub="COACHING" />
      <h1>
        Delete your<span>account</span>
      </h1>
      <section className="card">
        <h2>How to ask</h2>
        <ol>
          <li>
            In the {BRAND_NAME} app, tap <b>Help</b>, then <b>Delete my account</b> at the bottom. Tick the box and tap Delete my account. <Link href="/app/delete-account">Go there now</Link> (you&apos;ll be asked to sign in).
          </li>
          <li>
            Or email <a href={`mailto:${CONTACT_EMAIL}?subject=Please%20delete%20my%20account`}>{CONTACT_EMAIL}</a> from the email address you signed up with, with the subject &quot;Please delete my account&quot;.
          </li>
        </ol>
        <p>We delete your account within 30 days, usually much sooner, and email you when it&apos;s done.</p>
      </section>
      <section className="card">
        <h2>What gets deleted</h2>
        <p>
          Your account and sign-in, your sign-up and health answers, food diary, workouts, weigh-ins, check-ins, messages, and all your progress photos and videos. This can&apos;t be undone.
        </p>
        <h2>What we keep</h2>
        <p>
          Records of any payments, which the law says we keep for tax. If you had a self-guided subscription, we cancel it, and Stripe keeps its own payment records.
        </p>
        <p>
          Want only some of your data deleted, such as photos? Ask in the same way and say which. See the <Link href="/privacy">privacy policy</Link> for more.
        </p>
      </section>
    </main>
  );
}
