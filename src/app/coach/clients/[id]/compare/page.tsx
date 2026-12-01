import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { keepSetVideo } from "@/app/actions/training";
import { loadCompare } from "@/lib/set-videos-server";
import { VideoCompare } from "@/components/VideoCompare";

/** Adam's side-by-side form check: a set video next to an earlier one of the same exercise. */
export default async function ComparePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; log?: string }> }) {
  const { id } = await params;
  const { v, log } = await searchParams;
  if (!v) notFound();
  const { supabase } = await requireCoach();
  const { data: c } = await supabase.from("profiles").select("id, full_name, time_zone").eq("id", id).maybeSingle();
  if (!c) notFound();
  const data = await loadCompare(supabase, id, v, c.time_zone);
  if (!data) notFound();
  const back = `/coach/clients/${id}/training${log && /^[0-9a-f-]{36}$/i.test(log) ? `?log=${log}` : ""}`;
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Link href={back} className="small">
          ← {c.full_name || "Client"} · Training
        </Link>
      </div>
      <div>
        <span className="eyebrow">Compare form</span>
        <h1 style={{ marginTop: 2 }}>{data.exercise}</h1>
      </div>
      <VideoCompare now={data.now} earlier={data.earlier} keepAction={data.canKeep ? keepSetVideo : undefined} />
    </>
  );
}
