// Once a day (vercel.json crons): custom forms (0088). Sends the next copy of forms set to repeat, and emails
// clients whose form is due today and still unanswered. Vercel sends "Authorization: Bearer $CRON_SECRET".
// ?dry=1 lists what would happen without changing or sending anything.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { runFormsJob } from "@/lib/forms-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set" }, { status: 500 });
  const r = await runFormsJob(db, new URL(req.url).searchParams.get("dry") === "1");
  return NextResponse.json(r, { status: "error" in r ? 500 : 200 });
}
