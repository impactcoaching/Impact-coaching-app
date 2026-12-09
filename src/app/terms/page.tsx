import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { getBrand } from "@/lib/brand-server";
import { SELF_GUIDED } from "@/lib/self-guided";

export async function generateMetadata() {
  const { BRAND_NAME } = await getBrand();
  return { title: `Self-guided terms · ${BRAND_NAME}` };
}

// Draft, 30 Nov 2026. Adam to check (and ideally have a solicitor glance over) before self-guided goes live.
const UPDATED = "3 December 2026";

export default async function TermsPage() {
  const { BRAND_NAME, COACH_COUNTRY, COACH_FULL_NAME, COACH_NAME, CONTACT_EMAIL, HE, IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) notFound(); // Impact only: prices, self-guided terms and the HubFit move guide
  return (
    <main className="narrow policy">
      <Brand sub="COACHING" />
      <h1>
        Self-guided
        <span>terms</span>
      </h1>
      <p className="muted small" style={{ margin: 0 }}>
        Last updated {UPDATED}
      </p>

      <section className="card">
        <h2>1. What you get</h2>
        <p>
          Self-guided is run by {COACH_FULL_NAME}, trading as {BRAND_NAME}, a sole trader based in {COACH_COUNTRY}. For £{SELF_GUIDED.monthly} a month you get a training programme and
          nutrition plan written by {COACH_NAME} and matched to your answers, the full {BRAND_NAME} app, and targets for calories, steps and cardio that the app adjusts every 2 weeks
          using rules {COACH_NAME} has set.
        </p>
        <p>
          Self-guided does not include one-to-one coaching. {COACH_NAME} does not reply to self-guided check-ins or messages, review videos, or change your plan by hand. If you&apos;d like
          that, Lifestyle or Prep coaching is the right fit.
        </p>
      </section>

      <section className="card">
        <h2>2. Paying and cancelling</h2>
        <ul>
          <li>Payments are taken by card in pounds through Stripe. Card details go straight to Stripe and are never stored in the app.</li>
          <li>Your first {SELF_GUIDED.freeDays} days are free (once per person). If you cancel before they end, you won&apos;t be charged.</li>
          <li>After that you pay £{SELF_GUIDED.monthly} each month on the same date until you cancel.</li>
          <li>Cancel any time in the app under Account. You keep access until the end of the month you&apos;ve paid for, and you won&apos;t be charged again.</li>
          <li>If a payment fails, you have 7 days to update your card. After that you can still see everything you&apos;ve logged, but not add anything new until it&apos;s sorted.</li>
          <li>We&apos;ll tell you at least 30 days before any price change, and you can cancel before it applies.</li>
        </ul>
      </section>

      <section className="card">
        <h2>3. Your right to cancel</h2>
        <p>
          If you buy online in the UK, you normally have 14 days to change your mind. Because self-guided starts straight away, when you sign up you ask us to start immediately and
          agree that you lose that right once it has started. Your free days give you the chance to try it first, and you can still cancel at any time so you aren&apos;t charged
          again.
        </p>
      </section>

      <section className="card">
        <h2>4. Your health</h2>
        <p>
          Self-guided is general fitness and nutrition guidance, not medical advice. You answer health questions when you sign up, and if any answer is a yes, self-guided isn&apos;t
          offered. Check with your GP before starting if you have any concerns, and stop and get medical advice if something doesn&apos;t feel right.
        </p>
        <p>The app never goes below safe calorie limits {COACH_NAME} has set, and it will never suggest changes to water or salt.</p>
      </section>

      <section className="card">
        <h2>5. Your information</h2>
        <p>
          How we look after your information is set out in our <Link href="/privacy">privacy policy</Link>. {COACH_NAME} can see what you log, so {HE} can keep the service safe and working
          well, but {HE} isn&apos;t expected to reply.
        </p>
      </section>

      <section className="card" id="coaching">
        <h2>6. Coaching paid by card</h2>
        <p>If you&apos;re a Lifestyle or Prep coaching client and {COACH_NAME} sets you up to pay in the app:</p>
        <ul>
          <li>You pay for the package {COACH_NAME} gives you, by card through Stripe, either monthly or upfront for a few months where that&apos;s offered. Card details go straight to Stripe and are never stored in the app.</li>
          <li>Payments repeat on the same date until you cancel. Cancel any time from Payments in the app. Your coaching carries on until the end of the time you&apos;ve paid for, and you won&apos;t be charged again.</li>
          <li>Coaching starts straight away when you ask it to. If you cancel within 14 days of first paying, you can ask for a refund, minus the coaching you&apos;ve had up to then.</li>
          <li>If a payment fails, you have 7 days to sort it. After that your plan is paused until it&apos;s paid: you can still get to Home, Payments and Help, and nothing you&apos;ve logged is lost.</li>
          <li>We&apos;ll tell you at least 30 days before any price change, and you can cancel before it applies.</li>
        </ul>
      </section>

      <section className="card">
        <h2>7. Contact</h2>
        <p>
          Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. These terms don&apos;t affect your legal rights as a consumer.
        </p>
      </section>
    </main>
  );
}
