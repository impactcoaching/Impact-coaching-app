import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { BrandLogo } from "@/components/BrandLogo";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Profile } from "@/lib/auth";
import type { Metadata } from "next";
import { getBrand, requestHost } from "@/lib/brand-server";
import { isPlatformHost } from "@/lib/brand";
import { CoachSite } from "@/app/coaches/CoachSite";

export async function generateMetadata(): Promise<Metadata | undefined> {
  if (!isPlatformHost(await requestHost())) return undefined;
  return {
    title: "Impact Coaching App | Your own branded coaching app",
    description: "Your own branded coaching app, built by a prep coach. Look around every screen. 5 founding spots, first month free.",
  };
}

// The bare platform address (impactcoachingapp.com) is the coach website, with Coach login and Client login top
// right. Every coach's own address (<slug>.impactcoachingapp.com, Adam's included) opens on the welcome screen.
// Anyone signed in goes straight to their app either way, as before.
export default async function Home({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { IS_IMPACT } = await getBrand();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
    if (profile) redirect(homeFor(profile));
  }
  if (IS_IMPACT && isPlatformHost(await requestHost())) {
    return (
      <>
        <div className="no-play">
          <CoachSite {...await searchParams} />
        </div>
        {/* The Google Play app only signs people in. */}
        <div className="play-only">
          <main className="narrow" style={{ minHeight: "100dvh", justifyContent: "center" }}>
            <Brand sub="COACHING" text />
            <BrandLogo />
            <Link className="btn primary block" href="/login">
              Sign in
            </Link>
          </main>
        </div>
      </>
    );
  }
  return (
    <main className="narrow" style={{ minHeight: "100dvh", justifyContent: "center" }}>
      <Brand sub="COACHING" text />
      <BrandLogo />
      <h1>
        {IS_IMPACT ? "Make an impact." : "Your coaching."}
        <span>{IS_IMPACT ? "Real coaching. Real results." : "All in one place."}</span>
      </h1>
      <p className="muted">Your training, nutrition, check-ins and progress, all in one place.</p>
      <div className="stack" style={{ gap: 10 }}>
        <Link className="btn primary block" href="/login">
          Sign in
        </Link>
        <Link className="btn block" href="/join">
          I&apos;m new here
        </Link>
        {IS_IMPACT ? (
          <Link className="small no-play" href="/coaching" style={{ textAlign: "center", padding: "10px 0" }}>
            Coaching options and the free trial ›
          </Link>
        ) : null}
      </div>
    </main>
  );
}
