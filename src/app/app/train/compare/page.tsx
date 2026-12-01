import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { loadCompare } from "@/lib/set-videos-server";
import { VideoCompare } from "@/components/VideoCompare";

/** A client's own set video next to an earlier one of the same exercise. */
export default async function ClientComparePage({ searchParams }: { searchParams: Promise<{ v?: string; log?: string }> }) {
  const { v, log } = await searchParams;
  if (!v) notFound();
  const { supabase, user, profile } = await requireClientView();
  const data = await loadCompare(supabase, user.id, v, profile.time_zone);
  if (!data) notFound();
  const back = log && /^[0-9a-f-]{36}$/i.test(log) ? `/app/train/log/${log}` : "/app/train";
  return (
    <>
      <Link href={back} className="link small">
        ‹ Back
      </Link>
      <h1>
        {data.exercise}
        <span>then and now</span>
      </h1>
      <VideoCompare now={data.now} earlier={data.earlier} />
    </>
  );
}
