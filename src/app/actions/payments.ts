"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireCoach, requireProfile } from "@/lib/auth";
import { cardPaymentsOn } from "@/lib/coach-billing-server";
import {
  coachPayAccount,
  disconnect,
  loadCoachStripe,
  platformFeePercent,
  portalConfigFor,
  refreshAccount,
} from "@/lib/stripe-connect";
import { POLICY_VERSION } from "@/lib/options";
import { returnOrigin, stripe, stripeKeyReady } from "@/lib/stripe";
import { CURRENCIES, toMinor, type Package } from "@/lib/payments";
import {
  loadClientPayment,
  openInvoiceUrl,
  renameStripeProduct,
  stripePriceFor,
} from "@/lib/payments-server";
import { addDays, isDate, todayIn } from "@/lib/nutrition";

const str = (v: FormDataEntryValue | null, max: number) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
const UUID = /^[0-9a-f-]{36}$/i;

// ---------- coach: packages ----------

/** Add or change a package. Changing a price only affects people who start paying after the change. */
export async function savePackage(form: FormData): Promise<void> {
  const { supabase, profile } = await requireCoach();
  if (!(await cardPaymentsOn(profile.coach_id))) redirect("/coach/payments");
  const id = str(form.get("id"), 40);
  const name = str(form.get("name"), 60);
  const currency = str(form.get("currency"), 3);
  const monthly = toMinor(form.get("monthly"));
  const months = Number(form.get("upfront_months")) || null;
  const upfront = months ? toMinor(form.get("upfront")) : null;
  const back = "/coach/payments";
  if (!name || !monthly || !CURRENCIES.some((c) => c.value === currency))
    redirect(`${back}?error=package`);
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
    const { data: before } = await supabase
      .from("packages")
      .select("name, stripe_product_id, stripe_account")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabase.from("packages").update(row).eq("id", id);
    if (error) {
      console.error("savePackage", error);
      redirect(`${back}?error=save`);
    }
    if (before && before.name !== name)
      await renameStripeProduct(
        before.stripe_product_id as string | null,
        name,
        (before.stripe_account as string | null) ?? null,
      );
  } else {
    const { error } = await supabase.from("packages").insert(row);
    if (error) {
      console.error("savePackage", error);
      redirect(`${back}?error=save`);
    }
  }
  revalidatePath(back);
}

// ---------- coach: a client's payment set-up ----------

async function logEvent(
  supabase: Awaited<ReturnType<typeof requireCoach>>["supabase"],
  clientId: string,
  what: string,
) {
  await supabase
    .from("billing_events")
    .insert({ client_id: clientId, what: what.slice(0, 300) });
}

/** Package and how they pay. Giving a card package sets a "pay by" date (a week from today unless changed). */
export async function setClientBilling(form: FormData): Promise<void> {
  const { supabase, profile } = await requireCoach();
  const clientId = str(form.get("client"), 40);
  if (!UUID.test(clientId)) redirect("/coach/clients");
  const back = `/coach/clients/${clientId}`;
  const method = str(form.get("method"), 4) as "card" | "bank" | "none";
  if (!["card", "bank", "none"].includes(method)) redirect(back);
  if (!(await cardPaymentsOn(profile.coach_id))) redirect(back);
  const pkgId = str(form.get("package"), 40);
  const today = todayIn(profile.time_zone);
  const payBy = str(form.get("pay_by"), 10);
  const paidUntil = str(form.get("paid_until"), 10);
  const { data: pkg } = UUID.test(pkgId)
    ? await supabase
        .from("packages")
        .select("name")
        .eq("id", pkgId)
        .maybeSingle()
    : { data: null };
  if (method === "card" && !pkg) redirect(`${back}?pay=pick#ov-pay`);
  const { data: before } = await supabase
    .from("client_billing")
    .select("*")
    .eq("client_id", clientId)
    .maybeSingle();
  const { error } = await supabase.from("client_billing").upsert(
    {
      client_id: clientId,
      package_id: pkg ? pkgId : null,
      method,
      pay_by:
        method === "card"
          ? isDate(payBy)
            ? payBy
            : (before?.pay_by ?? addDays(today, 7))
          : null,
      paid_until:
        method === "bank" ? (isDate(paidUntil) ? paidUntil : null) : null,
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
  else if (what === "unpause")
    [patch, note] = [{ paused: false }, "Unpaused by coach"];
  else if (what === "time")
    [patch, note] = isDate(until)
      ? [
          { keep_access_until: until, paused: false },
          `More time until ${until}`,
        ]
      : [{ keep_access_until: null }, "Extra time cleared"];
  else redirect(back);
  const { error } = await supabase
    .from("client_billing")
    .update(patch)
    .eq("client_id", clientId);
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
  if (
    profile.role !== "client" ||
    profile.status === "self_guided" ||
    profile.status === "trial"
  )
    redirect("/app");
  const where = await coachPayAccount(profile.coach_id);
  if (!where.on) redirect("/app");
  const account = where.account;
  if (form.get("agree") !== "on") redirect("/app/pay?error=agree");
  if (!stripeKeyReady()) redirect("/app/pay?error=setup");
  const pay = await loadClientPayment(
    supabase,
    user.id,
    todayIn(profile.time_zone),
  );
  if (!pay.billing || pay.billing.method !== "card" || !pay.pkg)
    redirect("/app/pay");
  if (pay.state.state === "ok") redirect("/app/pay");
  const pkg = pay.pkg as Package;
  const choice =
    form.get("choice") === "upfront" && pkg.upfront_months
      ? "upfront"
      : "monthly";

  await supabase.from("consents").insert({
    client_id: user.id,
    kind: "coaching_terms",
    granted: true,
    policy_version: POLICY_VERSION,
  });
  const { data: anySub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_account")
    .eq("client_id", user.id)
    .maybeSingle();
  // A customer only exists in the Stripe account it was made in.
  const customer =
    anySub?.stripe_customer_id && (anySub.stripe_account ?? null) === account
      ? (anySub.stripe_customer_id as string)
      : null;
  const fee = account ? platformFeePercent() : 0;
  const origin = await returnOrigin();
  const meta = {
    client_id: user.id,
    kind: "coaching",
    package_id: pkg.id,
    choice,
  };
  let url: string | undefined;
  try {
    const price = await stripePriceFor(pkg, choice, account);
    const session = await stripe<{ url: string }>(
      "POST",
      "checkout/sessions",
      {
        mode: "subscription",
        line_items: { 0: { price, quantity: 1 } },
        client_reference_id: user.id,
        ...(customer ? { customer } : { customer_email: user.email }),
        // The upfront price is already the discount: no codes on top.
        allow_promotion_codes: false,
        subscription_data: {
          metadata: meta,
          description: `${pkg.name}${choice === "upfront" ? `, ${pkg.upfront_months} months upfront` : ""}`,
          // The platform's share, when one is set (Vercel STRIPE_CONNECT_FEE_PERCENT). Coach's own account only.
          ...(fee ? { application_fee_percent: fee } : {}),
        },
        metadata: meta,
        success_url: `${origin}/app/pay/done?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/app/pay?cancelled=1`,
      },
      account,
    );
    url = session.url;
  } catch (err) {
    console.error("[coaching-checkout]", err);
  }
  if (!url) redirect("/app/pay?error=stripe");
  redirect(url);
}

/** After a failed payment: straight to the bill to pay it, or Stripe's billing page to change card. */
export async function payNow(): Promise<void> {
  const { supabase, user, profile } = await requireProfile();
  const pay = await loadClientPayment(
    supabase,
    user.id,
    todayIn(profile.time_zone),
  );
  const subId = pay.sub?.stripe_subscription_id;
  const live = pay.sub && ["past_due", "unpaid"].includes(pay.sub.status);
  if (subId && live) {
    const url = await openInvoiceUrl(subId, pay.sub?.stripe_account ?? null);
    if (url) redirect(url);
  }
  await openCoachingBilling();
}

/** Stripe's own billing page: change card, see receipts, cancel. */
export async function openCoachingBilling(): Promise<void> {
  const { supabase, user } = await requireProfile();
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_account")
    .eq("client_id", user.id)
    .maybeSingle();
  if (!sub?.stripe_customer_id) redirect("/app/pay");
  const account = (sub.stripe_account as string | null) ?? null;
  let url: string | undefined;
  try {
    const configuration = account ? await portalConfigFor(account) : undefined;
    const session = await stripe<{ url: string }>(
      "POST",
      "billing_portal/sessions",
      {
        customer: sub.stripe_customer_id,
        return_url: `${await returnOrigin()}/app/pay`,
        configuration,
      },
      account,
    );
    url = session.url;
  } catch (err) {
    console.error("[coaching-portal]", err);
  }
  if (!url) redirect("/app/pay?error=stripe");
  redirect(url);
}

// ---------- coach: their own Stripe account (Stripe Connect, 0089) ----------

/** "Check again" after finishing Stripe's set-up: asks Stripe if the account can take cards yet. */
export async function refreshStripeConnect(): Promise<void> {
  const { profile } = await requireCoach();
  const cs = await loadCoachStripe(profile.coach_id);
  if (cs) {
    try {
      await refreshAccount(cs.account_id);
    } catch (e) {
      console.error("[connect] refresh", e);
    }
  }
  revalidatePath("/coach/payments");
  redirect("/coach/payments");
}

/** Disconnect: new card payments stop. Anything already in their Stripe account stays theirs. */
export async function disconnectStripe(form: FormData): Promise<void> {
  const { profile } = await requireCoach();
  if (form.get("sure") !== "yes" || !profile.coach_id)
    redirect("/coach/payments");
  await disconnect(profile.coach_id);
  revalidatePath("/coach/payments");
  redirect("/coach/payments?connect=off");
}
