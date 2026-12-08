import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { SecondStep } from "@/components/TwoStep";
import { createClient } from "@/lib/supabase/server";
import { needsSecondStep } from "@/lib/mfa";
import { signOut } from "@/app/actions/auth";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await needsSecondStep(supabase, user))) redirect(next);
  return (
    <main className="narrow">
      <Brand sub="COACHING" />
      <h1>
        Enter
        <span>your code</span>
      </h1>
      <SecondStep next={next} />
      <form action={signOut} style={{ textAlign: "center" }}>
        <button className="btn small">Sign out</button>
      </form>
    </main>
  );
}
