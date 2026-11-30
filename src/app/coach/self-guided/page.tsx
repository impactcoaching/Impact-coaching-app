import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { SELF_GUIDED, SUB_LABEL, subscriptionOk } from "@/lib/self-guided";

type Row = {
  id: string;
  full_name: string | null;
  created_at: string;
  subscriptions: { status: string; past_due_since: string | null; current_period_end: string | null; cancel_at_period_end: boolean } | null;
  sg_plans: { goal: string; start_kcal: number | null; break_until: string | null } | null;
};
type Review = { client_id: string; created_at: string; outcome: string; lever: string | null; after: { kcal?: number; steps?: number; cardio?: number }; flag: string | null };

const GOAL: Record<string, string> = { fat_loss: "Fat loss", muscle: "Build muscle", maintain: "Fitter and healthier" };
const short = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Adam's view of the self-guided tier. Nothing here needs a reply: flags are for information only. */
export default async function SelfGuidedPage() {
  const { supabase } = await requireCoach();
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
      {rows.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No one yet. Share <b>impactcoachingapp.com/join?start=self</b> to sign people up.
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
