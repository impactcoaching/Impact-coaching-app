"use server";

// Onboard a client from the coach side (0095): consult, the sign-up questions, and options that depend on whether
// they're coached in person, online or both. Plus the in-person bits on their profile afterwards.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCoach, requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { createInvited } from "@/lib/invite-server";
import { siteOrigin, getBrand } from "@/lib/brand-server";
import {
  ALLERGIES,
  ALL_EQUIPMENT,
  EATS,
  EXPERIENCE,
  GOALS,
  GYM_PRESETS,
  INJURY_AREAS,
  NUTRITION_STYLES,
  POLICY_VERSION,
  SCREENING,
} from "@/lib/options";
import { consultFromForm } from "@/lib/consult";
import {
  APP_TICKS,
  featuresFromTicks,
  isCoachingType,
  planFromForm,
  readPrices,
  type PtPrices,
} from "@/lib/in-person";
import { loadPtPrices } from "@/lib/in-person-server";
import { CURRENCIES, toMinor } from "@/lib/payments";
import { addDays, todayIn } from "@/lib/nutrition";
import { returnOrigin, stripe, stripeKeyReady } from "@/lib/stripe";
import { coachPayAccount } from "@/lib/stripe-connect";

export type OnboardResult = {
  error?: string;
  id?: string;
  name?: string;
  link?: string;
  noApp?: boolean;
  step?: string;
};

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NO_KEY =
  "This needs one setting in Vercel first: SUPABASE_SERVICE_ROLE_KEY. Add it, redeploy, then try again.";
const s = (form: FormData, k: string, max = 2000) =>
  String(form.get(k) ?? "")
    .trim()
    .slice(0, max);
const orNull = (v: string) => (v === "" ? null : v);
const num = (v: string, min: number, max: number) => {
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const oneOf = <T extends string>(v: string, list: readonly { value: T }[]) =>
  list.find((x) => x.value === v)?.value ?? null;

/** Prices from the Payment step: kept as the coach's own for next time. */
function pricesFromForm(form: FormData): PtPrices | null {
  return readPrices({
    single: toMinor(form.get("pt_single")),
    pack: toMinor(form.get("pt_pack")),
    pack_size: Number(form.get("pt_pack_size")),
    minutes: Number(form.get("sess_minutes")),
    currency: CURRENCIES.some((c) => c.value === form.get("pt_currency"))
      ? form.get("pt_currency")
      : "nzd",
  });
}

export async function onboardClient(
  _prev: OnboardResult,
  form: FormData,
): Promise<OnboardResult> {
  const { supabase, profile } = await requireCoach();
  const type = s(form, "coaching", 20);
  if (!isCoachingType(type))
    return { error: "Pick in person, online or both.", step: "client" };
  const fullName = s(form, "full_name", 120);
  const email = s(form, "email", 200).toLowerCase();
  if (fullName.length < 2)
    return { error: "Enter their name.", step: "client" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return {
      error: "Enter a valid email address. It's how they sign in.",
      step: "client",
    };
  const together = type !== "online" || s(form, "fill", 10) !== "send";
  const sees = type !== "online";
  const appNone = type === "in_person" && s(form, "app", 10) === "none";
  const ticks = form
    .getAll("ticks")
    .map(String)
    .filter((t) => APP_TICKS.some((x) => x.value === t));

  // ---- the questionnaire, when filled in together ----
  const sex = s(form, "sex", 10);
  const dob = s(form, "date_of_birth", 10);
  const goal = s(form, "goal", 20);
  const plan = sees ? planFromForm(form) : null;
  let trainDays = [...new Set(form.getAll("train_days").map(Number))]
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    .sort((a, b) => a - b);
  if (type === "in_person" && !trainDays.length) trainDays = plan?.days ?? [];
  const screening: Record<string, boolean> = {};
  if (together) {
    if (sex !== "female" && sex !== "male")
      return { error: "Choose female or male.", step: "client" };
    if (!DATE.test(dob))
      return { error: "Add their date of birth.", step: "client" };
    if (!GOALS.some((g) => g.value === goal))
      return { error: "Pick their main goal.", step: "goal" };
    for (const q of SCREENING) {
      const v = form.get(`screen_${q.key}`);
      if (v !== "yes" && v !== "no")
        return { error: "Answer every health question.", step: "health" };
      screening[q.key] = v === "yes";
    }
    if (
      form.get("consent_privacy") !== "on" ||
      form.get("consent_health") !== "on"
    )
      return {
        error:
          "They need to agree to the privacy policy and the use of their health details.",
        step: "health",
      };
    if (s(form, "signed_name", 120).length < 2)
      return { error: "Ask them to type their name to sign.", step: "health" };
  }

  const ptChoice = s(form, "pt_choice", 10);
  if (
    sees &&
    (ptChoice === "pack" || ptChoice === "single") &&
    !pricesFromForm(form)
  )
    return {
      error:
        "Add your prices: one session, a pack, and how many sessions are in a pack.",
      step: "payment",
    };

  // ---- room under the client cap, then the account ----
  const { data: room } = await supabase.rpc("my_client_room");
  const r = Array.isArray(room)
    ? (room[0] as { clients: number; cap: number } | undefined)
    : undefined;
  if (r && r.cap - r.clients <= 0)
    return {
      error: `You're at your limit of ${r.cap} clients. Get in touch to raise it.`,
    };
  const admin = adminClient();
  if (!admin) return { error: NO_KEY };
  const made = await createInvited(
    admin,
    profile.coach_id,
    fullName,
    email,
    await siteOrigin(),
    { coaching: type },
  );
  if (!made.id) return { error: made.error, step: "client" };
  const id = made.id;
  const fail = (what: string, err: unknown): OnboardResult => {
    console.error("onboardClient", what, err);
    return {
      id,
      name: fullName,
      link: made.link,
      error: `They're added, but ${what} didn't save. Open their profile to finish it.`,
    };
  };

  // ---- consult (coach only) ----
  const consult = consultFromForm(form);
  if (Object.keys(consult).length) {
    const { error } = await admin
      .from("client_consults")
      .upsert({ client_id: id, answers: consult });
    if (error) return fail("the consult", error);
  }

  // ---- sign-up answers ----
  const tz = profile.time_zone || "Europe/London";
  if (together) {
    const allergyKeys = ALLERGIES.map((a) => a.value as string);
    const injuries = orNull(s(form, "injuries"));
    const competes = form.get("competes") === "yes";
    const serious = SCREENING.some((q) => q.serious && screening[q.key]);
    const otherYes = SCREENING.some((q) => !q.serious && screening[q.key]);
    const intake = {
      client_id: id,
      date_of_birth: dob,
      phone: orNull(s(form, "phone", 40)),
      sex,
      goal,
      goal_detail: orNull(s(form, "goal_detail")),
      goal_date: DATE.test(s(form, "goal_date", 10))
        ? s(form, "goal_date", 10)
        : null,
      competes,
      federation: competes ? orNull(s(form, "federation", 60)) : null,
      division: competes ? orNull(s(form, "division", 60)) : null,
      height_cm: num(s(form, "height_cm", 10), 100, 250),
      start_weight_kg: num(s(form, "start_weight_kg", 10), 30, 300),
      days_per_week: trainDays.length || null,
      train_days: trainDays,
      session_minutes:
        num(s(form, "session_minutes", 5), 15, 180) ?? plan?.minutes ?? null,
      experience: oneOf(s(form, "experience", 20), EXPERIENCE),
      injuries,
      injury_areas: INJURY_AREAS.filter((a) =>
        a.words.test(injuries ?? ""),
      ).map((a) => a.value as string),
      nutrition_style:
        oneOf(s(form, "nutrition_style", 20), NUTRITION_STYLES) ?? "unsure",
      dietary_needs: orNull(s(form, "dietary_needs")),
      eats: oneOf(s(form, "eats", 20), EATS) ?? "everything",
      allergies: [...new Set(form.getAll("allergies").map(String))].filter(
        (k) => allergyKeys.includes(k),
      ),
      screening,
      screening_flag: serious,
      screening_details: orNull(s(form, "screening_details")),
      // Seen and signed in person: the coach has gone through the health answers with them.
      fit_to_train_at: otherYes ? new Date().toISOString() : null,
      comp_phase: competes
        ? s(form, "comp_phase", 10) === "offseason"
          ? "offseason"
          : "prep"
        : null,
    };
    const { error: intakeErr } = await admin
      .from("client_intake")
      .upsert(intake);
    if (intakeErr) return fail("their answers", intakeErr);

    // Where they train: your gym for in-person sessions, their own gym otherwise.
    const preset =
      (["big", "small", "home", "none"] as const).find(
        (p) => p === s(form, "gym_preset", 10),
      ) ?? "big";
    const gymName =
      s(form, "gym_name", 80) ||
      (type === "in_person" ? plan?.place || "Gym" : "My gym");
    const kit = form
      .getAll("equipment")
      .map(String)
      .filter((k) => (ALL_EQUIPMENT as string[]).includes(k));
    await admin.from("gyms").delete().eq("client_id", id).eq("is_main", true);
    const { error: gymErr } = await admin
      .from("gyms")
      .insert({
        client_id: id,
        name: gymName,
        preset,
        equipment: kit.length ? kit : GYM_PRESETS[preset].kit,
        is_main: true,
      });
    if (gymErr) return fail("their gym", gymErr);

    const consents = [
      { kind: "privacy_policy", granted: true },
      { kind: "health_data", granted: true },
      { kind: "progress_photos", granted: form.get("consent_photos") === "on" },
      {
        kind: "marketing_photos",
        granted: form.get("consent_marketing") === "on",
      },
      { kind: "cycle_data", granted: false },
    ].map((c) => ({ ...c, client_id: id, policy_version: POLICY_VERSION }));
    const { error: consentErr } = await admin.from("consents").insert(consents);
    if (consentErr) return fail("their consent", consentErr);
    // Signed in person: kept with the consult so there's a record of who signed and when.
    await admin
      .from("client_consults")
      .upsert({
        client_id: id,
        answers: {
          ...consult,
          signed_name: s(form, "signed_name", 120),
          signed_at: new Date().toISOString(),
        },
      });

    const country = s(form, "country", 10) || null;
    const { error: profErr } = await admin
      .from("profiles")
      .update({ country, time_zone: tz, status: "active" })
      .eq("id", id);
    if (profErr) return fail("their profile", profErr);
  }

  // ---- how they're coached, sessions, check-ins, what they see ----
  const checkinOn = type !== "in_person" || ticks.includes("checkins");
  const checkinDay = num(s(form, "checkin_day", 1), 1, 7);
  const checkinWeeks = s(form, "checkin_weeks", 1) === "2" ? 2 : 1;
  const settings: Record<string, unknown> = {
    client_id: id,
    coaching: type,
    sessions: plan,
    checkin_day: checkinOn ? checkinDay : null,
    checkin_weeks: checkinWeeks,
  };
  // The check-in nudge goes out every week, so it's off for every-two-weeks clients.
  if (checkinWeeks === 2) settings.checkin_nudge = false;
  if (type === "in_person") {
    settings.features = featuresFromTicks(appNone ? [] : ticks);
    settings.weigh_ins =
      !appNone && ticks.includes("progress") ? "daily" : "off";
  }
  const { error: setErr } = await admin
    .from("client_settings")
    .upsert(settings, { onConflict: "client_id" });
  if (setErr) return fail("their coaching settings", setErr);

  // ---- paying ----
  if (sees) {
    const prices = pricesFromForm(form);
    if (prices)
      await supabase
        .from("coach_settings")
        .upsert(
          { coach_id: profile.coach_id, pt_prices: prices },
          { onConflict: "coach_id" },
        );
    const choice = ptChoice;
    if (prices && (choice === "pack" || choice === "single")) {
      const method = s(form, "pt_method", 5) === "card" ? "card" : "bank";
      const { error } = await admin.from("session_packs").insert({
        client_id: id,
        kind: choice,
        sessions: choice === "pack" ? prices.pack_size : 1,
        amount: choice === "pack" ? prices.pack : prices.single,
        currency: prices.currency,
        method,
        paid_at:
          method === "bank" && form.get("pt_paid") === "on"
            ? new Date().toISOString()
            : null,
      });
      if (error) return fail("their sessions", error);
    }
  }
  if (type !== "in_person") {
    const pkgId = s(form, "package", 40);
    const method =
      (["card", "bank", "none"] as const).find(
        (m) => m === s(form, "pay_method", 5),
      ) ?? "none";
    if (UUID.test(pkgId) || method !== "none") {
      const { data: pkg } = UUID.test(pkgId)
        ? await supabase
            .from("packages")
            .select("id")
            .eq("id", pkgId)
            .maybeSingle()
        : { data: null };
      const { error } = await admin.from("client_billing").upsert(
        {
          client_id: id,
          package_id: pkg?.id ?? null,
          method: method === "card" && !pkg ? "none" : method,
          pay_by: method === "card" && pkg ? addDays(todayIn(tz), 7) : null,
        },
        { onConflict: "client_id" },
      );
      if (error) return fail("their payment set-up", error);
    }
  }

  revalidatePath("/coach", "layout");
  return {
    id,
    name: fullName,
    link: appNone ? undefined : made.link,
    noApp: appNone,
  };
}

// ---------- on their profile afterwards ----------

async function ownClient(clientId: string) {
  const ctx = await requireCoach();
  if (!UUID.test(clientId)) redirect("/coach/clients");
  const { data } = await ctx.supabase
    .from("profiles")
    .select("id")
    .eq("id", clientId)
    .eq("role", "client")
    .maybeSingle();
  if (!data) redirect("/coach/clients");
  return ctx;
}

/** Save the consult from its own page. */
export async function saveConsult(form: FormData): Promise<void> {
  const clientId = s(form, "client", 40);
  const { supabase } = await ownClient(clientId);
  const { data: before } = await supabase
    .from("client_consults")
    .select("answers")
    .eq("client_id", clientId)
    .maybeSingle();
  const old = (before?.answers ?? {}) as Record<string, unknown>;
  const keep = old.signed_name
    ? { signed_name: old.signed_name, signed_at: old.signed_at }
    : {};
  const { error } = await supabase
    .from("client_consults")
    .upsert({
      client_id: clientId,
      answers: { ...consultFromForm(form), ...keep },
    });
  if (error) {
    console.error("saveConsult", error);
    redirect(`/coach/clients/${clientId}/consult?error=1`);
  }
  revalidatePath(`/coach/clients/${clientId}`);
  redirect(`/coach/clients/${clientId}/consult?saved=1`);
}

/** In person, online or both, and their session times. */
export async function saveCoaching(form: FormData): Promise<void> {
  const clientId = s(form, "client", 40);
  const { supabase } = await ownClient(clientId);
  const type = s(form, "coaching", 20);
  const back = `/coach/clients/${clientId}`;
  if (!isCoachingType(type)) redirect(`${back}#ov-sessions`);
  const { error } = await supabase
    .from("client_settings")
    .upsert(
      {
        client_id: clientId,
        coaching: type,
        sessions: type === "online" ? null : planFromForm(form),
        checkin_weeks: s(form, "checkin_weeks", 1) === "2" ? 2 : 1,
      },
      { onConflict: "client_id" },
    );
  if (error) console.error("saveCoaching", error);
  revalidatePath(back);
  redirect(`${back}?sess=${error ? "error" : "saved"}#ov-sessions`);
}

/** Add sessions bought (a pack or one), or a late cancellation that uses one. */
export async function addSessions(form: FormData): Promise<void> {
  const clientId = s(form, "client", 40);
  const { supabase } = await ownClient(clientId);
  const back = `/coach/clients/${clientId}`;
  const kind = s(form, "kind", 10);
  const prices = await loadPtPrices(supabase);
  const method = s(form, "method", 5) === "card" ? "card" : "bank";
  let row: Record<string, unknown> | null = null;
  if (kind === "late")
    row = {
      kind,
      sessions: -1,
      amount: null,
      method: "none",
      paid_at: new Date().toISOString(),
      note: orNull(s(form, "note", 200)),
    };
  else if ((kind === "pack" || kind === "single") && prices)
    row = {
      kind,
      sessions: kind === "pack" ? prices.pack_size : 1,
      amount: kind === "pack" ? prices.pack : prices.single,
      currency: prices.currency,
      method,
      paid_at:
        method === "bank" && form.get("paid") === "on"
          ? new Date().toISOString()
          : null,
    };
  if (!row) redirect(`${back}?sess=prices#ov-sessions`);
  const { error } = await supabase
    .from("session_packs")
    .insert({ client_id: clientId, ...row });
  if (error) console.error("addSessions", error);
  revalidatePath(back);
  redirect(`${back}?sess=${error ? "error" : "added"}#ov-sessions`);
}

/** Bank transfer arrived (or undo), or take a row off. */
export async function updateSessions(form: FormData): Promise<void> {
  const clientId = s(form, "client", 40);
  const entry = s(form, "entry", 40);
  const { supabase } = await ownClient(clientId);
  const back = `/coach/clients/${clientId}`;
  if (!UUID.test(entry)) redirect(`${back}#ov-sessions`);
  const what = s(form, "do", 10);
  const q =
    what === "delete"
      ? supabase
          .from("session_packs")
          .delete()
          .eq("id", entry)
          .eq("client_id", clientId)
      : supabase
          .from("session_packs")
          .update({
            paid_at: what === "paid" ? new Date().toISOString() : null,
          })
          .eq("id", entry)
          .eq("client_id", clientId);
  const { error } = await q;
  if (error) console.error("updateSessions", error);
  revalidatePath(back);
  redirect(`${back}?sess=${error ? "error" : "saved"}#ov-sessions`);
}

/** The coach's in-person prices. */
export async function savePtPrices(form: FormData): Promise<void> {
  const { supabase, profile } = await requireCoach();
  const back = s(form, "back", 200).startsWith("/coach")
    ? s(form, "back", 200)
    : "/coach/sessions";
  const prices = pricesFromForm(form);
  if (!prices) redirect(`${back}${back.includes("?") ? "&" : "?"}prices=bad`);
  const { error } = await supabase
    .from("coach_settings")
    .upsert(
      { coach_id: profile.coach_id, pt_prices: prices },
      { onConflict: "coach_id" },
    );
  if (error) console.error("savePtPrices", error);
  revalidatePath(back);
  redirect(
    `${back}${back.includes("?") ? "&" : "?"}prices=${error ? "error" : "saved"}`,
  );
}

// ---------- client: paying for sessions by card ----------

/** The client pays for sessions the coach has added by card: off to Stripe's checkout page. */
export async function paySessions(form: FormData): Promise<void> {
  const { supabase, user, profile } = await requireProfile();
  const { BRAND_NAME } = await getBrand();
  const entry = s(form, "entry", 40);
  if (profile.role !== "client" || !UUID.test(entry)) redirect("/app");
  // The owner's business takes cards in the platform's Stripe account; any other coach in their own connected one (0089).
  const where = await coachPayAccount(profile.coach_id);
  if (!where.on || !stripeKeyReady()) redirect("/app?sessions=setup");
  const { data: row } = await supabase
    .from("session_packs")
    .select("id, kind, sessions, amount, currency, method, paid_at")
    .eq("id", entry)
    .eq("client_id", user.id)
    .maybeSingle();
  if (!row || row.paid_at || row.method !== "card" || !row.amount)
    redirect("/app");
  const origin = await returnOrigin();
  let url: string | undefined;
  try {
    const name =
      row.kind === "pack"
        ? `${row.sessions} sessions with ${BRAND_NAME}`
        : `1 session with ${BRAND_NAME}`;
    const session = await stripe<{ url: string }>(
      "POST",
      "checkout/sessions",
      {
        mode: "payment",
        line_items: {
          0: {
            quantity: 1,
            price_data: {
              currency: row.currency,
              unit_amount: row.amount,
              product_data: { name },
            },
          },
        },
        client_reference_id: user.id,
        customer_email: user.email,
        metadata: { kind: "session_pack", client_id: user.id, entry: row.id },
        payment_intent_data: {
          metadata: { kind: "session_pack", client_id: user.id, entry: row.id },
          description: name,
        },
        success_url: `${origin}/app?sessions=paid`,
        cancel_url: `${origin}/app`,
      },
      where.account,
    );
    url = session.url;
  } catch (err) {
    console.error("[session-checkout]", err);
  }
  if (!url) redirect("/app?sessions=error");
  redirect(url);
}
