import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBrand } from "@/lib/brand-server";
import { TOUR } from "@/lib/coach-tour";
import { CoachNav } from "../Nav";
import { Laptop, Phone } from "../Shots";

export const metadata: Metadata = {
  title: "Feature tour for coaches | Impact Coaching",
  description: "Every part of the app, coach side and client side, with real screens.",
};

export default async function CoachTourPage() {
  const { IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) notFound();
  return (
    <main className="cw">
      <CoachNav />
      <section className="cw-block" style={{ paddingTop: 24 }}>
        <span className="eyebrow">Feature tour</span>
        <h1>
          Look around.<span>Every screen is real.</span>
        </h1>
        <p className="cw-lead">The coach side on a laptop, the client side on a phone. The clients are made up, the app isn&apos;t.</p>
        <div className="cw-chips">
          {TOUR.map((t) => (
            <a key={t.id} href={`#${t.id}`} className="chip">
              {t.title.replace(/\.$/, "")} {t.outline.replace(/\.$/, "")}
            </a>
          ))}
        </div>
      </section>

      {TOUR.map((t, i) => (
        <section key={t.id} id={t.id} className={`cw-tour ${i % 2 ? "flip" : ""}`}>
          <div className="cw-tour-copy">
            <span className="eyebrow">{t.tag}</span>
            <h2>
              {t.title}
              <span>{t.outline}</span>
            </h2>
            <p className="cw-lead">{t.line}</p>
            <ul>
              {t.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          <div className={`cw-tour-shots ${t.laptop && t.phone ? "both" : ""}`}>
            {t.laptop ? <Laptop shot={t.laptop} /> : null}
            {t.phone ? (
              <div className="cw-tour-phone">
                <Phone shot={t.phone} />
              </div>
            ) : null}
          </div>
        </section>
      ))}

      <section className="cw-block cw-end">
        <h2>
          Like what you see?<span>Let&apos;s talk.</span>
        </h2>
        <p className="cw-lead">A 20 minute call, your questions answered, and your own copy set up if it suits.</p>
        <Link href="/coaches#look" className="btn primary">
          Book a 20 minute look
        </Link>
      </section>
    </main>
  );
}
