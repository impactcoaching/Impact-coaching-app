"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { ALLERGIES, ALL_EQUIPMENT, CLASS_FOCUS, EATS, FOCUS_AREAS, INJURY_AREAS, MAX_FOCUS_AREAS, POLICY_VERSION, SCREENING, programmeClass } from "@/lib/options";
import { getBrand } from "@/lib/brand-server";
import { TRIAL_OPEN } from "@/lib/trial";

export type IntakeState = { error?: string } | undefined;

const optText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();
const optNum = (min: number, max: number) =>
  z
    .union([z.literal(""), z.coerce.number().min(min).max(max)])
    .transform((v) => (v === "" ? null : v))
    .optional();
const optDate = z
  .union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
  .transform((v) => (v === "" ? null : v))
  .optional();

const schema = z.object({
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Add your date of birth"),
  phone: optText(40),
  sex: z.enum(["female", "male"], { message: "Please choose female or male" }),
  country: z.string().min(2).max(10),
  time_zone: z.string().max(60).optional(),
  goal: z.enum(["fat_loss", "leaner", "muscle", "competition", "health", "performance"], { message: "Pick a goal" }),
  goal_detail: optText(),
  goal_date: optDate,
  competes: z.enum(["yes", "no"]).default("no"),
  comp_phase: z.enum(["prep", "offseason"]).optional(),
  federation: optText(60),
  division: optText(60),
  focus: optText(60),
  height_cm: optNum(100, 250),
  start_weight_kg: optNum(30, 300),
  days_per_week: optNum(1, 7),
  session_minutes: optNum(15, 180),
  experience: optText(20),
  injuries: optText(),
  gym_name: z.string().trim().min(1).max(80).default("My gym"),
  gym_preset: z.enum(["big", "small", "home", "none"]).default("none"),
  nutrition_style: optText(20),
  dietary_needs: optText(),
  eats: z.enum(EATS.map((e) => e.value) as [string, ...string[]]).default("everything"),
  cycle_tracking: z.enum(["on"]).optional(),
  screening_details: optText(),
  consent_privacy: z.literal("on", { message: "Please agree to the privacy policy to carry on" }),
  consent_health: z.literal("on", { message: `Your coach needs your consent to use your health details for coaching` }),
  consent_photos: z.enum(["on"]).optional(),
  consent_marketing: z.enum(["on"]).optional(),
  consent_contact: z.enum(["on"]).optional(),
  fit_to_train: z.enum(["on"]).optional(),
  start: z.enum(["trial", "apply", "self"]).default("apply"),
});

export async function saveIntake(_: IntakeState, form: FormData): Promise<IntakeState> {
  const { IS_IMPACT } = await getBrand();
  const { supabase, user, profile } = await requireProfile();
  if (profile.role !== "client") return { error: "Only clients fill in this form." };

  const raw = Object.fromEntries(form);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!IS_IMPACT) d.start = "apply"; // a copy for another coach has no free trial or self-guided tier
  if (d.start === "trial" && !TRIAL_OPEN) d.start = "apply"; // new free trials are closed

  const equipment = form.getAll("equipment").map(String).filter((k) => (ALL_EQUIPMENT as string[]).includes(k));
  // Up to two areas for non-competitors, from the body figure.
  const areaKeys = FOCUS_AREAS.map((a) => a.value as string);
  const focusAreas = [...new Set(form.getAll("focus_areas").map(String))].filter((k) => areaKeys.includes(k)).slice(0, MAX_FOCUS_AREAS);
  const allergyKeys = ALLERGIES.map((a) => a.value as string);
  const allergies = [...new Set(form.getAll("allergies").map(String))].filter((k) => allergyKeys.includes(k));
  const screening: Record<string, boolean> = {};
  for (const s of SCREENING) {
    const v = form.get(`screen_${s.key}`);
    if (v !== "yes" && v !== "no") return { error: "Please answer every health question" };
    screening[s.key] = v === "yes";
  }
  // Only the serious answers wait for Adam (0044). A joint problem, another condition or medication: they confirm they're fit to train.
  const screeningFlag = SCREENING.some((s) => s.serious && screening[s.key]);
  const otherYes = SCREENING.some((s) => !s.serious && screening[s.key]);
  if (otherYes && !screeningFlag && d.fit_to_train !== "on") return { error: "Please tick that you're fit to train" };
  // Sore areas, ticked or written in "Any injuries": auto-given programmes swap out exercises that load them.
  const areaTicks = form.getAll("injury_areas").map(String);
  const injuryAreas = INJURY_AREAS.filter((a) => areaTicks.includes(a.value) || a.words.test(d.injuries ?? "")).map((a) => a.value as string);

  const intake = {
    client_id: user.id,
    date_of_birth: d.date_of_birth,
    phone: d.phone ?? null,
    sex: d.sex,
    goal: d.goal,
    goal_detail: d.goal_detail ?? null,
    goal_date: d.goal_date ?? null,
    competes: d.competes === "yes",
    federation: d.competes === "yes" ? (d.federation ?? null) : null,
    division: d.competes === "yes" ? (d.division ?? null) : null,
    focus: d.competes === "yes" && (CLASS_FOCUS[programmeClass(d.division, d.sex) ?? ""] ?? []).includes(d.focus ?? "") ? d.focus : null,
    focus_areas: d.competes === "yes" ? [] : focusAreas,
    height_cm: d.height_cm ?? null,
    start_weight_kg: d.start_weight_kg ?? null,
    days_per_week: d.days_per_week ?? null,
    session_minutes: d.session_minutes ?? null,
    experience: d.experience ?? null,
    injuries: d.injuries ?? null,
    nutrition_style: d.nutrition_style ?? null,
    dietary_needs: d.dietary_needs ?? null,
    eats: d.eats,
    allergies,
    cycle_tracking: d.sex === "female" && d.cycle_tracking === "on",
    screening,
    screening_flag: screeningFlag,
    screening_details: d.screening_details ?? null,
  };
  // Competitors say whether they're in prep or growing (0042). The show date stays optional either way.
  const compPhase = d.competes === "yes" ? (d.comp_phase ?? (d.goal === "muscle" ? "offseason" : "prep")) : null;
  // The days they usually train (0056). Sessions are put on these days so the same muscles aren't trained two days running.
  const trainDays = [...new Set(form.getAll("train_days").map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 7).sort((a, b) => a - b);
  if (!trainDays.length) return { error: "Tick the days you usually train" };
  intake.days_per_week = trainDays.length;
  const health = { injury_areas: injuryAreas, fit_to_train_at: otherYes && d.fit_to_train === "on" ? new Date().toISOString() : null };
  let { error: intakeError } = await supabase.from("client_intake").upsert({ ...intake, comp_phase: compPhase, ...health, train_days: trainDays });
  // Before 0056 there's no train_days column: save without it.
  if (intakeError?.code === "42703" || intakeError?.code === "PGRST204") ({ error: intakeError } = await supabase.from("client_intake").upsert({ ...intake, comp_phase: compPhase, ...health }));
  // Before 0044 there's no injury_areas or fit_to_train_at column: save without them.
  if (intakeError?.code === "42703" || intakeError?.code === "PGRST204") ({ error: intakeError } = await supabase.from("client_intake").upsert({ ...intake, comp_phase: compPhase }));
  // Before 0042 there's no comp_phase column: save without it.
  if (intakeError?.code === "42703" || intakeError?.code === "PGRST204") ({ error: intakeError } = await supabase.from("client_intake").upsert(intake));
  // Before 0030 (eats, allergies) or 0020/0026/0027 (focus, focus_areas) those columns are missing: save the rest without.
  if (intakeError?.code === "42703" || intakeError?.code === "PGRST204") {
    const { eats: _e, allergies: _al, ...noDiet } = intake;
    void _e;
    void _al;
    // Keep what they told us in the text, so nothing is lost.
    const said = [EATS.find((e) => e.value === d.eats && e.value !== "everything")?.label, allergies.length ? `Allergies: ${allergies.join(", ")}` : null, d.dietary_needs]
      .filter(Boolean)
      .join(". ");
    ({ error: intakeError } = await supabase.from("client_intake").upsert({ ...noDiet, dietary_needs: said || null }));
    if (intakeError?.code === "42703" || intakeError?.code === "PGRST204") {
      const { focus: _f, focus_areas: _a, ...rest } = noDiet;
      void _f;
      void _a;
      ({ error: intakeError } = await supabase.from("client_intake").upsert({ ...rest, dietary_needs: said || null }));
    }
  }
  if (intakeError) return { error: "Something went wrong saving your answers. Please try again." };

  // Replace the main gym with what was ticked here.
  await supabase.from("gyms").delete().eq("client_id", user.id).eq("is_main", true);
  const { error: gymError } = await supabase
    .from("gyms")
    .insert({ client_id: user.id, name: d.gym_name, preset: d.gym_preset, equipment, is_main: true });
  if (gymError) return { error: "Something went wrong saving your gym. Please try again." };

  const consents = [
    { kind: "privacy_policy", granted: true },
    { kind: "health_data", granted: true },
    { kind: "progress_photos", granted: d.consent_photos === "on" },
    { kind: "marketing_photos", granted: d.consent_marketing === "on" },
    { kind: "cycle_data", granted: d.sex === "female" && d.cycle_tracking === "on" },
    ...(d.start === "trial" ? [{ kind: "marketing_contact", granted: d.consent_contact === "on" }] : []),
  ].map((c) => ({ ...c, client_id: user.id, policy_version: POLICY_VERSION }));
  const { error: consentError } = await supabase.from("consents").insert(consents);
  if (consentError) return { error: "Something went wrong saving your consent. Please try again." };

  if (d.start === "self") {
    if (d.height_cm == null || d.start_weight_kg == null) return { error: "Please add your height and weight, so your nutrition plan fits you" };
    const { error: placeError } = await supabase.from("profiles").update({ country: d.country, time_zone: d.time_zone ?? null }).eq("id", user.id);
    if (placeError) return { error: "Something went wrong. Please try again." };
    // Self-guided: Adam's templates are given straight away. A serious health answer, or a food or medical note that
    // needs Adam, waits for his OK (nothing charged). A show within 20 weeks goes to him for Prep coaching.
    const { data: started, error: sgError } = await supabase.rpc("start_self_guided");
    // Adam: no more than 15 working sets a workout (needs 0043_self_guided_sets.sql; harmless before it).
    await supabase.rpc("trim_my_programme");
    // Sessions on the days they picked, never the same muscles two days running (0056; harmless before it).
    await supabase.rpc("fit_my_week");
    if (sgError) {
      console.error("start_self_guided", sgError);
      return { error: "Something went wrong setting up your plan. Please try again." };
    }
    redirect(started === "started" ? "/app/subscribe" : `/app?welcome=${started}`);
  }

  if (d.start === "trial") {
    // Height and weight size their nutrition plan, so a trial needs them (the form asks for them too).
    if (d.height_cm == null || d.start_weight_kg == null) return { error: "Please add your height and weight, so your nutrition plan fits you" };
    const { error: placeError } = await supabase.from("profiles").update({ country: d.country, time_zone: d.time_zone ?? null }).eq("id", user.id);
    if (placeError) return { error: "Something went wrong. Please try again." };
    // Starts the 14 days. Everyone gets a programme (class, or goal for non-competitors) and a nutrition plan, unless their health
    // answers mean Adam should set things himself. When all trial places are taken, they join the review list instead.
    const { data: started, error: trialError } = await supabase.rpc("start_trial");
    await supabase.rpc("trim_my_programme");
    await supabase.rpc("fit_my_week");
    if (trialError) {
      console.error("start_trial", trialError);
      return { error: "Something went wrong starting your trial. Please try again." };
    }
    redirect(started === "full" ? "/app?welcome=full" : "/app?welcome=trial");
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ country: d.country, time_zone: d.time_zone ?? null, status: "pending" })
    .eq("id", user.id);
  if (profileError) return { error: "Something went wrong. Please try again." };

  // Someone Adam added himself is already his client, so they skip the review list.
  // Only the server key can set this; if it's missing they simply wait for "Accept as a client".
  if (user.app_metadata?.added_by_coach) {
    const admin = adminClient();
    if (admin) {
      const { error: activeErr } = await admin.from("profiles").update({ status: "active" }).eq("id", user.id).eq("status", "pending");
      if (activeErr) console.error("intake activate", activeErr);
      else redirect("/app?welcome=added");
    }
  }

  // Came from a fixed-term package's join page (0077): hold their spot for 2 days and take them to pay.
  const offer = typeof user.user_metadata?.offer === "string" ? (user.user_metadata.offer as string) : null;
  if (offer) {
    const { data: claimed, error: claimErr } = await supabase.rpc("claim_offer", { p_slug: offer });
    if (claimErr) console.error("claim_offer", claimErr);
    if (claimed === "claimed" || claimed === "already") redirect("/app/pay");
    if (claimed === "full" || claimed === "closed") redirect(`/app?welcome=${claimed === "full" ? "offer-full" : "offer-closed"}`);
  }

  redirect("/app?welcome=1");
}

/** A trial client whose health answers need a GP check ticks that they've had one, which unlocks their workouts. */
export async function confirmGp(form: FormData) {
  const { supabase, user } = await requireProfile();
  if (form.get("gp") !== "on") redirect("/app/train?gp=missing");
  await supabase.from("client_intake").update({ gp_confirmed_at: new Date().toISOString() }).eq("client_id", user.id);
  redirect("/app/train");
}
