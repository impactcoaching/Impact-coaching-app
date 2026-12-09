import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { getBrand } from "@/lib/brand-server";
import { AGREEMENT_PARTS } from "@/lib/coach-agreement";
import { AGREEMENT_VERSION, shortDate } from "@/lib/coach-billing";

export const metadata: Metadata = { title: "Coach Agreement | For coaches" };

export default async function CoachAgreement() {
  const { IS_IMPACT, CONTACT_EMAIL } = await getBrand();
  if (!IS_IMPACT) notFound();
  return (
    <main className="narrow legal">
      <Brand sub="FOR COACHES" href="/coaches" />
      <span className="eyebrow" style={{ marginTop: 16 }}>
        Version {shortDate(AGREEMENT_VERSION)}
      </span>
      <h1>
        Coach Agreement<span>and data processing</span>
      </h1>
      {AGREEMENT_PARTS.map((part) => (
        <section key={part.title} className="stack" style={{ gap: 10 }}>
          <h2>{part.title}</h2>
          {part.intro ? <p>{part.intro}</p> : null}
          {part.sections.map((s) => (
            <div key={s.h}>
              <h3 style={{ marginBottom: 4 }}>{s.h}</h3>
              {s.p.map((t, i) => (
                <p key={i} style={{ marginTop: 0 }}>
                  {t}
                </p>
              ))}
            </div>
          ))}
        </section>
      ))}
      <p className="muted small">Questions about this agreement: {CONTACT_EMAIL}</p>
    </main>
  );
}
