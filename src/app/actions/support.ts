"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClientView, requireCoach } from "@/lib/auth";
import { CATEGORIES, TOPICS, helpPlanFor, usesSupportForm } from "@/lib/help";
import { emailClientReply, emailCoachAboutRequest } from "@/lib/support-server";
import { getBrand } from "@/lib/brand-server";

const uuid = z.string().uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const firstName = (n: string | null | undefined) => (n ?? "").split(" ")[0];

/** A missing table means SQL 0049 hasn't been run yet. */
const needsSql = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || /relation .* does not exist|schema cache/i.test(e.message ?? ""));

// ---------- Client ----------

/** Self-guided or trial client sends a new support request. */
export async function sendSupportRequest(form: FormData) {
  const { supabase, user, profile, mode } = await requireClientView();
  if (mode !== "client" || !usesSupportForm(helpPlanFor(profile.status))) redirect("/app/help");
  const topic = z.enum(TOPICS.map((t) => t.value) as [string, ...string[]]).safeParse(form.get("topic"));
  const body = z.string().trim().min(10).max(4000).safeParse(form.get("body"));
  if (!topic.success) redirect("/app/help/contact?error=topic");
  if (!body.success) redirect("/app/help/contact?error=body");
  const firstLine = body.data.split("\n")[0].trim();
  const subject = firstLine.length > 80 ? firstLine.slice(0, 77).trimEnd() + "…" : firstLine;
  const { data: req, error } = await supabase.from("support_requests").insert({ client_id: user.id, topic: topic.data, subject }).select("id").single();
  if (error || !req) redirect(`/app/help/contact?error=${needsSql(error) ? "sql" : "save"}`);
  const { error: mErr } = await supabase.from("support_messages").insert({ request_id: req.id, sender_id: user.id, body: body.data });
  if (mErr) {
    await supabase.from("support_requests").delete().eq("id", req.id);
    redirect("/app/help/contact?error=save");
  }
  await emailCoachAboutRequest(req.id as string, profile.full_name || "A client", subject, body.data);
  revalidatePath("/coach/support");
  redirect(`/app/help/requests/${req.id}?sent=1`);
}

/** The client adds to their own request (opens it again for Adam). */
export async function sendSupportFollowUp(form: FormData) {
  const { supabase, user, profile, mode } = await requireClientView();
  const id = uuid.safeParse(form.get("request_id"));
  if (!id.success || mode !== "client") redirect("/app/help/requests");
  const back = `/app/help/requests/${id.data}`;
  const body = text(4000).safeParse(form.get("body"));
  if (!body.success) redirect(`${back}?error=body`);
  const { data: req } = await supabase.from("support_requests").select("id, subject").eq("id", id.data).eq("client_id", user.id).maybeSingle();
  if (!req) redirect("/app/help/requests");
  const { error } = await supabase.from("support_messages").insert({ request_id: id.data, sender_id: user.id, body: body.data });
  if (error) redirect(`${back}?error=save`);
  await emailCoachAboutRequest(id.data, profile.full_name || "A client", req.subject as string, body.data, true);
  revalidatePath("/coach/support");
  redirect(`${back}?sent=1`);
}

/** "All sorted, thanks." */
export async function closeOwnRequest(form: FormData) {
  const { supabase, user, mode } = await requireClientView();
  const id = uuid.safeParse(form.get("request_id"));
  if (!id.success || mode !== "client") redirect("/app/help/requests");
  await supabase.from("support_requests").update({ status: "closed", updated_at: new Date().toISOString() }).eq("id", id.data).eq("client_id", user.id);
  revalidatePath("/coach/support");
  redirect(`/app/help/requests/${id.data}?closed=1`);
}

// ---------- Coach ----------

/** Adam replies. It shows in the client's app and goes to their email. Optionally starts a help article from it. */
export async function replyToSupport(form: FormData) {
  const { COACH_NAME } = await getBrand();
  const { supabase, user } = await requireCoach();
  const id = uuid.safeParse(form.get("request_id"));
  if (!id.success) redirect("/coach/support");
  const back = `/coach/support?id=${id.data}`;
  const body = text(4000).safeParse(form.get("body"));
  if (!body.success) redirect(`${back}&error=body`);
  const { data: req } = await supabase.from("support_requests").select("id, subject, client_id, profiles(full_name, status)").eq("id", id.data).maybeSingle();
  if (!req) redirect("/coach/support");
  const { error } = await supabase.from("support_messages").insert({ request_id: id.data, sender_id: user.id, body: body.data });
  if (error) redirect(`${back}&error=save`);
  const client = req.profiles as unknown as { full_name: string | null; status: string } | null;
  await emailClientReply(req.client_id as string, firstName(client?.full_name), req.subject as string, body.data, id.data);
  revalidatePath("/coach/support");
  revalidatePath("/app/help/requests");
  if (form.get("make_article") === "1") {
    const plan = helpPlanFor(client?.status ?? "self_guided");
    const { data: art } = await supabase
      .from("help_articles")
      .insert({ title: (req.subject as string).replace(/\?*$/, "?").slice(0, 120), body: body.data.replace(/^Hi [^,\n]+,\s*/i, "").replace(new RegExp(`\\s*${COACH_NAME}\\s*$`, "i"), "").slice(0, 6000) || body.data, plans: [plan], published: false })
      .select("id")
      .single();
    if (art) redirect(`/coach/support/articles?edit=${art.id}&from=reply`);
  }
  redirect(`${back}&sent=1`);
}

/** Close or reopen a request. */
export async function setSupportStatus(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("request_id"));
  const status = z.enum(["open", "answered", "closed"]).safeParse(form.get("status"));
  if (!id.success || !status.success) redirect("/coach/support");
  await supabase.from("support_requests").update({ status: status.data, updated_at: new Date().toISOString() }).eq("id", id.data);
  revalidatePath("/coach/support");
  redirect(`/coach/support?id=${id.data}`);
}

export async function addSavedReply(form: FormData) {
  const { supabase } = await requireCoach();
  const title = text(80).safeParse(form.get("title"));
  const body = text(4000).safeParse(form.get("body"));
  if (!title.success || !body.success) redirect("/coach/support?saved_error=1#saved");
  const { error } = await supabase.from("support_saved_replies").insert({ title: title.data, body: body.data });
  revalidatePath("/coach/support");
  redirect(`/coach/support?${error ? "saved_error=1" : "saved=1"}#saved`);
}

export async function deleteSavedReply(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) await supabase.from("support_saved_replies").delete().eq("id", id.data);
  revalidatePath("/coach/support");
  redirect("/coach/support#saved");
}

/** Add or update one of Adam's own help articles. */
export async function saveHelpArticle(form: FormData) {
  const { supabase } = await requireCoach();
  const id = form.get("id") ? uuid.safeParse(form.get("id")) : null;
  const title = text(120).safeParse(form.get("title"));
  const body = text(6000).safeParse(form.get("body"));
  const category = z.enum(CATEGORIES.map((c) => c.key) as [string, ...string[]]).safeParse(form.get("category"));
  const plans = form.getAll("plans").map(String).filter((p) => p === "self" || p === "coached" || p === "trial");
  const keywords = String(form.get("keywords") ?? "").slice(0, 300);
  const published = form.get("published") === "1";
  const back = id?.success ? `/coach/support/articles?edit=${id.data}` : "/coach/support/articles?new=1";
  if ((id && !id.success) || !title.success || !body.success || !category.success) redirect(`${back}&error=fields`);
  if (!plans.length) redirect(`${back}&error=plans`);
  const row = { title: title.data, body: body.data, category: category.data, plans, keywords, published, updated_at: new Date().toISOString() };
  const { error } = id?.success ? await supabase.from("help_articles").update(row).eq("id", id.data) : await supabase.from("help_articles").insert(row);
  if (error) redirect(`${back}&error=${needsSql(error) ? "sql" : "save"}`);
  revalidatePath("/app/help");
  revalidatePath("/coach/support/articles");
  redirect("/coach/support/articles?saved=1");
}

export async function deleteHelpArticle(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (id.success) await supabase.from("help_articles").delete().eq("id", id.data);
  revalidatePath("/app/help");
  redirect("/coach/support/articles?deleted=1");
}
