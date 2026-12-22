// Once a day (vercel.json crons): deletes leads (0096) and their notes LOST_MONTHS after they were marked lost,
// for every coach. Does nothing while LOST_MONTHS (lib/leads.ts) is null. Vercel sends "Authorization: Bearer $CRON_SECRET".
// ?dry=1 counts what would go without deleting anything.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { LOST_MONTHS, monthsBefore } from "@/lib/leads";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  if (LOST_MONTHS === null) return NextResponse.json({ off: true });
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set" }, { status: 500 });
  const before = monthsBefore(new Date().toISOString().slice(0, 10), LOST_MONTHS);
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const { count, error } = dry
    ? await db.from("leads").select("id", { count: "exact", head: true }).eq("stage", "lost").lte("stage_on", before)
    : await db.from("leads").delete({ count: "exact" }).eq("stage", "lost").lte("stage_on", before);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ dry, before, leads: count ?? 0 });
}
