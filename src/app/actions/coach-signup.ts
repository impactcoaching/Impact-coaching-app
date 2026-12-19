"use server";

// Coaches signing up for the app (0080): an account, their business and web address, then a card on Stripe's
// own page for the free month, then monthly or yearly. Card details never touch this app.
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireCoachAnyAccess, requireProfileAnyAccess } from "@/lib/auth";
import { getBrand, siteOrigin } from "@/lib/brand-server";
import { AGREEMENT_VERSION, COACH_PLAN, RESERVED_SLUGS, SLUG_RE, asInterval, type CoachInterval } from "@/lib/coach-billing";
import { coachStripeReady, coachYearlyReady, createCoachBusiness, loadCoachBilling, slugFree } from "@/lib/coach-billing-server";
import { stripe } from "@/lib/stripe";
import { adminClient } from "@/lib/supabase/admin";

export type CoachSignupState = { error?: string; ok?: string; field?: string } | undefined;

const schema = z.object({
  full_name: z.string().trim().min(2, "Enter your name").max(80),
  business_name: z.string().trim().min(2, "Enter your business name").max(60),
  slug: z.string().trim().toLowerCase(),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(10, "Use at least 10 characters for your password").max(200),
  plan: z.enum(["month", "year"]).default("month"),
  agree: z.literal("on", { message: "Please read and agree to the Coach Agreement to carry on" }),
});

/** Live check from the sign-up form: is this web address free? */
export async function checkSlug(slug: string): Promise<{ ok: boolean; why?: string }> {
  const s = slug.trim().toLowerCase();
  if (!SLUG_RE.test(s)) return { ok: false, why: "3 to 30 letters, numbers or dashes, starting and ending with a letter or number." };
  if (RESERVED_SLUGS.has(s)) return { ok: false, why: "That one's reserved. Try another." };
  const free = await slugFree(s);
  if (free === null) return { ok: true };
  return free ? { ok: true } : { ok: false, why: "That one's taken. Try another." };
}

export async function startCoachSignup(_: CoachSignupState, form: FormData): Promise<CoachSignupState> {
  const { IS_IMPACT, BRAND_NAME, ACCENT } = await getBrand();
  if (!IS_IMPACT) return { error: "Coach sign-up isn't available here." };
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0] ?? "") };
  const d = parsed.data;
  const slug = await checkSlug(d.slug);
  if (!slug.ok) return { error: `Web address: ${slug.why}`, field: "slug" };
  if (!adminClient()) return { error: "Coach sign-up isn't switched on yet. Please get in touch instead." };

  const supabase = await createClient();
  const site = await siteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: d.email,
    password: d.password,
    options: {
      // "signup: coach" keeps them out of every business until theirs is made (0080's handle_new_user).
      data: { full_name: d.full_name, first_name: d.full_name.trim().split(/\s+/)[0], brand: BRAND_NAME, accent: ACCENT, signup: "coach", business_name: d.business_name, slug: d.slug, plan: d.plan, agreement_version: AGREEMENT_VERSION },
      emailRedirectTo: `${site}/auth/callback?next=/coaches/finish`,
    },
  });
  if (error) return { error: error.message };
  // Supabase says nothing when the email already has an account (so addresses can't be guessed): no identities.
  if (data.user && !data.user.identities?.length) return { error: "That email already has an account. Sign in instead, or use another email." };
  if (!data.session) return { ok: "Check your email for a link to confirm your address. It brings you straight back here to add your card." };
  redirect("/coaches/finish");
}

/** After the email link (or straight after sign-up): make their business, then on to Stripe for the card. */
export async function finishCoachSignup(form?: FormData) {
  const { user, profile } = await requireProfileAnyAccess();
  const plan = asInterval(form?.get("plan") ?? user.user_metadata?.plan);
  const WELCOME = "/coaches/welcome?session_id={CHECKOUT_SESSION_ID}";
  const BACK = "/coaches/finish?cancelled=1";
  // Business made earlier but the card step was skipped: straight to the card.
  if (profile.role === "coach") await goToCheckout(profile.coach_id ?? "", user.email ?? null, WELCOME, BACK, plan);
  const m = user.user_metadata ?? {};
  if (m.signup !== "coach" || profile.coach_id !== null) redirect("/app");
  const res = await createCoachBusiness({
    userId: user.id,
    email: user.email ?? "",
    fullName: String(m.full_name ?? profile.full_name ?? ""),
    businessName: String(m.business_name ?? "My coaching"),
    slug: String(m.slug ?? ""),
    agreementVersion: typeof m.agreement_version === "string" ? m.agreement_version : AGREEMENT_VERSION,
  });
  if (!res.ok) {
    console.error("[coach-signup]", res.error);
    // A short reason on the page too, so a failed sign-up can be sorted without digging through server logs.
    const why = encodeURIComponent((res.why ?? "").replace(/\s+/g, " ").trim().slice(0, 140));
    redirect(res.error.includes("0080") ? "/coaches/finish?error=sql" : `/coaches/finish?error=business${why ? `&why=${why}` : ""}`);
  }
  // Still on the main address here: back to a welcome page that points them to their own app.
  await goToCheckout(user.id, user.email ?? null, WELCOME, BACK, plan);
}

async function goToCheckout(coachId: string, email: string | null, success: string, cancel: string, plan: CoachInterval = "month") {
  if (!coachStripeReady()) redirect(`${cancel.split("?")[0]}?error=setup`);
  const billing = await loadCoachBilling(coachId);
  if (!billing || billing.is_owner) redirect("/coach");
  // Yearly before its Stripe price exists falls back to monthly rather than failing.
  const price = plan === "year" && coachYearlyReady() ? process.env.STRIPE_PRICE_COACH_ANNUAL : process.env.STRIPE_PRICE_COACH;
  const origin = await siteOrigin();
  let url: string | undefined;
  try {
    const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      line_items: { 0: { price, quantity: 1 } },
      client_reference_id: coachId,
      ...(billing.stripe_customer_id ? { customer: billing.stripe_customer_id } : email ? { customer_email: email } : {}),
      payment_method_collection: "always",
      allow_promotion_codes: true,
      subscription_data: {
        metadata: { kind: "coach", coach_id: coachId },
        // The free month, once per business, on the monthly plan only. Yearly is paid in full today.
        ...(billing.trial_used || plan === "year" ? {} : { trial_period_days: COACH_PLAN.trialDays }),
      },
      metadata: { kind: "coach", coach_id: coachId },
      success_url: `${origin}${success}`,
      cancel_url: `${origin}${cancel}`,
    });
    url = session.url;
  } catch (err) {
    console.error("[coach-checkout]", err);
  }
  if (!url) redirect(`${cancel.split("?")[0]}?error=stripe`);
  redirect(url);
}

/** Billing page: add a card (first time, or after cancelling). */
export async function coachCheckout(form: FormData) {
  const { user, profile } = await requireCoachAnyAccess();
  if (!profile.coach_id) redirect("/coach");
  await goToCheckout(profile.coach_id, user.email ?? null, "/coach/billing?session_id={CHECKOUT_SESSION_ID}", "/coach/billing?cancelled=1", asInterval(form.get("plan")));
}

/** Stripe's own page to change card, see invoices or cancel. */
export async function openCoachBilling() {
  const { profile } = await requireCoachAnyAccess();
  const billing = await loadCoachBilling(profile.coach_id);
  if (!billing?.stripe_customer_id) redirect("/coach/billing");
  let url: string | undefined;
  try {
    const session = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer: billing.stripe_customer_id, return_url: `${await siteOrigin()}/coach/billing` });
    url = session.url;
  } catch (err) {
    console.error("[coach-portal]", err);
  }
  if (!url) redirect("/coach/billing?error=stripe");
  redirect(url);
}
