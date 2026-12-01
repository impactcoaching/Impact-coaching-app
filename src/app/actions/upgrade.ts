"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { stripe, stripeReady, type StripeSubscription } from "@/lib/stripe";
import { saveSubscription } from "@/lib/subscription-sync";
import { PLANS } from "@/lib/trial";

const missingSql = (code?: string) => code === "PGRST202" || code === "42883" || code === "42P01" || code === "PGRST205";

/** A self-guided client asks to join coaching. Nothing is paid here; their £29 carries on until Adam accepts. */
export async function requestCoaching(form: FormData) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "client" || profile.status !== "self_guided") redirect("/app");
  const plan = form.get("plan") === "prep" ? "prep" : "lifestyle";
  const note = String(form.get("note") ?? "").slice(0, 1000);
  const { data, error } = await supabase.rpc("request_coaching", { p_plan: plan, p_note: note });
  if (error) {
    console.error("requestCoaching", error);
    redirect(`/app/join-coaching?ask=${missingSql(error.code) ? "sql" : "error"}`);
  }
  revalidatePath("/app", "layout");
  redirect(data === "sent" || data === "already" ? "/app/join-coaching" : "/app/join-coaching?ask=error");
}

export async function cancelCoachingRequest() {
  const { supabase } = await requireProfile();
  const { error } = await supabase.rpc("cancel_coaching_request");
  if (error) console.error("cancelCoachingRequest", error);
  revalidatePath("/app", "layout");
  redirect("/app/join-coaching");
}

/** "Not now" on the Home card: hidden for 8 weeks. */
export async function snoozeUpgrade() {
  const { supabase } = await requireProfile();
  const { error } = await supabase.rpc("snooze_upgrade_prompt");
  if (error) console.error("snoozeUpgrade", error);
  revalidatePath("/app");
}

/**
 * Adam's Accept: they become a coaching client, and their self-guided Stripe subscription stops straight away so they
 * never pay twice. Coaching itself is paid by bank transfer, as usual.
 */
export async function acceptCoaching(form: FormData) {
  const { supabase, user } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) redirect("/coach/self-guided?ask=error");
  const { data: req } = await supabase.from("coaching_requests").select("plan").eq("client_id", id.data).eq("status", "open").maybeSingle();
  const { data, error } = await supabase.rpc("coach_accept_coaching", { client: id.data });
  if (error) {
    console.error("acceptCoaching", error);
    redirect(`/coach/self-guided?ask=${missingSql(error.code) ? "sql" : "error"}`);
  }
  if (data !== "accepted") redirect("/coach/self-guided?ask=error");

  // Stop the £29. If Stripe can't be reached, Adam is told to cancel it in Stripe himself.
  let stopped = true;
  const { data: sub } = await supabase.from("subscriptions").select("stripe_subscription_id, status").eq("client_id", id.data).maybeSingle();
  if (sub?.stripe_subscription_id && sub.status !== "canceled" && sub.status !== "incomplete_expired") {
    stopped = false;
    if (stripeReady()) {
      try {
        const ended = await stripe<StripeSubscription>("DELETE", `subscriptions/${sub.stripe_subscription_id}`);
        await saveSubscription(ended, id.data).catch((e) => console.error("acceptCoaching save", e));
        stopped = true;
      } catch (err) {
        console.error("acceptCoaching stripe", err);
      }
    }
  }

  const { data: who } = await supabase.from("profiles").select("full_name").eq("id", id.data).maybeSingle();
  const first = (who?.full_name ?? "").split(" ")[0] || "there";
  const planName = PLANS.find((p) => p.key === req?.plan)?.name ?? "coaching";
  await supabase.from("messages").insert({
    client_id: id.data,
    sender_id: user.id,
    body: `Welcome to ${planName}, ${first}! Your self-guided subscription has stopped, so the £29 won't be taken again. Everything you've logged is still here. I'll be in touch about getting you set up, and you can message me here any time.`,
  });
  revalidatePath("/coach", "layout");
  redirect(`/coach/self-guided?ask=${stopped ? "accepted" : "stripe"}`);
}

/** "Not right now": the request closes and they stay on self-guided. Adam can email them himself. */
export async function declineCoaching(form: FormData) {
  const { supabase } = await requireCoach();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) redirect("/coach/self-guided?ask=error");
  const { error } = await supabase.from("coaching_requests").update({ status: "declined", decided_at: new Date().toISOString() }).eq("client_id", id.data).eq("status", "open");
  if (error) console.error("declineCoaching", error);
  revalidatePath("/coach", "layout");
  redirect(error ? "/coach/self-guided?ask=error" : "/coach/self-guided?ask=declined");
}
