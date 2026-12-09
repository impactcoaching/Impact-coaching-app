import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { PlayNote } from "@/components/PlayNote";
import { createClient } from "@/lib/supabase/server";
import { fixedEnds, longDay, money } from "@/lib/payments";
import { getBrand } from "@/lib/brand-server";
import { todayIn } from "@/lib/nutrition";

type Offer = {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  fixed_amount: number;
  weeks: number;
  starts_on: string;
  opens_on: string | null;
  closes_on: string | null;
  spots: number | null;
  spots_left: number | null;
  prize_consent: boolean;
};

const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;

async function loadOffer(slug: string): Promise<Offer | null> {
  if (!SLUG.test(slug)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("offer_info", { p_slug: slug });
  if (error) return null; // before 0077, or no such package
  return ((data ?? []) as Offer[])[0] ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const [offer, { BRAND_NAME, COACH_NAME }] = await Promise.all([loadOffer((await params).slug), getBrand()]);
  return offer
    ? { title: `${offer.name} | ${BRAND_NAME}`, description: `${offer.weeks} weeks coached by ${COACH_NAME}. Starts ${longDay(offer.starts_on)}.` }
    : { title: BRAND_NAME };
}

/** A signed-in client taps "Grab a spot": hold it for 2 days and go to pay. */
async function claimSignedIn(form: FormData) {
  "use server";
  const slug = String(form.get("slug") ?? "");
  if (!SLUG.test(slug)) redirect("/app");
  const supabase = await createClient();
  const { data } = await supabase.rpc("claim_offer", { p_slug: slug });
  redirect(data === "claimed" || data === "already" ? "/app/pay" : `/offer/${slug}?sorry=${data === "full" ? "full" : "closed"}`);
}

/** The public join page for a fixed-term package (0077), e.g. /offer/shred (or the short link /shred). */
export default async function OfferPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string; sorry?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const [offer, { COACH_NAME }] = await Promise.all([loadOffer(slug), getBrand()]);
  if (!offer) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // The coach's own time zone isn't known here; the UK is where most clients are.
  const today = todayIn("Europe/London");
  const ends = fixedEnds(offer);
  const notYet = !!offer.opens_on && today < offer.opens_on;
  const closed = (!!offer.closes_on && today > offer.closes_on) || today > (ends ?? offer.starts_on);
  const full = offer.spots_left === 0;
  const tag = sp.from === "ig" ? "&from=ig" : "";
  const price = money(offer.fixed_amount, offer.currency);

  return (
    <main className="narrow">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="COACHING" />
        {user ? null : (
          <Link href="/login" className="small">
            Sign in
          </Link>
        )}
      </div>
      <span className="eyebrow" style={{ marginTop: 16 }}>
        Starts {longDay(offer.starts_on)}
      </span>
      <h1>
        {offer.name}
        <span>coached by {COACH_NAME}</span>
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        {offer.description ||
          `${offer.weeks} weeks with your own training and food plan written by ${COACH_NAME}, weekly check-ins with ${COACH_NAME}'s reply, and photos at the start and finish so you can see what's changed.`}
      </p>
      <PlayNote />
      <div className="no-play" style={{ display: "contents" }}>
      <div className="card row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span>
          <span className="num" style={{ fontSize: 30, color: "var(--pink-hi)" }}>
            {price}
          </span>
          <br />
          <span className="muted small">one payment for all {offer.weeks} weeks</span>
        </span>
        {offer.spots ? (
          <span style={{ textAlign: "right" }}>
            <span className="num" style={{ fontSize: 30 }}>
              {offer.spots_left} of {offer.spots}
            </span>
            <br />
            <span className="muted small">spots left</span>
          </span>
        ) : null}
      </div>
      {sp.sorry ? <p className="alert small">{sp.sorry === "full" ? "Sorry, the last spot has just gone." : "Sorry, sign-ups for this have closed."}</p> : null}
      {notYet ? (
        <p className="alert small">Doors open {longDay(offer.opens_on)}. Come back then to grab a spot.</p>
      ) : closed || full ? (
        <p className="alert small">{full ? "All spots are taken." : "Sign-ups have closed."} Have a look at the other ways to work with {COACH_NAME}.</p>
      ) : user ? (
        <form action={claimSignedIn}>
          <input type="hidden" name="slug" value={slug} />
          <button className="btn primary block">Grab a spot</button>
        </form>
      ) : (
        <Link href={`/join?start=apply&offer=${slug}${tag}`} className="btn primary block">
          Grab a spot
        </Link>
      )}
      <span className="muted small" style={{ textAlign: "center" }}>
        {notYet || closed || full ? (
          <Link href={tag ? "/coaching?from=ig" : "/coaching"}>See all coaching options</Link>
        ) : (
          <>
            Create your account, answer a few questions (about 10 minutes), then pay by card.
            {offer.closes_on ? ` Doors close ${longDay(offer.closes_on)} or when full.` : ""}
          </>
        )}
      </span>
      </div>
      {offer.prize_consent && !closed ? (
        <div className="card small">
          <b>Best transformation prize</b>
          <span className="muted">
            At the end, {COACH_NAME} picks finalists and Instagram votes for the best female and best male transformation. Entering is your choice when you pay, and {COACH_NAME} asks again before any photo goes public.
          </span>
        </div>
      ) : null}
    </main>
  );
}
