import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { dayTypeLabel, todayIn } from "@/lib/nutrition";
import { followOwnDay } from "@/app/actions/own-plans";
import { ownDaysOn } from "@/lib/own-days";
import { getBrand } from "@/lib/brand-server";

type Day = { id: string; name: string; week: number | null; kcal: number | null; protein_g: number | null; position: number; client_made?: boolean; based_on?: string | null };

/** A client's own meal days. Adam (or his rules, for self-guided) sets the targets; they choose the food. */
export default async function MyDaysPage({ searchParams }: { searchParams: Promise<{ saved?: string; removed?: string }> }) {
  const { COACH_NAME, HE } = await getBrand();
  const { supabase, user, profile } = await requireClientView();
  if (!(await ownDaysOn(supabase, profile))) redirect("/app/food");
  const selfGuided = profile.status === "self_guided";
  const sp = await searchParams;
  const today = todayIn(profile.time_zone);
  const { data: plan } = await supabase.from("nutrition_plans").select("id").eq("client_id", user.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const [{ data: dayRows }, { data: todayRow }] = await Promise.all([
    plan ? supabase.from("day_types").select("*").eq("plan_id", plan.id).order("position") : Promise.resolve({ data: [] }),
    supabase.from("nutrition_days").select("day_type_id").eq("client_id", user.id).eq("log_date", today).maybeSingle(),
  ]);
  const days = (dayRows ?? []) as Day[];
  const mine = days.filter((d) => d.client_made);
  const adams = days.filter((d) => !d.client_made);
  const byId = new Map(days.map((d) => [d.id, d]));
  const n = (v: number | null) => (v == null ? "–" : v.toLocaleString("en-GB"));

  return (
    <>
      <Link href="/app/food" className="small" style={{ textDecoration: "none" }}>
        ‹ Food
      </Link>
      <span className="eyebrow">Food</span>
      <h1>
        My own days<span>{selfGuided ? "your food, your targets" : `your food, ${COACH_NAME}'s targets`}</span>
      </h1>
      {sp.saved ? <p className="alert ok">{sp.saved} is saved. Pick it for any day below or in your diary.</p> : null}
      {sp.removed ? <p className="alert ok">That day has been deleted.</p> : null}
      {!plan ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Your targets aren&apos;t set yet. Once they are, you can build your own days here.
          </p>
        </div>
      ) : (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            {selfGuided
              ? `Your calories and protein are set by ${COACH_NAME}'s rules every 2 weeks. When they change, your own days change with them: carb and fat foods go up or down a little, protein foods stay put.`
              : `${COACH_NAME} sets your calories and macros. When ${HE} changes them, your own days change with them: carb and fat foods go up or down a little, protein foods stay put.`}
          </p>
          <section className="card stack" style={{ gap: 10 }}>
            <span className="eyebrow">Your days</span>
            {mine.length ? (
              mine.map((d) => {
                const base = d.based_on ? byId.get(d.based_on) : null;
                return (
                  <div key={d.id} className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <Link href={`/app/food/days/${d.id}`} style={{ color: "var(--fg)", textDecoration: "none", minWidth: 0 }}>
                      <b>{d.name}</b>
                      <span className="muted small num" style={{ display: "block" }}>
                        {n(d.kcal)} kcal · {n(d.protein_g)}g protein{base ? ` · targets from ${dayTypeLabel(base)}` : ""} · Edit
                      </span>
                    </Link>
                    {todayRow?.day_type_id === d.id ? (
                      <span className="chip pink">Today</span>
                    ) : (
                      <form action={followOwnDay}>
                        <input type="hidden" name="day_id" value={d.id} />
                        <input type="hidden" name="date" value={today} />
                        <button className="btn small">Use today</button>
                      </form>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                No days of your own yet. Build one from scratch, or copy one of {COACH_NAME}&apos;s and swap in the foods you like.
              </p>
            )}
            <Link href="/app/food/days/new" className="btn primary">
              + Build a day
            </Link>
          </section>
          {adams.length ? (
            <section className="card stack" style={{ gap: 8 }}>
              <span className="eyebrow">{COACH_NAME}&apos;s days · copy and edit</span>
              {adams.map((d) => (
                <div key={d.id} className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                  <span>
                    <b>{dayTypeLabel(d)}</b>
                    <span className="muted small num" style={{ display: "block" }}>
                      {n(d.kcal)} kcal · {n(d.protein_g)}g protein
                    </span>
                  </span>
                  <Link href={`/app/food/days/new?from=${d.id}`} className="btn small">
                    Copy and edit
                  </Link>
                </div>
              ))}
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
