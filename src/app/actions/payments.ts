"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireCoach, requireProfile } from "@/lib/auth";
import { POLICY_VERSION } from "@/lib/options";
import { returnOrigin, stripe, stripeKeyReady } from "@/lib/stripe";
import { CURRENCIES, fixedEnds, toMinor, type Package } from "@/lib/payments";
import { loadClientPayment, openInvoiceUrl, renameStripeProduct, stripePriceFor } from "@/lib/payments-server";
import { addDays, isDate, todayIn } from "@/lib/nutrition";

const str = (v: FormDataEntryValue | null, max: number) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
const UUID = /^[0-9a-f-]{36}$/i;

// ---------- coach: packages ----------

/** Add or change a package. Changing a price only affects people who start paying after the change. */
export async function savePackage(form: FormData): Promise<void> {
  if (form.get("kind") === "fixed") return saveFixedPackage(form);
  const { supabase } = await requireCoach();
  const id = str(form.get("id"), 40);
  const name = str(form.get("name"), 60);
  const currency = str(form.get("currency"), 3);
  const monthly = toMinor(form.get("monthly"));
  const months = Number(form.get("upfront_months")) || null;
  const upfront = months ? toMinor(form.get("upfront")) : null;
  const back = "/coach/payments";
  if (!name || !monthly || !CURRENCIES.some((c) => c.value === currency)) redirect(`${back}?error=package`);
  if (months && ![3, 6, 12].includes(months)) redirect(`${back}?error=package`);
  if (months && !upfront) redirect(`${back}?error=upfront`);
  const row = {
    name,
    description: str(form.get("description"), 500) || null,
    currency,
    monthly_amount: monthly,
    upfront_months: months,
    upfront_amount: months ? upfront : null,
    active: form.get("active") !== "off",
  };
  if (id && UUID.test(id)) {
    const { data: before } = await supabase.from("packages").select("name, stripe_product_id").eq("id", id).maybeSingle();
    const { error } = await supabase.from("packages").update(row).eq("id", id);
    if (error) {
      console.error("savePackage", error);
      redirect(`${back}?error=save`);
    }
    if (before && before.name !== name) await renameStripeProduct(before.stripe_product_id as string | null, name);
  } else {
    const { error } = await supabase.from("packages").insert(row);
    if (error) {
      console.error("savePackage", error);
      redirect(`${back}?error=save`);
    }
  }
  revalidatePath(back);
}

const whole = (v: FormDataEntryValue | null, min: number, max: number) => {
  const n = Number(String(v ?? "").trim());
  return String(v ?? "").trim() && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** A fixed-term package (0077): one payment for a set number of weeks, with a start date, spots and a join link. */
async function saveFixedPackage(form: FormData): Promise<void> {
  const { supabase } = await requireCoach();
  const back = "/coach/payments";
  const id = str(form.get("id"), 40);
  const name = str(form.get("name"), 60);
  const currency = str(form.get("currency"), 3);
  const amount = toMinor(form.get("fixed"));
  const weeks = whole(form.get("weeks"), 1, 52);
  const startsOn = str(form.get("starts_on"), 10);
  const slug = str(form.get("slug"), 40).toLowerCase();
  const date = (k: string) => (isDate(str(form.get(k), 10)) ? str(form.get(k), 10) : null);
  if (!name || !amount || !weeks || !isDate(startsOn) || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug) || !CURRENCIES.some((c) => c.value === currency))
    redirect(`${back}?error=fixed`);
  const row = {
    kind: "fixed",
    name,
    description: str(form.get("description"), 500) || null,
    currency,
    monthly_amount: null,
    upfront_months: null,
    upfront_amount: null,
    fixed_amount: amount,
    weeks,
    starts_on: startsOn,
    opens_on: date("opens_on"),
    closes_on: date("closes_on"),
    spots: whole(form.get("spots"), 1, 500),
    slug,
    prize_consent: form.get("prize_consent") === "on",
    carry_on_week: whole(form.get("carry_on_week"), 1, 52),
    active: form.get("active") !== "off",
  };
  const { error } = id && UUID.test(id) ? await supabase.from("packages").update(row).eq("id", id) : await supabase.from("packages").insert(row);
  if (error) {
    console.error("saveFixedPackage", error);
    redirect(`${back}?error=${error.code === "23505" ? "slug" : error.code === "42703" || error.code === "PGRST204" ? "sql" : "save"}`);
  }
  revalidatePath(back);
}

// ---------- coach: a client's payment set-up ----------

async function logEvent(supabase: Awaited<ReturnType<typeof requireCoach>>["supabase"], clientId: string, what: string) {
  await supabase.from("billing_events").insert({ client_id: clientId, what: what.slice(0, 300) });
}

/** Package and how they pay. Giving a card package sets a "pay by" date (a week from today unless changed). */
export async function setClientBilling(form: FormData): Promise<void> {
  const { supabase, profile } = await requireCoach();
  const clientId = str(form.get("client"), 40);
  if (!UUID.test(clientId)) redirect("/coach/clients");
  const back = `/coach/clients/${clientId}`;
  const method = str(form.get("method"), 4) as "card" | "bank" | "none";
  if (!["card", "bank", "none"].includes(method)) redirect(back);
  const pkgId = str(form.get("package"), 40);
  const today = todayIn(profile.time_zone);
  const payBy = str(form.get("pay_by"), 10);
  const paidUntil = str(form.get("paid_until"), 10);
  const { data: pkg } = UUID.test(pkgId) ? await supabase.from("packages").select("name").eq("id", pkgId).maybeSingle() : { data: null };
  if (method === "card" && !pkg) redirect(`${back}?pay=pick#ov-pay`);
  const { data: before } = await supabase.from("client_billing").select("*").eq("client_id", clientId).maybeSingle();
  const { error } = await supabase.from("client_billing").upsert(
    {
      client_id: clientId,
      package_id: pkg ? pkgId : null,
      method,
      pay_by: method === "card" ? (isDate(payBy) ? payBy : (before?.pay_by ?? addDays(today, 7))) : null,
      // A fixed-term package already paid by card (0077) keeps its end date when the coach re-saves.
      paid_until: method === "bank" ? (isDate(paidUntil) ? paidUntil : null) : before?.package_id === pkgId ? (before?.paid_until ?? null) : null,
    },
    { onConflict: "client_id" },
  );
  if (error) {
    console.error("setClientBilling", error);
    redirect(`${back}?pay=error#ov-pay`);
  }
  await logEvent(
    supabase,
    clientId,
    method === "none"
      ? "Payments not managed in the app"
      : method === "bank"
        ? `Bank transfer${pkg ? `, ${pkg.name}` : ""}${isDate(paidUntil) ? `, paid to ${paidUntil}` : ""}`
        : `Card: ${pkg!.name}`,
  );
  revalidatePath(back);
  redirect(`${back}?pay=saved#ov-pay`);
}

/** "Give more time" up to a date (blank clears it), "Pause now" and "Unpause". */
export async function setClientOverride(form: FormData): Promise<void> {
  const { supabase } = await requireCoach();
  const clientId = str(form.get("client"), 40);
  if (!UUID.test(clientId)) redirect("/coach/clients");
  const back = `/coach/clients/${clientId}`;
  const what = str(form.get("what"), 10);
  const until = str(form.get("until"), 10);
  let patch: Record<string, unknown>;
  let note: string;
  if (what === "pause") [patch, note] = [{ paused: true }, "Paused by coach"];
  else if (what === "unpause") [patch, note] = [{ paused: false }, "Unpaused by coach"];
  else if (what === "time")
    [patch, note] = isDate(until) ? [{ keep_access_until: until, paused: false }, `More time until ${until}`] : [{ keep_access_until: null }, "Extra time cleared"];
  else redirect(back);
  const { error } = await supabase.from("client_billing").update(patch).eq("client_id", clientId);
  if (error) {
    console.error("setClientOverride", error);
    redirect(`${back}?pay=error#ov-pay`);
  }
  await logEvent(supabase, clientId, note);
  revalidatePath(back);
  redirect(`${back}?pay=saved#ov-pay`);
}

// ---------- client: paying ----------

/** Picked monthly or upfront, ticked "start now", tapped Pay: off to Stripe's own checkout page. */
export async function startCoachingCheckout(form: FormData): Promise<void> {
  const { supabase, user, profile } = await requireProfile();
  if (profile.role !== "client" || profile.status === "self_guided" || profile.status === "trial") redirect("/app");
  if (form.get("agree") !== "on") redirect("/app/pay?error=agree");
  if (!stripeKeyReady()) redirect("/app/pay?error=setup");
  const pay = await loadClientPayment(supabase, user.id, todayIn(profile.time_zone));
  if (!pay.billing || pay.billing.method !== "card" || !pay.pkg) redirect("/app/pay");
  if (pay.state.state === "ok") redirect("/app/pay");
  const pkg = pay.pkg as Package;
  if (pkg.kind === "fixed") return startFixedCheckout(form, pkg, user.id, user.email ?? null, supabase);
  const choice = form.get("choice") === "upfront" && pkg.upfront_months ? "upfront" : "monthly";

  await supabase.from("consents").insert({
    client_id: user.id,
    kind: "coaching_terms",
    granted: true,
    policy_version: POLICY_VERSION,
  });
  const { data: anySub } = await supabase.from("subscriptions").select("stripe_customer_id").eq("client_id", user.id).maybeSingle();
  const origin = await returnOrigin();
  const meta = {
    client_id: user.id,
    kind: "coaching",
    package_id: pkg.id,
    choice,
  };
  let url: string | undefined;
  try {
    const price = await stripePriceFor(pkg, choice);
    const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      line_items: { 0: { price, quantity: 1 } },
      client_reference_id: user.id,
      ...(anySub?.stripe_customer_id ? { customer: anySub.stripe_customer_id } : { customer_email: user.email }),
      // The upfront price is already the discount: no codes on top.
      allow_promotion_codes: false,
      subscription_data: {
        metadata: meta,
        description: `${pkg.name}${choice === "upfront" ? `, ${pkg.upfront_months} months upfront` : ""}`,
      },
      metadata: meta,
      success_url: `${origin}/app/pay/done?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/app/pay?cancelled=1`,
    });
    url = session.url;
  } catch (err) {
    console.error("[coaching-checkout]", err);
  }
  if (!url) redirect("/app/pay?error=stripe");
  redirect(url);
}

type Db = Awaited<ReturnType<typeof requireProfile>>["supabase"];

/** A fixed-term package (0077): one card payment on Stripe's page, no subscription. */
async function startFixedCheckout(form: FormData, pkg: Package, userId: string, email: string | null, supabase: Db): Promise<void> {
  const consents = [{ kind: "coaching_terms", granted: true }];
  if (pkg.prize_consent) consents.push({ kind: "prize_photos", granted: form.get("prize") === "on" });
  await supabase.from("consents").insert(consents.map((c) => ({ ...c, client_id: userId, policy_version: POLICY_VERSION })));
  const origin = await returnOrigin();
  const meta = { client_id: userId, kind: "fixed", package_id: pkg.id };
  let url: string | undefined;
  try {
    const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "payment",
      line_items: {
        0: {
          quantity: 1,
          price_data: {
            currency: pkg.currency,
            unit_amount: pkg.fixed_amount,
            product_data: { name: pkg.name, metadata: { package_id: pkg.id, kind: "fixed" } },
          },
        },
      },
      client_reference_id: userId,
      ...(email ? { customer_email: email } : {}),
      customer_creation: "always",
      allow_promotion_codes: false,
      payment_intent_data: { metadata: meta, description: pkg.name },
      metadata: meta,
      success_url: `${origin}/app/pay/done?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/app/pay?cancelled=1`,
    });
    url = session.url;
  } catch (err) {
    console.error("[fixed-checkout]", err);
  }
  if (!url) redirect("/app/pay?error=stripe");
  redirect(url);
}

/**
 * Near the end of a fixed-term block: carry straight on with an ongoing package. The card is taken now, and the
 * first monthly payment is on the day after the block ends, so there's no gap and no overlap.
 */
export async function startCarryOn(form: FormData): Promise<void> {
  const { supabase, user, profile } = await requireProfile();
  if (profile.role !== "client") redirect("/app");
  if (form.get("agree") !== "on") redirect("/app/pay?carry=1&error=agree#carry");
  if (!stripeKeyReady()) redirect("/app/pay?error=setup");
  const pay = await loadClientPayment(supabase, user.id, todayIn(profile.time_zone));
  if (!pay.billing || pay.pkg?.kind !== "fixed") redirect("/app/pay");
  const nextId = str(form.get("package"), 40);
  const { data: next } = UUID.test(nextId) ? await supabase.from("packages").select("*").eq("id", nextId).eq("kind", "ongoing").eq("active", true).maybeSingle() : { data: null };
  if (!next) redirect("/app/pay?carry=1#carry");
  const pkg = next as Package;
  await supabase.from("consents").insert({ client_id: user.id, kind: "coaching_terms", granted: true, policy_version: POLICY_VERSION });
  const end = pay.billing.paid_until ?? fixedEnds(pay.pkg as Package);
  // Stripe needs a free period to end at least 2 days ahead. Later than that (in the grace week), charge today.
  const firstCharge = end ? Math.floor(new Date(addDays(end, 1) + "T09:00:00Z").getTime() / 1000) : 0;
  const trialEnd = firstCharge > Date.now() / 1000 + 49 * 3600 ? firstCharge : undefined;
  const origin = await returnOrigin();
  const meta = { client_id: user.id, kind: "coaching", package_id: pkg.id, choice: "monthly" };
  let url: string | undefined;
  try {
    const price = await stripePriceFor(pkg, "monthly");
    const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      line_items: { 0: { price, quantity: 1 } },
      client_reference_id: user.id,
      customer_email: user.email,
      allow_promotion_codes: false,
      subscription_data: { metadata: meta, description: pkg.name, ...(trialEnd ? { trial_end: trialEnd } : {}) },
      metadata: meta,
      success_url: `${origin}/app/pay/done?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/app/pay?carry=1&cancelled=1#carry`,
    });
    url = session.url;
  } catch (err) {
    console.error("[carry-on-checkout]", err);
  }
  if (!url) redirect("/app/pay?error=stripe");
  redirect(url);
}

/** After a failed payment: straight to the bill to pay it, or Stripe's billing page to change card. */
export async function payNow(): Promise<void> {
  const { supabase, user, profile } = await requireProfile();
  const pay = await loadClientPayment(supabase, user.id, todayIn(profile.time_zone));
  const subId = pay.sub?.stripe_subscription_id;
  const live = pay.sub && ["past_due", "unpaid"].includes(pay.sub.status);
  if (subId && live) {
    const url = await openInvoiceUrl(subId);
    if (url) redirect(url);
  }
  await openCoachingBilling();
}

/** Stripe's own billing page: change card, see receipts, cancel. */
export async function openCoachingBilling(): Promise<void> {
  const { supabase, user } = await requireProfile();
  const { data: sub } = await supabase.from("subscriptions").select("stripe_customer_id").eq("client_id", user.id).maybeSingle();
  if (!sub?.stripe_customer_id) redirect("/app/pay");
  let url: string | undefined;
  try {
    const session = await stripe<{ url: string }>("POST", "billing_portal/sessions", {
      customer: sub.stripe_customer_id,
      return_url: `${await returnOrigin()}/app/pay`,
    });
    url = session.url;
  } catch (err) {
    console.error("[coaching-portal]", err);
  }
  if (!url) redirect("/app/pay?error=stripe");
  redirect(url);
}
