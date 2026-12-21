import Link from "next/link";
import { getBrand } from "@/lib/brand-server";
import { COACH_OFFER as O } from "@/lib/coach-offer";
import { coachYearlyReady } from "@/lib/coach-billing-server";
import { TOUR } from "@/lib/coach-tour";
import { approxText, ratesFrom } from "@/lib/fx";
import { CoachNav } from "./Nav";
import { EnquiryForm } from "./EnquiryForm";
import { Laptop, Phone } from "./Shots";

const errors = (email: string): Record<string, string> => ({
  form: "Please add your name, a working email and how many clients you have.",
  save: `That didn't send. Please email ${email} instead and I'll come back to you.`,
});

const byId = (id: string) => TOUR.find((t) => t.id === id)!;

// The platform's home page (impactcoachingapp.com, and /coaches): the coach website. The form puts the enquiry
// on the owner's Tasks list (and emails it when Resend is set up). No payment here: that's agreed on the call.
// Callers check it's the platform (IS_IMPACT) first.
export async function CoachSite({ sent, error }: { sent?: string; error?: string }) {
  const { CONTACT_EMAIL } = await getBrand();
  const err = errors(CONTACT_EMAIL)[error ?? ""];
  const dash = byId("dashboard");
  // Rough conversions for coaches overseas, from daily rates. Stripe charges NZ$ and their bank converts it.
  const approx = approxText(O.monthlyNzd, await ratesFrom("NZD"), ["GBP", "AUD", "USD"]);

  return (
    <main className="cw">
      <CoachNav />

      <section className="cw-hero">
        <div className="cw-hero-copy">
          <span className="eyebrow">For coaches who prep people</span>
          <h1>
            Your own coaching app.<span>Your name on it.</span>
          </h1>
          <p className="cw-lead">Training, food, check-ins and prep in one app, with your branding. Built by a prep coach, for coaches who actually prep people.</p>
          <div className="cw-ctas">
            <Link href="/coaches/tour" className="btn primary">
              Look around the app
            </Link>
            <Link href="#look" className="btn">
              Book a 20 minute look
            </Link>
          </div>
          <Link href="/coaches/start" className="small no-play">
            Or start your free month now ›
          </Link>
        </div>
        <div className="cw-hero-shots">
          <Laptop shot={dash.laptop!} eager />
          <div className="cw-hero-phone">
            <Phone shot={dash.phone!} eager />
          </div>
        </div>
      </section>

      <section className="cw-block">
        <h2>Look around the app</h2>
        <p className="cw-sub">Real screens from the app, with made-up clients. Pick one to see more.</p>
        <div className="cw-cards">
          {TOUR.map((t) => (
            <Link key={t.id} href={`/coaches/tour#${t.id}`} className="cw-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={(t.phone ?? t.laptop)!.src} alt="" loading="lazy" className={t.phone ? "cw-card-phone" : "cw-card-laptop"} />
              <span className="eyebrow">{t.tag}</span>
              <b>
                {t.title} {t.outline}
              </b>
              <span className="muted small">{t.line}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="cw-block cw-split">
        <div>
          <h2>
            Built for prep.<span>Fine for everyone else.</span>
          </h2>
          <p className="cw-lead">
            Most coaching apps treat prep as an afterthought. Here peak week, posing by federation and class, and the show checklist are built in. Lifestyle clients get
            the same app without the prep bits.
          </p>
          <Link href="/coaches/tour#prep" className="btn">
            See the prep screens
          </Link>
        </div>
        <div className="cw-phones">
          <Phone shot={byId("prep").phone!} />
          <Phone shot={byId("posing").phone!} />
        </div>
      </section>

      <section id="price" className="cw-block">
        <div className="cw-offer">
          <div>
            <span className="eyebrow">Founding coach offer · {O.spots} spots</span>
            <div className="cw-price">
              NZ${O.monthlyNzd}
              <small> a month</small>
            </div>
            <div className="muted">{approx[0].toUpperCase() + approx.slice(1)}</div>
            {coachYearlyReady() ? <div className="muted small no-play">or NZ${O.yearlyNzd.toLocaleString("en-NZ")} paid today for 12 months, 2 months free</div> : null}
          </div>
          <ul>
            <li>First month free, with your own clients</li>
            <li>Your price stays locked for as long as you stay</li>
            <li>I set it up with you and we add your first {O.clientsSetUp} clients together</li>
            <li>Cancel any time</li>
          </ul>
        </div>
      </section>

      <section id="look" className="cw-block cw-split">
        <div>
          <h2>Book a 20 minute look</h2>
          <p className="cw-lead">Tell me a bit about you and I&apos;ll email you to find a time. No card, no pressure.</p>
        </div>
        <div className="stack" style={{ gap: 12 }}>
          <EnquiryForm sent={!!sent} err={err} />
        </div>
      </section>

      <footer className="cw-foot">
        <span>
          Impact Coaching · <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </span>
        <span>
          <Link href="/privacy">Privacy</Link> · <Link href="/login?as=coach">Coach login</Link> · <Link href="/login">Client login</Link>
        </span>
      </footer>
    </main>
  );
}
