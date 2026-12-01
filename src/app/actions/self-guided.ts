"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { POLICY_VERSION } from "@/lib/options";
import { returnOrigin, stripe, stripeReady } from "@/lib/stripe";
import { startBreak } from "@/lib/self-guided-server";
import { subscriptionOk } from "@/lib/self-guided";

/** Ticked the terms (start now, cooling-off right) and tapped Start: off to Stripe's own checkout page. */
export async function startCheckout(form: FormData) {
  const { supabase, user, profile } = await requireProfile();
  if (profile.role !== "client" || profile.status !== "self_guided") redirect("/app");
  if (form.get("agree") !== "on") redirect("/app/subscribe?error=agree");
  if (!stripeReady()) redirect("/app/subscribe?error=setup");

  // A record of what they agreed to, like the sign-up consents.
  await supabase.from("consents").insert({ client_id: user.id, kind: "self_guided_terms", granted: true, policy_version: POLICY_VERSION });

  const { data: sub } = await supabase.from("subscriptions").select("stripe_customer_id, trial_used").eq("client_id", user.id).maybeSingle();
  let url: string | undefined;
  const origin = await returnOrigin();
  try {
    const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      line_items: { 0: { price: process.env.STRIPE_PRICE_SELF_GUIDED, quantity: 1 } },
      client_reference_id: user.id,
      ...(sub?.stripe_customer_id ? { customer: sub.stripe_customer_id } : { customer_email: user.email }),
      payment_method_collection: "always",
      // A "Promotion code" box on Stripe's page, for codes Adam makes in Stripe (e.g. a free month for testers).
      allow_promotion_codes: true,
      subscription_data: {
        metadata: { client_id: user.id },
        // 7 free days, once per person.
        ...(sub?.trial_used ? {} : { trial_period_days: 7 }),
      },
      metadata: { client_id: user.id },
      // Stripe swaps in the session id, so the app can check and save the subscription the moment they're back.
      success_url: `${origin}/app/subscribe/done?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/app/subscribe?cancelled=1`,
    });
    url = session.url;
  } catch (err) {
    console.error("[stripe-checkout]", err);
  }
  if (!url) redirect("/app/subscribe?error=stripe");
  redirect(url);
}

/** Stripe's own billing page: change card, see receipts, cancel. */
export async function openBilling() {
  const { supabase, user } = await requireProfile();
  const { data: sub } = await supabase.from("subscriptions").select("stripe_customer_id").eq("client_id", user.id).maybeSingle();
  if (!sub?.stripe_customer_id) redirect("/app/subscribe");
  let url: string | undefined;
  try {
    const session = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer: sub.stripe_customer_id, return_url: `${await returnOrigin()}/app/subscribe` });
    url = session.url;
  } catch (err) {
    console.error("[stripe-portal]", err);
  }
  if (!url) redirect("/app/subscribe?error=stripe");
  redirect(url);
}

/** A free trial client moves to self-guided, keeping the plans they already have. */
export async function switchToSelfGuided() {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "client" || profile.status !== "trial") redirect("/app");
  const { data, error } = await supabase.rpc("start_self_guided");
  // Adam: no more than 15 working sets a workout (needs 0043_self_guided_sets.sql; harmless before it).
  await supabase.rpc("trim_my_programme");
  if (error) {
    console.error("start_self_guided", error);
    redirect("/app/join-coaching?self=error");
  }
  redirect(data === "started" ? "/app/subscribe" : `/app/join-coaching?self=${data}`);
}

/** Yes to the maintenance fortnight a review offered. */
export async function takeBreak() {
  const { user, profile } = await requireProfile();
  if (profile.status !== "self_guided") redirect("/app");
  const r = await startBreak(user.id);
  revalidatePath("/app", "layout");
  redirect(r.error ? `/app/checkin?break=${encodeURIComponent(r.error)}` : "/app/checkin?break=ok");
}

/** For the "add your card" banner: is their subscription live yet? */
export async function subscriptionActive() {
  const { supabase, user, profile } = await requireProfile();
  if (profile.status !== "self_guided") return true;
  const { data } = await supabase.from("subscriptions").select("status, past_due_since").eq("client_id", user.id).maybeSingle();
  const ok = subscriptionOk(data);
  if (ok) revalidatePath("/app", "layout");
  return ok;
}

/** Reminder emails (check-in due, no weigh-ins) on or off. Needs 0048_reminders.sql. */
export async function setReminderEmails(form: FormData) {
  const { supabase } = await requireProfile();
  await supabase.rpc("set_reminder_emails", { on_off: form.get("on") === "1" });
  revalidatePath("/app/subscribe");
}
