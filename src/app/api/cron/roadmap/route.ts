// Once a day (vercel.json crons): roadmap phases that have started put their plans live (0066).
// Home and the coach pages do the same when opened; this catches clients who don't open the app that day.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { addDays } from "@/lib/nutrition";
import { applyRoadmap } from "@/lib/roadmap-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set" }, { status: 500 });
  // Anything due by tomorrow in UTC covers every time zone; applyRoadmap checks the client's own date.
  const { data, error } = await db
    .from("roadmap_phases")
    .select("client_id")
    .is("switched_at", null)
    .eq("auto_switch", true)
    .lte("starts_on", addDays(new Date().toISOString().slice(0, 10), 1));
  if (error) return NextResponse.json({ error: `roadmap_phases: ${error.message} (has 0066_roadmaps.sql been run?)` }, { status: 500 });
  const ids = [...new Set((data ?? []).map((r) => r.client_id as string))];
  if (!ids.length) return NextResponse.json({ switched: [] });
  const { data: people } = await db.from("profiles").select("id, time_zone, status").in("id", ids);
  const switched: string[] = [];
  for (const p of people ?? []) {
    if (p.status === "ended" || p.status === "pending" || p.status === "signing_up") continue;
    if (await applyRoadmap(p.id as string, p.time_zone as string | null, db)) switched.push(p.id as string);
  }
  return NextResponse.json({ switched });
}
