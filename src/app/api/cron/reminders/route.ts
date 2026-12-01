// Once a day (vercel.json crons): self-guided reminder emails. Vercel sends "Authorization: Bearer $CRON_SECRET".
// ?dry=1 lists what would be sent without sending anything.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { checkinDueDate, dateIn, subscriptionOk } from "@/lib/self-guided";
import { pickReminder } from "@/lib/reminders";
import { addDays, todayIn } from "@/lib/nutrition";
import { emailReady, sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set" }, { status: 500 });
  if (!dry && !emailReady()) return NextResponse.json({ skipped: "RESEND_API_KEY not set, so no emails sent" });

  const { data: people, error } = await db.from("profiles").select("id, full_name, time_zone").eq("status", "self_guided");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const ids = (people ?? []).map((p) => p.id as string);
  if (!ids.length) return NextResponse.json({ sent: [] });

  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const [plans, subs, reviews, checkins, weights, sent] = await Promise.all([
    db.from("sg_plans").select("client_id, started_at, reminder_emails").in("client_id", ids),
    db.from("subscriptions").select("client_id, status, past_due_since").in("client_id", ids),
    db.from("sg_reviews").select("client_id, created_at").in("client_id", ids).order("created_at", { ascending: false }),
    db.from("checkins").select("client_id, created_at").in("client_id", ids).gte("created_at", since).order("created_at", { ascending: false }),
    db.from("weight_logs").select("client_id, log_date").in("client_id", ids).gte("log_date", since.slice(0, 10)).order("log_date", { ascending: false }),
    db.from("sg_reminders").select("client_id, kind, for_date").in("client_id", ids).gte("for_date", addDays(since.slice(0, 10), -30)),
  ]);
  if (plans.error) return NextResponse.json({ error: `sg_plans: ${plans.error.message} (has 0048_reminders.sql been run?)` }, { status: 500 });
  if (sent.error) return NextResponse.json({ error: `sg_reminders: ${sent.error.message} (has 0048_reminders.sql been run?)` }, { status: 500 });

  // Latest per client (rows come newest first).
  const latest = <T extends { client_id: string }>(rows: T[] | null) => {
    const m = new Map<string, T>();
    for (const r of rows ?? []) if (!m.has(r.client_id)) m.set(r.client_id, r);
    return m;
  };
  const plan = new Map((plans.data ?? []).map((p) => [p.client_id as string, p]));
  const sub = new Map((subs.data ?? []).map((s) => [s.client_id as string, s]));
  const review = latest(reviews.data as { client_id: string; created_at: string }[]);
  const checkin = latest(checkins.data as { client_id: string; created_at: string }[]);
  const weigh = latest(weights.data as { client_id: string; log_date: string }[]);
  const done = new Map<string, Set<string>>();
  for (const r of sent.data ?? []) {
    const s = done.get(r.client_id as string) ?? new Set<string>();
    s.add(`${r.kind}:${r.for_date}`);
    done.set(r.client_id as string, s);
  }

  const site = siteUrl().replace(/\/$/, "");
  const out: { client: string; kind: string; ok: boolean; why?: string }[] = [];
  for (const p of people ?? []) {
    const id = p.id as string;
    const pl = plan.get(id);
    if (!pl?.started_at || pl.reminder_emails === false) continue;
    if (!subscriptionOk(sub.get(id) as { status: string; past_due_since: string | null } | undefined)) continue;
    const tz = p.time_zone as string | null;
    const today = todayIn(tz);
    const { due, week1 } = checkinDueDate(pl.started_at as string, review.get(id)?.created_at ?? null, checkin.get(id)?.created_at ?? null, tz);
    const r = pickReminder({
      first: ((p.full_name as string | null) ?? "").split(" ")[0] || "there",
      site,
      today,
      startDate: dateIn(+new Date(pl.started_at as string), tz),
      due,
      week1,
      lastWeighIn: weigh.get(id)?.log_date ?? null,
      sent: done.get(id) ?? new Set(),
    });
    if (!r) continue;
    if (dry) {
      out.push({ client: id, kind: r.kind, ok: true, why: r.subject });
      continue;
    }
    const { data: u } = await db.auth.admin.getUserById(id);
    const to = u?.user?.email;
    if (!to) {
      out.push({ client: id, kind: r.kind, ok: false, why: "no email" });
      continue;
    }
    const res = await sendEmail(to, r.subject, r.text);
    if (res.ok) await db.from("sg_reminders").insert({ client_id: id, kind: r.kind, for_date: r.forDate });
    else console.error("[reminders]", id, res.why);
    out.push({ client: id, kind: r.kind, ok: res.ok, why: res.why });
  }
  return NextResponse.json({ dry, sent: out });
}
