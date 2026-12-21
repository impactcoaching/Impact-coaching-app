import Link from "next/link";
import { dayList } from "@/lib/training-days";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { StatusControl } from "@/components/StatusControl";
import { ManageClient } from "@/components/ManageClient";
import { ClientSignIn } from "@/components/ClientSignIn";
import { NewInviteLink } from "@/components/NewInviteLink";
import { adminClient } from "@/lib/supabase/admin";
import { PdfDownload } from "@/components/PdfDownload";
import { viewAsClient } from "@/app/actions/modes";
import { Fold } from "@/components/Fold";
import { Glance } from "./Glance";
import { PaymentFold } from "./PaymentFold";
import { cardPaymentsOn } from "@/lib/coach-billing-server";
import { SessionsFold } from "./SessionsFold";
import { TAKEAWAYS } from "@/lib/consult";
import { ClientFeatureSwitches } from "@/components/FeatureSwitches";
import { loadClientFeatureMap, loadCoachFeatures, loadFeatures } from "@/lib/features-server";
import { addTask } from "@/app/actions/tasks";
import { coachToday, loadOpenTasks } from "@/lib/tasks";
import { dueLabel } from "@/lib/tasks-shared";
import { TaskForm } from "@/components/tasks/TaskForm";
import { TaskList } from "@/components/tasks/TaskList";
import type { Profile } from "@/lib/auth";
import { applyRoadmap, loadRoadmap } from "@/lib/roadmap-server";
import { fmtDay, fmtWeekday } from "@/lib/roadmap";
import { todayIn } from "@/lib/nutrition";
import { ALLERGIES, COUNTRIES, EATS, EQUIPMENT, EXPERIENCE, FOCUS_AREAS, GOALS, INJURY_AREAS, NUTRITION_STYLES, SCREENING, type EquipmentKey } from "@/lib/options";
import { withCoach } from "@/lib/brand";

const label = <T extends { value: string; label: string }>(list: readonly T[], v: string | null) => list.find((x) => x.value === v)?.label ?? v ?? "–";
const fmtDate = (d: string | null) => (d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "–");
const age = (dob: string | null) => {
  if (!dob) return null;
  const b = new Date(dob + "T12:00:00"),
    n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
};

const CONSENT_LABEL: Record<string, string> = {
  privacy_policy: "Privacy policy",
  health_data: "Use of health details",
  progress_photos: "Progress photos stored",
  marketing_photos: "Asked before marketing use",
  cycle_data: "Cycle tracking",
  marketing_contact: "Contact after the trial",
};

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pay?: string; sess?: string }> }) {
  const { id } = await params;
  const { pay: payNote, sess: sessNote } = await searchParams;
  const { supabase, profile } = await requireCoach();
  // Speed: the client and everything about them in one go. The id is checked against a real client before anything shows.
  const today = await coachToday(profile.time_zone);
  const [{ data: c }, { data: intake }, { data: gyms }, { data: consents }, { tasks, ready: tasksReady }, fs, authUser, consult] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", id).eq("role", "client").maybeSingle(),
    supabase.from("client_intake").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("gyms").select("*, custom_equipment(*)").eq("client_id", id).order("is_main", { ascending: false }),
    supabase.from("consents").select("kind, granted, created_at").eq("client_id", id).order("created_at", { ascending: false }),
    loadOpenTasks(supabase, id),
    // Feature switches (0075): everyone's, and this client's differences.
    Promise.all([loadCoachFeatures(supabase), loadFeatures(supabase), loadClientFeatureMap(supabase, id)]).then(([r, everyone, mine]) => ({ ready: r.ready, everyone, mine })),
    // Their sign-in record: where they found us (Instagram bio link) and, for an invite, whether it's been used.
    adminClient()?.auth.admin.getUserById(id).then((r) => r.data?.user ?? null, () => null) ?? Promise.resolve(null),
    // The consult (0095), coach only. Before that SQL: none.
    supabase.from("client_consults").select("answers").eq("client_id", id).maybeSingle().then((r) => (r.error ? undefined : ((r.data?.answers ?? null) as Record<string, string | number> | null))),
  ]);
  if (!c) notFound();
  // Latest answer per consent kind
  const latest = new Map<string, { granted: boolean; created_at: string }>();
  for (const r of consents ?? []) if (!latest.has(r.kind)) latest.set(r.kind, r);
  // A client Adam added who hasn't finished signing up can be sent a fresh link.
  let invite: { started: boolean } | null = null;
  if (c.status === "signing_up") {
    const meta = authUser?.app_metadata;
    if (meta?.added_by_coach) invite = { started: Boolean(meta.invite_used_at) };
  }
  const yes = intake ? SCREENING.filter((s) => (intake.screening as Record<string, boolean>)[s.key]) : [];

  const live = c.status !== "signing_up" && c.status !== "pending";
  const compLine = intake?.competes ? [intake.federation, intake.division, intake.comp_phase === "offseason" ? "off-season" : intake.comp_phase === "prep" ? "in prep" : null].filter(Boolean).join(" · ") : "";
  const ageN = intake ? age(intake.date_of_birth) : null;
  const main = (gyms ?? [])[0];
  const missing = (g: { equipment: string[] }) => (Object.keys(EQUIPMENT) as EquipmentKey[]).filter((k) => !g.equipment.includes(k));
  const nextTask = tasks.find((t) => t.due_on);
  // Roadmap (0066): a phase that has started switches its plans over, then a one-line summary.
  if (live) await applyRoadmap(c.id, c.time_zone);
  const rm = live ? await loadRoadmap(supabase, c.id, todayIn(c.time_zone)) : null;
  const rmNow = rm?.spans.find((p) => p.state === "now") ?? null;
  const rmNext = rm?.spans.find((p) => p.state === "next") ?? null;
  const rmMs = rm?.milestones.find((m) => !m.done_at) ?? null;
  const consentYes = Object.keys(CONSENT_LABEL).filter((k) => latest.get(k)?.granted).length;

  return (
    <div className="ov" style={{ display: "contents" }}>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <div className="ov-top">
        <div className="stack" style={{ gap: 6, minWidth: 0 }}>
          <span className="eyebrow">
            {intake ? compLine || label(GOALS, intake.goal) : "Still signing up"}
            {authUser?.user_metadata?.source === "instagram" ? " · via Instagram" : ""}
          </span>
          <h1>{c.full_name || "No name yet"}</h1>
          {authUser?.email ? (
            <span className="muted small" style={{ overflowWrap: "anywhere" }}>
              Signs in with {authUser.email}
            </span>
          ) : null}
        </div>
        <div className="ov-acts">
          {c.status !== "signing_up" ? <PdfDownload href={`/api/pdf?client=${c.id}&kind=full`} label="Download full plan" title="Full plan" /> : null}
          {intake ? (
            <Link href={`/coach/clients/${c.id}/repick`} className="btn small">
              Re-pick plan
            </Link>
          ) : null}
          {c.status !== "signing_up" ? (
            <form action={viewAsClient} data-leaves-coach>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn small">View as client</button>
            </form>
          ) : null}
          {["active", "trial", "paused", "self_guided"].includes(c.status) ? (
            <form action={viewAsClient} data-leaves-coach>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="to" value="train" />
              <button className="btn small">Log a workout</button>
            </form>
          ) : null}
          <StatusControl key={c.status} id={c.id} status={c.status} />
        </div>
      </div>

      <ClientTabs id={c.id} active="overview" />
      {invite ? <NewInviteLink id={c.id} name={c.full_name ?? ""} started={invite.started} /> : null}
      {consult !== undefined ? (
        <Fold
          id="ov-consult"
          title="Consult"
          open={TAKEAWAYS.some((q) => consult?.[q.id])}
          sum={consult && Object.keys(consult).length ? (typeof consult.why === "string" ? consult.why : "Notes saved") : "No consult notes yet"}
        >
          {TAKEAWAYS.some((q) => consult?.[q.id]) ? (
            <dl className="facts">
              {TAKEAWAYS.filter((q) => consult?.[q.id]).map((q) => (
                <div key={q.id} style={{ display: "contents" }}>
                  <dt>{q.q}</dt>
                  <dd style={{ whiteSpace: "pre-line" }}>{String(consult![q.id])}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <Link href={`/coach/clients/${c.id}/consult`} className="small">
            {consult && Object.keys(consult).length ? "Open the full consult ›" : "Add consult notes ›"}
          </Link>
        </Fold>
      ) : null}
      <SessionsFold supabase={supabase} clientId={c.id} coachId={profile.coach_id} timeZone={profile.time_zone} note={sessNote} />
      {tasksReady && c.status !== "signing_up" ? (
        <Fold id="ov-tasks" title="Your tasks" open={tasks.length > 0} sum={tasks.length ? `${tasks.length} open${nextTask ? (nextTask.due_on! < today ? " · overdue" : ` · next ${/^(Today|Tomorrow)$/.test(dueLabel(nextTask.due_on, today)) ? dueLabel(nextTask.due_on, today).toLowerCase() : dueLabel(nextTask.due_on, today)}`) : ""}` : "none"}>
          <TaskList tasks={tasks} today={today} back={`/coach/clients/${c.id}`} showClient={false} />
          <TaskForm action={addTask} back={`/coach/clients/${c.id}`} today={today} clientId={c.id} />
        </Fold>
      ) : null}
      {fs.ready && c.status !== "signing_up" ? (
        <Fold id="ov-features" title="Features" sum={Object.keys(fs.mine).length ? `${Object.keys(fs.mine).length} different from everyone` : "Same as everyone"}>
          <ClientFeatureSwitches clientId={c.id} everyone={fs.everyone} initial={fs.mine} />
        </Fold>
      ) : null}
      {(c.status === "active" || c.status === "paused") && (await cardPaymentsOn(profile.coach_id)) ? <PaymentFold supabase={supabase} clientId={c.id} timeZone={c.time_zone} note={payNote} /> : null}
      {rm?.ready && (rm.on || rm.spans.length) ? (
        <Fold id="ov-roadmap" title="Roadmap" open sum={[rmNow ? `${rmNow.name} · wk ${rmNow.week}${rmNow.weeks ? ` of ${rmNow.weeks}` : ""}` : rmNext ? `${rmNext.name} from ${fmtDay(rmNext.starts_on)}` : "No phases", rm.on ? null : "hidden"].filter(Boolean).join(" · ")}>
          <dl className="facts">
            {rmNext ? (
              <>
                <dt>Next</dt>
                <dd>
                  {rmNext.name} from {fmtWeekday(rmNext.starts_on)}
                </dd>
              </>
            ) : null}
            {rmMs ? (
              <>
                <dt>Next milestone</dt>
                <dd>
                  {rmMs.title}
                  {rmMs.due_on ? <span className="muted"> · {fmtDay(rmMs.due_on)}</span> : null}
                </dd>
              </>
            ) : null}
            <dt>Client sees it</dt>
            <dd>{rm.on ? "Yes" : "No"}</dd>
          </dl>
          <Link href={`/coach/clients/${c.id}/roadmap`} className="small">
            Open roadmap ›
          </Link>
        </Fold>
      ) : null}
      {!intake ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            This person has made an account but hasn&apos;t finished the sign-up form yet.
          </p>
        </div>
      ) : (
        <>
          {live ? <Glance supabase={supabase} client={c as Profile} /> : null}

          <span className="eyebrow ov-sec">Details</span>
          <div className="ov-grid">
            {yes.length || intake.injury_areas?.length ? (
              <Fold id="ov-health" title="Health check" tone="warn" open={!live && yes.length > 0} sum={yes.length ? `${yes.length} yes ${yes.length === 1 ? "answer" : "answers"}` : "sore areas"}>
                {yes.length ? (
                  <>
                    <p className="small" style={{ margin: 0 }}>
                      Consider asking them to check with their GP before starting.
                    </p>
                    <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                      {yes.map((s) => (
                        <li key={s.key}>{s.q}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {intake.screening_details ? <p className="small" style={{ margin: 0 }}>“{intake.screening_details}”</p> : null}
                {intake.fit_to_train_at ? <p className="small muted" style={{ margin: 0 }}>Ticked &quot;I&apos;m fit to train&quot; on {new Date(intake.fit_to_train_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.</p> : null}
                {intake.injury_areas?.length ? (
                  <p className="small muted" style={{ margin: 0 }}>
                    Sore areas: {INJURY_AREAS.filter((a) => (intake.injury_areas as string[]).includes(a.value)).map((a) => a.label).join(", ")}. Auto-given programmes swap these out.
                  </p>
                ) : null}
              </Fold>
            ) : null}
            <Fold id="ov-about" title="About" open={!live} sum={[intake.sex === "female" ? "Female" : intake.sex === "male" ? "Male" : null, ageN, c.country].filter((x) => x != null && x !== "").join(" · ")}>
              <dl className="facts">
                <dt>Sex</dt>
                <dd>{intake.sex === "female" ? "Female" : intake.sex === "male" ? "Male" : "–"}</dd>
                <dt>Age</dt>
                <dd>{ageN ?? "–"}</dd>
                <dt>Lives in</dt>
                <dd>
                  {label(COUNTRIES, c.country)}
                  {c.time_zone ? <span className="muted"> · {c.time_zone}</span> : null}
                </dd>
                <dt>Mobile</dt>
                <dd>{intake.phone ?? "–"}</dd>
                <dt>Sign-in email</dt>
                <dd style={{ overflowWrap: "anywhere" }}>{authUser?.email ?? "–"}</dd>
                <dt>Height</dt>
                <dd>{intake.height_cm ? `${intake.height_cm} cm` : "–"}</dd>
                <dt>Starting weight</dt>
                <dd>{intake.start_weight_kg ? `${intake.start_weight_kg} kg` : "–"}</dd>
              </dl>
            </Fold>
            <Fold id="ov-goal" title="Goal" open={!live} sum={[intake.competes ? intake.division || "Competes" : label(GOALS, intake.goal), intake.goal_date ? fmtDate(intake.goal_date) : null].filter(Boolean).join(" · ")}>
              <dl className="facts">
                <dt>Goal</dt>
                <dd>{label(GOALS, intake.goal)}</dd>
                {intake.focus_areas?.length ? (
                  <>
                    <dt>Areas to work on</dt>
                    <dd>{(intake.focus_areas as string[]).map((v) => label(FOCUS_AREAS, v)).join(", ")}</dd>
                  </>
                ) : intake.focus ? (
                  <>
                    <dt>Area to bring up</dt>
                    <dd>{intake.focus}</dd>
                  </>
                ) : null}
                <dt>In their words</dt>
                <dd>{intake.goal_detail ?? "–"}</dd>
                <dt>Working towards</dt>
                <dd>{fmtDate(intake.goal_date)}</dd>
                <dt>Competes</dt>
                <dd>{intake.competes ? compLine || "Yes, not decided yet" : "No"}</dd>
              </dl>
            </Fold>
            <Fold id="ov-trainbg" title="Training background" open={!live} sum={[intake.days_per_week ? `${intake.days_per_week} days` : null, intake.session_minutes ? `${intake.session_minutes} min` : null, intake.experience ? label(EXPERIENCE, intake.experience) : null].filter(Boolean).join(" · ")}>
              <dl className="facts">
                <dt>Availability</dt>
                <dd>
                  {intake.days_per_week ?? "–"} days a week{Array.isArray(intake.train_days) && intake.train_days.length ? ` (${dayList(intake.train_days as number[])})` : ""}, {intake.session_minutes ?? "–"} minutes
                </dd>
                <dt>Experience</dt>
                <dd>{label(EXPERIENCE, intake.experience)}</dd>
                <dt>Injuries</dt>
                <dd>{intake.injuries ?? "None mentioned"}</dd>
              </dl>
            </Fold>
            <Fold
              id="ov-foodprefs"
              title="Food preferences"
              open={!live}
              sum={[withCoach(label(NUTRITION_STYLES, intake.nutrition_style), "you"), (intake.allergies as string[] | null)?.length ? `${(intake.allergies as string[]).length} allergies` : "no allergies"].join(" · ")}
            >
              <dl className="facts">
                <dt>Prefers</dt>
                <dd>{withCoach(label(NUTRITION_STYLES, intake.nutrition_style), "you")}</dd>
                <dt>Eats</dt>
                <dd>{EATS.find((e) => e.value === intake.eats)?.label ?? "Not said"}</dd>
                <dt>Allergies</dt>
                <dd>{(intake.allergies as string[] | null)?.length ? (intake.allergies as string[]).map((a) => ALLERGIES.find((x) => x.value === a)?.label ?? a).join(", ") : "None ticked"}</dd>
                <dt>Anything else</dt>
                <dd>{intake.dietary_needs ?? "None mentioned"}</dd>
                {intake.sex === "female" ? (
                  <>
                    <dt>Cycle tracking</dt>
                    <dd>{intake.cycle_tracking ? "On" : "Off"}</dd>
                  </>
                ) : null}
              </dl>
            </Fold>
            {main ? (
              <Fold id="ov-gym" title={(gyms ?? []).length > 1 ? "Gyms" : "Main gym"} sum={`${main.name}${missing(main).length ? ` · ${missing(main).length} kinds missing` : ""}`}>
                {(gyms ?? []).map((g) => (
                  <div key={g.id} className="stack" style={{ gap: 4 }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <b>
                        {g.name}
                        {g.is_main ? <span className="muted small"> · main</span> : null}
                      </b>
                      <span className="chip">
                        {g.equipment.length} of {Object.keys(EQUIPMENT).length} kinds of kit
                      </span>
                    </div>
                    <p className="small" style={{ margin: 0 }}>
                      <span className="muted">Doesn&apos;t have: </span>
                      {missing(g).map((k) => EQUIPMENT[k]).join(", ") || "Has everything on the list."}
                    </p>
                  </div>
                ))}
              </Fold>
            ) : null}
            <Fold id="ov-consent" title="Consent" sum={`${consentYes} of ${Object.keys(CONSENT_LABEL).length} yes`}>
              <dl className="facts">
                {Object.entries(CONSENT_LABEL).map(([k, l]) => {
                  const r = latest.get(k);
                  return (
                    <div key={k} style={{ display: "contents" }}>
                      <dt>{l}</dt>
                      <dd>
                        {r ? (r.granted ? "Yes" : "No") : "–"}
                        {r ? <span className="muted small"> · {new Date(r.created_at).toLocaleDateString("en-GB")}</span> : null}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Fold>
            <Fold id="ov-signin" title="Sign-in help" sum="Reset link, new password or email">
              <ClientSignIn id={c.id} email={authUser?.email ?? null} />
            </Fold>
            <Fold id="ov-manage" title="Manage client" tone="danger" sum="End or delete">
              <ManageClient key={c.status} id={c.id} name={c.full_name ?? ""} status={c.status} bare />
            </Fold>
          </div>
        </>
      )}
      {!intake ? (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Sign-in help</h2>
          <ClientSignIn id={c.id} email={authUser?.email ?? null} />
        </div>
      ) : null}
      {!intake ? <ManageClient key={c.status} id={c.id} name={c.full_name ?? ""} status={c.status} /> : null}
    </div>
  );
}
