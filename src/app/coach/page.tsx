import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { loadCoachInbox } from "@/lib/messages-server";
import { clearOldSetVideos } from "@/lib/set-videos-server";
import { coachToday, loadOpenTasks } from "@/lib/tasks";
import { bucketOf } from "@/lib/tasks-shared";
import { TaskList } from "@/components/tasks/TaskList";
import { loadPaymentRows } from "@/lib/payments-server";
import { loadBusinessLimits, loadFeatures } from "@/lib/features-server";
import { Icon } from "@/components/Icons";
import { hasTwoStep } from "@/lib/mfa";
import { businessAddress, loadCoachBilling } from "@/lib/coach-billing-server";
import { cleanVideoUrl, setupSteps, type SetupStep } from "@/lib/onboarding";
import { SetupChecklist } from "@/components/SetupChecklist";

export default async function CoachDashboard() {
  const { supabase, profile, user } = await requireCoach();
  // In-person sessions logged this calendar month (0071; none before that SQL).
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  // Coach's own date (from a cookie, no database trip).
  const today = await coachToday(profile.time_zone);
  // Everything at once, so the Dashboard waits for one round of queries rather than a dozen in a row.
  const [
    { data: clients },
    { count: toReply },
    { total: unread },
    ,
    { count: support },
    f,
    holdRows,
    { count: wantCoaching },
    { count: vaultFolders },
    { count: sessionsMonth },
    { tasks },
    pay,
    billing,
    limits,
    news,
    { data: isAdmin },
    { count: newAnswers },
    openLeads,
  ] = await Promise.all([
    supabase.from("profiles").select("id, full_name, status, created_at, programmes(is_live)").eq("role", "client").order("created_at", { ascending: false }),
    supabase.from("checkins").select("id, profiles!checkins_client_id_fkey!inner(status)", { count: "exact", head: true }).is("replied_at", null).neq("profiles.status", "self_guided"),
    loadCoachInbox(supabase, user.id),
    // Tidy up set videos older than 8 weeks (Adam can Keep any he wants). Cheap when there's nothing to do.
    clearOldSetVideos(supabase, 20).catch(() => 0),
    // Support requests waiting for a reply (0049; none before that SQL).
    supabase.from("support_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
    loadFeatures(supabase),
    // Self-guided sign-ups waiting for Adam's OK after a health answer (0044; none before that SQL).
    supabase.from("sg_holds").select("client_id").then((r) => (r.data ?? []) as { client_id: string }[]),
    // Self-guided clients asking to join coaching (0052; none before that SQL).
    supabase.from("coaching_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
    // Vault folders (0065; none before that SQL).
    supabase.from("vault_folders").select("id", { count: "exact", head: true }),
    supabase.from("workout_logs").select("id", { count: "exact", head: true }).not("logged_by", "is", null).gte("started_at", monthStart),
    // Coach tasks (0064; none before that SQL).
    loadOpenTasks(supabase),
    // Coaching payments (0068; nothing before that SQL): failed or paused clients.
    loadPaymentRows(supabase, today),
    // This business's own plan (0080). The platform owner's business has none.
    loadCoachBilling(profile.coach_id),
    loadBusinessLimits(supabase),
    // Notes from the platform for every coach (0081; none before that SQL). Only live ones are readable.
    supabase
      .from("announcements")
      .select("id, body, link")
      .order("starts_at", { ascending: false })
      .limit(3)
      .then((r) => (r.data ?? []) as { id: string; body: string; link: string | null }[]),
    supabase.rpc("is_platform_admin"),
    // Form answers not read yet (0088; none before that SQL).
    supabase.from("form_sends").select("id", { count: "exact", head: true }).eq("status", "done").is("seen_at", null),
    // Leads being followed up (0096; none before that SQL). Won and lost have no next date.
    supabase.from("leads").select("next_on").not("next_on", "is", null).then((r) => (r.data ?? []) as { next_on: string }[]),
  ]);
  const leadsDue = openLeads.filter((l) => l.next_on <= today).length;
  const billed = !!billing && !billing.is_owner;
  // New coaches: the "Get set up" list (0082) until they've done it all or hidden it.
  let setup: { steps: SetupStep[]; joinLink: string | null } | null = null;
  if (billed && profile.coach_id) {
    const [{ data: biz }, { data: video }, address] = await Promise.all([
      supabase
        .from("coaches")
        .select("setup, accent, logo_url, icon_dir")
        .eq("id", profile.coach_id)
        .maybeSingle<{ setup: Record<string, string> | null; accent: string | null; logo_url: string | null; icon_dir: string | null }>(),
      supabase.from("platform_settings").select("value").eq("key", "welcome_video").maybeSingle<{ value: string | null }>(),
      businessAddress(profile.coach_id),
    ]);
    const ticks = biz?.setup ?? {};
    const steps = setupSteps({
      twoStep: hasTwoStep(user),
      branded: !!(biz?.accent || biz?.logo_url || biz?.icon_dir),
      hasClient: (clients ?? []).length > 0,
      videoUrl: cleanVideoUrl(video?.value),
      ticks,
    });
    // Before 0082 is run there's no setup column: show nothing rather than a list that can't save.
    if (biz && "setup" in biz && !ticks.hidden && steps.some((x) => !x.done)) setup = { steps, joinLink: address ? `${address}/join` : null };
  }
  const list = clients ?? [];
  const pending = list.filter((c) => c.status === "pending");
  const active = list.filter((c) => c.status === "active");
  const trials = list.filter((c) => c.status === "trial");
  const selfGuided = list.filter((c) => c.status === "self_guided");
  const held = new Set(holdRows.map((h) => h.client_id));
  const signups = [...pending, ...trials.filter((c) => held.has(c.id))];
  const needWorkouts = trials.filter((c) => !(c.programmes as { is_live: boolean }[] | null)?.some((p) => p.is_live));
  const first = (profile.full_name ?? "").split(" ")[0] || "Coach";
  // Overdue and today's tasks on the Dashboard.
  const dueNow = (f.tasks ? tasks : []).filter((t) => ["overdue", "today"].includes(bucketOf(t, today)));
  const late = dueNow.filter((t) => bucketOf(t, today) === "overdue").length;
  const payLook = pay.rows.filter((r) => r.state.state === "failing" || r.state.state === "blocked").length;
  const payIn = pay.rows.filter((r) => r.state.state !== "none").length;
  return (
    <>
      <span className="eyebrow">Dashboard</span>
      <h1>
        Morning {first}
        <span>here&apos;s today</span>
      </h1>
      {setup ? <SetupChecklist steps={setup.steps} joinLink={setup.joinLink} /> : null}
      {!hasTwoStep(user) && !setup ? (
        <p className="alert" style={{ margin: 0 }}>
          Protect your clients&apos; data: <Link href="/coach/settings#two-step">turn on two-step sign-in</Link>.
        </p>
      ) : null}
      {news.map((a) => (
        <div key={a.id} className="card" style={{ borderColor: "rgba(var(--pink-rgb), 0.5)" }}>
          <span>{a.body}</span>
          {a.link ? (
            <>
              {" "}
              {a.link.startsWith("/") ? (
                <Link href={a.link} className="small">
                  More ›
                </Link>
              ) : (
                <a href={a.link} target="_blank" rel="noreferrer" className="small">
                  More ›
                </a>
              )}
            </>
          ) : null}
        </div>
      ))}
      {dueNow.length ? (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>To do today</h2>
            <Link href="/coach/tasks" className="small">
              All tasks
            </Link>
          </div>
          <TaskList tasks={dueNow} today={today} back="/coach" />
        </div>
      ) : null}
      <div className="grid2">
        <Link href="/coach/clients" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Active clients</span>
          <h2 className="num" style={{ fontSize: 44 }}>
            {active.length}
            <span className="muted small" style={{ fontFamily: "var(--body)", textTransform: "none", marginLeft: 8 }}>
              of {limits.cap ?? 50} places
            </span>
          </h2>
        </Link>
        <Link href="/coach/clients" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">New sign-ups to review</span>
          <h2 className="num" style={{ fontSize: 44 }}>{pending.length}</h2>
        </Link>
        {f.leads ? (
          <Link href="/coach/leads" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
            <span className="eyebrow">Leads</span>
            <h2 className="num" style={{ fontSize: 44 }}>{openLeads.length}</h2>
            {leadsDue ? (
              <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
                {leadsDue} to follow up today
              </span>
            ) : null}
          </Link>
        ) : null}
        <Link href="/coach/trials" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Free trials</span>
          <h2 className="num" style={{ fontSize: 44 }}>{trials.length}</h2>
        </Link>
        <Link href="/coach/self-guided" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Self-guided</span>
          <h2 className="num" style={{ fontSize: 44 }}>{selfGuided.length}</h2>
          {wantCoaching ? (
            <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
              {wantCoaching} want{wantCoaching === 1 ? "s" : ""} coaching
            </span>
          ) : null}
        </Link>
        <Link href="/coach/checkins" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Check-ins to reply to</span>
          <h2 className="num" style={{ fontSize: 44 }}>{toReply ?? 0}</h2>
        </Link>
        <Link href="/coach/messages" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Unread messages</span>
          <h2 className="num" style={{ fontSize: 44 }}>{unread ?? 0}</h2>
        </Link>
        {f.tasks ? (
        <Link href="/coach/tasks" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Tasks</span>
          <h2 className="num" style={{ fontSize: 44 }}>{tasks.length}</h2>
          {late ? (
            <span className="small" style={{ color: "var(--warn)", fontWeight: 600 }}>
              {late} overdue
            </span>
          ) : dueNow.length ? (
            <span className="small" style={{ color: "var(--pink-hi)", fontWeight: 600 }}>
              {dueNow.length} due today
            </span>
          ) : null}
        </Link>
        ) : null}
        {pay.ready && !billed ? (
          <Link href="/coach/payments" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
            <span className="eyebrow">Payments</span>
            <h2 className="num" style={{ fontSize: 44 }}>{payIn}</h2>
            {payLook ? (
              <span className="small" style={{ color: "var(--warn)", fontWeight: 600 }}>
                {payLook} to look at
              </span>
            ) : null}
          </Link>
        ) : null}
        <Link href="/coach/support" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">Support requests</span>
          <h2 className="num" style={{ fontSize: 44 }}>{support ?? 0}</h2>
        </Link>
        {f.sessions ? (
          <Link href="/coach/sessions" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
            <span className="eyebrow">Sessions this month</span>
            <h2 className="num" style={{ fontSize: 44 }}>{sessionsMonth ?? 0}</h2>
          </Link>
        ) : null}
        <Link href="/coach/forms" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
          <span className="eyebrow">New form answers</span>
          <h2 className="num" style={{ fontSize: 44 }}>{newAnswers ?? 0}</h2>
        </Link>
        {f.vault ? (
          <Link href="/coach/vault" className="card" style={{ textDecoration: "none", color: "var(--fg)" }}>
            <span className="eyebrow">Vault folders</span>
            <h2 className="num" style={{ fontSize: 44 }}>{vaultFolders ?? 0}</h2>
          </Link>
        ) : null}
      </div>
      {needWorkouts.length ? (
        <div className="card">
          <h2>New trials: write their workouts</h2>
          {needWorkouts.map((c) => (
            <Link key={c.id} href={`/coach/clients/${c.id}/training`} className="row" style={{ justifyContent: "space-between", textDecoration: "none", color: "var(--fg)" }}>
              <b>{c.full_name || "New trial"}</b>
              <span className="chip pink">Write workouts</span>
            </Link>
          ))}
        </div>
      ) : null}
      {signups.length ? (
        <div className="card">
          <h2>New sign-ups</h2>
          {signups.map((c) => (
            <Link key={c.id} href={held.has(c.id) ? "/coach/self-guided" : `/coach/clients/${c.id}`} className="row" style={{ justifyContent: "space-between", textDecoration: "none", color: "var(--fg)" }}>
              <b>{c.full_name || "New client"}</b>
              <span className="chip pink">{held.has(c.id) ? "Self-guided: needs your OK" : "Review answers"}</span>
            </Link>
          ))}
        </div>
      ) : null}
      <Link href="/coach/settings" className="shop-link">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 18, height: 18, display: "inline-flex" }}>{Icon.settings}</span>
          Settings · turn features on and off
        </span>
        <span>›</span>
      </Link>
      {billed ? (
        <Link href="/coach/billing" className="shop-link">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 18, height: 18, display: "inline-flex" }}>{Icon.card}</span>
            Billing · your plan and card
          </span>
          <span>›</span>
        </Link>
      ) : null}
      {isAdmin === true ? (
        <Link href="/coach/admin" className="shop-link">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 18, height: 18, display: "inline-flex" }}>{Icon.shield}</span>
            Admin · your coaches
          </span>
          <span>›</span>
        </Link>
      ) : null}
      <Link href="/coach/help" className="shop-link">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 18, height: 18, display: "inline-flex" }}>{Icon.guide}</span>
          Help · how everything works
        </span>
        <span>›</span>
      </Link>
    </>
  );
}
