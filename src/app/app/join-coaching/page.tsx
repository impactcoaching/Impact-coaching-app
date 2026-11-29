import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { TrialEnd } from "../TrialHome";

export default async function JoinCoachingPage() {
  const { supabase, profile } = await requireClientView();
  return (
    <>
      <Link href="/app" className="small">
        ← Home
      </Link>
      <TrialEnd supabase={supabase} profile={profile} />
    </>
  );
}
