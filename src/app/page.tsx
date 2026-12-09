import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { BrandLogo } from "@/components/BrandLogo";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Profile } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";

export default async function Home() {
  const { IS_IMPACT } = await getBrand();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
    if (profile) redirect(homeFor(profile));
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
