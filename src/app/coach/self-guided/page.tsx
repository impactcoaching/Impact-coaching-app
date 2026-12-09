import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { SELF_GUIDED, SUB_LABEL, subscriptionOk } from "@/lib/self-guided";
import { INJURY_AREAS, SCREENING } from "@/lib/options";
import { approveSelfGuided, offerCoachingInstead } from "@/app/actions/coach";
import { acceptCoaching, declineCoaching } from "@/app/actions/upgrade";
import { PLANS } from "@/lib/trial";
import { getBrand } from "@/lib/brand-server";

type Row = {
  id: string;
  full_name: string | null;
  created_at: string;
  subscriptions: { status: string; past_due_since: string | null; current_period_end: string | null; cancel_at_period_end: boolean } | null;
  sg_plans: { goal: string; start_kcal: number | null; break_until: string | null } | null;
};
type Review = { client_id: string; created_at: string; outcome: string; lever: string | null; after: { kcal?: number; steps?: number; cardio?: number }; flag: string | null };

const GOAL: Record<string, string> = { fat_loss: "Fat loss", muscle: "Build muscle", maintain: "Fitter and healthier" };
type Hold = {
  client_id: string;
  reason: string;
  created_at: string;
  profiles: { full_name: string | null } | null;
};
type HoldIntake = { client_id: string; screening: Record<string, boolean> | null; screening_details: string | null; injury_areas: string[] | null; injuries: string | null };

const HOLD_NOTE: Record<string, string> = {
  approved: "Approved. They've had a message to add their card and start.",
  coaching: "Done. They're on your New sign-ups list as a coaching application.",
  needs_adam: "Their plans couldn't be given automatically, so they're still waiting. Give them a programme and nutrition plan yourself, then approve again.",
  sql: "This needs a quick database update first: run 0044_health_holds.sql in Supabase.",
  error: "Something went wrong. Please try again.",
};

type Ask = { client_id: string; plan: string; note: string | null; created_at: string; profiles: { full_name: string | null } | null };

const ASK_NOTE: Record<string, string> = {
  accepted: "Done. They're now one of your coaching clients and their £29 has stopped in Stripe. Send them your bank details as usual.",
  stripe: "They're now one of your coaching clients, but their Stripe subscription couldn't be stopped from here. Please cancel it in Stripe so they aren't charged again.",
  declined: "Closed. They carry on with self-guided.",
  sql: "This needs a quick database update first: run 0052_coaching_requests.sql in Supabase.",
  error: "Something went wrong. Please try again.",
};

const short = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Adam's view of the self-guided tier. Nothing here needs a reply: flags are for information only. */
export default async function SelfGuidedPage({ searchParams }: { searchParams: Promise<{ hold?: string; ask?: string }> }) {
  const { SITE_DOMAIN } = await getBrand();
  const { supabase } = await requireCoach();
  const { hold: holdNote, ask: askNote } = await searchParams;
  // Asked to join coaching (0052; nobody before that SQL).
  const asks = ((await supabase.from("coaching_requests").select("client_id, plan, note, created_at, profiles(full_name)").eq("status", "open").order("created_at")).data ?? []) as unknown as Ask[];
  // Waiting for Adam's OK (0044). Before that SQL there's no table, so nobody is listed.
  const holds = ((await supabase.from("sg_holds").select("client_id, reason, created_at, profiles(full_name)").order("created_at")).data ?? []) as unknown as Hold[];
  const holdIntake = holds.length
    ? (((await supabase.from("client_intake").select("client_id, screening, screening_details, injury_areas, injuries").in("client_id", holds.map((h) => h.client_id))).data ?? []) as HoldIntake[])
    : [];
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, created_at, subscriptions(status, past_due_since, current_period_end, cancel_at_period_end), sg_plans(goal, start_kcal, break_until)")
    .eq("role", "client")
    .eq("status", "self_guided")
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as Row[];
  const ids = rows.map((r) => r.id);
  const { data: reviews } = ids.length
    ? await supabase.from("sg_reviews").select("client_id, created_at, outcome, lever, after, flag").in("client_id", ids).order("created_at", { ascending: false }).limit(500)
    : { data: [] };
  // Their "Anything you'd like to change?" choices and notes (0045). Nothing here needs a reply.
  const { data: planChanges } = ids.length
    ? await supabase.from("sg_plan_changes").select("client_id, area, kind, summary, undone_at, created_at").in("client_id", ids).order("created_at", { ascending: false }).limit(300)
    : { data: [] };
  const changesFor = new Map<string, { area: string; kind: string; summary: string; undone_at: string | null; created_at: string }[]>();
  (planChanges ?? []).forEach((c) => changesFor.set(c.client_id as string, [...(changesFor.get(c.client_id as string) ?? []), c as never]));
  const latest = new Map<string, Review>();
  ((reviews ?? []) as Review[]).forEach((r) => latest.has(r.client_id) || latest.set(r.client_id, r));
  const paying = rows.filter((r) => subscriptionOk(r.subscriptions)).length;

  return (
    <>
      <span className="eyebrow">Self-guided</span>
      <h1>
        Self-guided<span>{paying} paying or on free days</span>
      </h1>
      <p className="muted small" style={{ margin: 0 }}>
        £{SELF_GUIDED.monthly} a month each. Their targets update by your rules every 2 weeks. Flags are for your information; nobody is waiting on a reply.
      </p>
      {holdNote && HOLD_NOTE[holdNote] ? <p className={`alert small${holdNote === "approved" || holdNote === "coaching" ? " ok" : ""}`}>{HOLD_NOTE[holdNote]}</p> : null}
      {askNote && ASK_NOTE[askNote] ? <p className={`alert small${askNote === "accepted" || askNote === "declined" ? " ok" : ""}`}>{ASK_NOTE[askNote]}</p> : null}
      {asks.length ? (
        <div className="card plan-main">
          <h2>Want coaching</h2>
          {asks.map((a) => (
            <div key={a.client_id} className="stack" style={{ gap: 6, padding: "10px 0", borderTop: "1px solid var(--line)" }}>
              <Link href={`/coach/clients/${a.client_id}`}>
                <b>{a.profiles?.full_name || "Self-guided client"}</b>
              </Link>
              <span className="muted small">
                {PLANS.find((p) => p.key === a.plan)?.name ?? a.plan} · asked {short(a.created_at)}
              </span>
              {a.note ? <span className="small">“{a.note}”</span> : null}
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <form action={acceptCoaching}>
                  <input type="hidden" name="id" value={a.client_id} />
                  <button className="btn primary small">Accept as a coaching client</button>
                </form>
                <form action={declineCoaching}>
                  <input type="hidden" name="id" value={a.client_id} />
                  <button className="btn small">Not right now</button>
                </form>
              </div>
              <span className="muted small">Accept stops their £{SELF_GUIDED.monthly} in Stripe straight away.</span>
            </div>
          ))}
        </div>
      ) : null}
      {holds.length ? (
        <div className="card">
          <h2>Waiting for your OK</h2>
          {holds.map((h) => {
            const i = holdIntake.find((x) => x.client_id === h.client_id);
            const yes = SCREENING.filter((q) => i?.screening?.[q.key]);
            const sore = INJURY_AREAS.filter((a) => i?.injury_areas?.includes(a.value)).map((a) => a.label);
            return (
              <div key={h.client_id} className="stack" style={{ gap: 6, padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                <Link href={`/coach/clients/${h.client_id}`}>
                  <b>{h.profiles?.full_name || "New sign-up"}</b>
                </Link>
                <span className="muted small">
                  {h.reason === "health" ? "Health answer" : "Plans couldn't be given automatically"} · {short(h.created_at)}
                </span>
                {yes.length ? (
                  <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                    {yes.map((q) => (
                      <li key={q.key}>{q.q}</li>
                    ))}
                  </ul>
                ) : null}
                {i?.screening_details ? <span className="small">“{i.screening_details}”</span> : null}
                {sore.length || i?.injuries ? <span className="small muted">Injuries: {[sore.join(", "), i?.injuries].filter(Boolean).join(" · ")}</span> : null}
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <form action={approveSelfGuided}>
                    <input type="hidden" name="id" value={h.client_id} />
                    <button className="btn primary small">Approve self-guided</button>
                  </form>
                  <form action={offerCoachingInstead}>
                    <input type="hidden" name="id" value={h.client_id} />
                    <button className="btn small">Offer coaching instead</button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No one yet. Share <b>{SITE_DOMAIN}/join?start=self</b> to sign people up.
          </p>
        </div>
      ) : (
        <div className="card">
          {rows.map((r) => {
            const rev = latest.get(r.id);
            const ok = subscriptionOk(r.subscriptions);
            return (
              <Link key={r.id} href={`/coach/clients/${r.id}`} className="convo">
                <span className="stack" style={{ gap: 2 }}>
                  <b>{r.full_name || "Self-guided client"}</b>
                  <span className="muted small">
                    {[GOAL[r.sg_plans?.goal ?? ""], `joined ${short(r.created_at)}`, rev ? `last review ${short(rev.created_at)}` : "no review yet"].filter(Boolean).join(" · ")}
                  </span>
                  {rev?.after?.kcal ? (
                    <span className="small num">
                      {rev.after.kcal.toLocaleString("en-GB")} kcal · {(rev.after.steps ?? 0).toLocaleString("en-GB")} steps · {rev.after.cardio ?? 0} min cardio
                    </span>
                  ) : null}
                  {rev?.flag ? <span className="small" style={{ color: "var(--warn)" }}>{rev.flag}</span> : null}
                  {r.sg_plans?.break_until ? <span className="small muted">Maintenance fortnight until {short(r.sg_plans.break_until)}</span> : null}
                  {(changesFor.get(r.id) ?? []).filter((c) => !c.undone_at).slice(0, 3).map((c, k) => (
                    <span key={k} className="small" style={c.kind === "note" ? { fontStyle: "italic" } : { color: "var(--muted)" }}>
                      {short(c.created_at)} · {c.kind === "note" ? `${c.area === "training" ? "Workouts" : "Nutrition"} note: “${c.summary}”` : c.summary}
                    </span>
                  ))}
                </span>
                <span className={`chip${ok ? "" : " pink"}`}>{SUB_LABEL[r.subscriptions?.status ?? "none"] ?? r.subscriptions?.status}</span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
