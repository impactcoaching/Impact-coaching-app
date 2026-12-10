// Email copies of scheduled messages (SQL 0087). The database pings this after it sends anything with
// "Email it to them too" ticked, and the daily cron (vercel.json) sweeps up anything left over.
// It only ever sends emails that are already waiting, each once, so it needs no password.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { emailReady, sendEmail } from "@/lib/email";
import { makeBrand, type Brand, type BrandRow } from "@/lib/brand";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BRAND_COLS =
  "id, is_owner, slug, custom_domain, brand_name, brand_short, wordmark, accent, coach_first_name, coach_full_name, pronoun, contact_email, currency, country, logo_url, icon_dir";

async function run() {
  if (!emailReady()) return NextResponse.json({ skipped: "RESEND_API_KEY not set" });
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set" }, { status: 500 });
  const { data: rows, error } = await db.rpc("claim_scheduled_emails", { max_rows: 50 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const list = (rows ?? []) as { id: string; coach_id: string; client_id: string | null; body: string }[];
  const brands = new Map<string, Brand>();
  let sent = 0;
  for (const r of list) {
    let why: string | undefined;
    if (!r.client_id) why = "no client";
    else {
      if (!brands.has(r.coach_id)) {
        const { data: row } = await db.from("coaches").select(BRAND_COLS).eq("id", r.coach_id).maybeSingle();
        brands.set(r.coach_id, makeBrand((row as BrandRow | null) ?? null));
      }
      const b = brands.get(r.coach_id)!;
      const { data: u } = await db.auth.admin.getUserById(r.client_id);
      const to = u?.user?.email;
      if (!to) why = "no email address";
      else {
        const res = await sendEmail(to, `A message from ${b.COACH_NAME}`, `${r.body}\n\nReply in the app: https://${b.SITE_DOMAIN}/app/messages`, b);
        if (res.ok) sent++;
        else why = res.why ?? "send failed";
      }
    }
    await db
      .from("scheduled_sends")
      .update(why ? { email_status: "failed", email_error: why.slice(0, 300) } : { email_status: "sent", email_error: null })
      .eq("id", r.id);
    if (why) console.error("[scheduled-email]", r.id, why);
  }
  return NextResponse.json({ claimed: list.length, sent });
}

export const GET = run;
export const POST = run;
