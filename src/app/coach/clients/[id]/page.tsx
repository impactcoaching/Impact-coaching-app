import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { StatusControl } from "@/components/StatusControl";
import { ManageClient } from "@/components/ManageClient";
import { NewInviteLink } from "@/components/NewInviteLink";
import { adminClient } from "@/lib/supabase/admin";
import { PdfDownload } from "@/components/PdfDownload";
import { viewAsClient } from "@/app/actions/modes";
import { CoachWeight } from "@/components/home/CoachWeight";
import { ALLERGIES, COUNTRIES, EATS, EQUIPMENT, EXPERIENCE, FOCUS_AREAS, GOALS, INJURY_AREAS, NUTRITION_STYLES, SCREENING, type EquipmentKey } from "@/lib/options";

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

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireCoach();
  const { data: c } = await supabase.from("profiles").select("*").eq("id", id).eq("role", "client").maybeSingle();
  if (!c) notFound();
  const [{ data: intake }, { data: gyms }, { data: consents }] = await Promise.all([
    supabase.from("client_intake").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("gyms").select("*, custom_equipment(*)").eq("client_id", id).order("is_main", { ascending: false }),
    supabase.from("consents").select("kind, granted, created_at").eq("client_id", id).order("created_at", { ascending: false }),
  ]);
  // Latest answer per consent kind
  const latest = new Map<string, { granted: boolean; created_at: string }>();
  for (const r of consents ?? []) if (!latest.has(r.kind)) latest.set(r.kind, r);
  // A client Adam added who hasn't finished signing up can be sent a fresh link.
  let invite: { started: boolean } | null = null;
  if (c.status === "signing_up") {
    const meta = (await adminClient()?.auth.admin.getUserById(c.id))?.data?.user?.app_metadata;
    if (meta?.added_by_coach) invite = { started: Boolean(meta.invite_used_at) };
  }
  const yes = intake ? SCREENING.filter((s) => (intake.screening as Record<string, boolean>)[s.key]) : [];

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}>
          <span className="eyebrow">{intake ? label(GOALS, intake.goal) : "Still signing up"}</span>
          <h1>{c.full_name || "No name yet"}</h1>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {c.status !== "signing_up" ? <PdfDownload href={`/api/pdf?client=${c.id}&kind=full`} label="Full plan PDF" text /> : null}
          {c.status !== "signing_up" ? (
            <form action={viewAsClient}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn">View as client</button>
            </form>
          ) : null}
          <StatusControl key={c.status} id={c.id} status={c.status} />
        </div>
      </div>

      <ClientTabs id={c.id} active="overview" />
      {invite ? <NewInviteLink id={c.id} name={c.full_name ?? ""} started={invite.started} /> : null}
      {!intake ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            This person has made an account but hasn&apos;t finished the sign-up form yet.
          </p>
        </div>
      ) : (
        <>
          {yes.length ? (
            <div className="alert">
              <b>Health check: {yes.length} yes {yes.length === 1 ? "answer" : "answers"}.</b> Consider asking them to check with their GP before starting.
              <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {yes.map((s) => (
                  <li key={s.key}>{s.q}</li>
                ))}
              </ul>
              {intake.screening_details ? <p style={{ margin: "8px 0 0" }}>“{intake.screening_details}”</p> : null}
              {intake.fit_to_train_at ? <p className="small" style={{ margin: "8px 0 0" }}>Ticked &quot;I&apos;m fit to train&quot; on {new Date(intake.fit_to_train_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.</p> : null}
            </div>
          ) : null}
          {intake?.injury_areas?.length ? (
            <p className="small muted" style={{ margin: 0 }}>
              Sore areas: {INJURY_AREAS.filter((a) => (intake.injury_areas as string[]).includes(a.value)).map((a) => a.label).join(", ")}. Auto-given programmes swap out exercises that load them.
            </p>
          ) : null}

          <CoachWeight supabase={supabase} clientId={c.id} timeZone={c.time_zone} />

          <div className="grid2">
            <section className="card">
              <h2>About</h2>
              <dl className="facts">
                <dt>Sex</dt>
                <dd>{intake.sex === "female" ? "Female" : intake.sex === "male" ? "Male" : "–"}</dd>
                <dt>Age</dt>
                <dd>{age(intake.date_of_birth) ?? "–"}</dd>
                <dt>Lives in</dt>
                <dd>
                  {label(COUNTRIES, c.country)}
                  {c.time_zone ? <span className="muted"> · {c.time_zone}</span> : null}
                </dd>
                <dt>Mobile</dt>
                <dd>{intake.phone ?? "–"}</dd>
                <dt>Height</dt>
                <dd>{intake.height_cm ? `${intake.height_cm} cm` : "–"}</dd>
                <dt>Starting weight</dt>
                <dd>{intake.start_weight_kg ? `${intake.start_weight_kg} kg` : "–"}</dd>
              </dl>
            </section>
            <section className="card">
              <h2>Goal</h2>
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
                <dd>
                  {intake.competes
                    ? [intake.federation, intake.division, intake.comp_phase === "offseason" ? "Off-season" : intake.comp_phase === "prep" ? "In prep" : null].filter(Boolean).join(" · ") || "Yes, not decided yet"
                    : "No"}
                </dd>
              </dl>
            </section>
            <section className="card">
              <h2>Training</h2>
              <dl className="facts">
                <dt>Availability</dt>
                <dd>
                  {intake.days_per_week ?? "–"} days a week, {intake.session_minutes ?? "–"} minutes
                </dd>
                <dt>Experience</dt>
                <dd>{label(EXPERIENCE, intake.experience)}</dd>
                <dt>Injuries</dt>
                <dd>{intake.injuries ?? "None mentioned"}</dd>
              </dl>
            </section>
            <section className="card">
              <h2>Food</h2>
              <dl className="facts">
                <dt>Prefers</dt>
                <dd>{label(NUTRITION_STYLES, intake.nutrition_style)}</dd>
                <dt>Eats</dt>
                <dd>{EATS.find((e) => e.value === intake.eats)?.label ?? "Not said"}</dd>
                <dt>Allergies</dt>
                <dd>{(intake.allergies as string[] | null)?.length ? (intake.allergies as string[]).map((a) => ALLERGIES.find((x) => x.value === a)?.label ?? a).join(", ") : "None ticked"}</dd>
                <dt>Anything else</dt>
                <dd>{intake.dietary_needs ?? "None mentioned"}</dd>
                <dt>Cycle tracking</dt>
                <dd>{intake.cycle_tracking ? "On" : "Off"}</dd>
              </dl>
            </section>
          </div>

          {(gyms ?? []).map((g) => (
            <section key={g.id} className="card">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  <span className="eyebrow">{g.is_main ? "Main gym" : "Gym"}</span>
                  <h2>{g.name}</h2>
                </div>
                <span className="chip">
                  {g.equipment.length} of {Object.keys(EQUIPMENT).length} kinds of kit
                </span>
              </div>
              <p className="small" style={{ margin: 0 }}>
                <span className="muted">Doesn&apos;t have: </span>
                {(Object.keys(EQUIPMENT) as EquipmentKey[])
                  .filter((k) => !g.equipment.includes(k))
                  .map((k) => EQUIPMENT[k])
                  .join(", ") || "Has everything on the list."}
              </p>
            </section>
          ))}

          <section className="card">
            <h2>Consent</h2>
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
          </section>
        </>
      )}
      <ManageClient key={c.status} id={c.id} name={c.full_name ?? ""} status={c.status} />
    </>
  );
}
