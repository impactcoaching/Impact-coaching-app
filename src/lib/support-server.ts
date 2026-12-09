import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { fromDb, type HelpItem } from "@/lib/help";
import { siteUrl } from "@/lib/stripe";
import { getBrand } from "@/lib/brand-server";

/** Adam's own published help articles (0049). Empty before that SQL. */
export async function loadExtraArticles(supabase: SupabaseClient, includeDrafts = false): Promise<HelpItem[]> {
  let q = supabase.from("help_articles").select("id, title, body, category, plans, keywords, published").order("created_at");
  if (!includeDrafts) q = q.eq("published", true);
  const { data, error } = await q;
  if (error || !data) return [];
  return data.map((r) => fromDb(r as never));
}

const site = () => siteUrl().replace(/\/$/, "");

/** Email Adam about a new request or a follow-up. One email each, never a real-time ping. Quietly does nothing without Resend. */
export async function emailCoachAboutRequest(requestId: string, who: string, subject: string, body: string, followUp = false) {
  try {
    let to = process.env.SUPPORT_EMAIL || "";
    const db = adminClient();
    if (!to && db) {
      const { data: coach } = await db.from("profiles").select("id").eq("role", "coach").limit(1).maybeSingle();
      if (coach) to = (await db.auth.admin.getUserById(coach.id as string)).data.user?.email ?? "";
    }
    if (!to) return;
    await sendEmail(
      to,
      `${followUp ? "Follow-up" : "Support request"} from ${who}: ${subject}`,
      `${who} wrote:\n\n${body.slice(0, 1500)}\n\nReply in the app: ${site()}/coach/support?id=${requestId}`,
    );
  } catch (e) {
    console.error("[support] coach email", e);
  }
}

/** Email the client when Adam replies, so they don't have to keep checking. */
export async function emailClientReply(clientId: string, first: string, subject: string, body: string, requestId: string) {
  const { COACH_NAME } = await getBrand();
  try {
    const db = adminClient();
    if (!db) return;
    const to = (await db.auth.admin.getUserById(clientId)).data.user?.email;
    if (!to) return;
    await sendEmail(
      to,
      `${COACH_NAME} replied: ${subject}`,
      `Hi ${first || "there"},\n\n${body.slice(0, 3000)}\n\nSee it in your app, or reply there: ${site()}/app/help/requests/${requestId}`,
    );
  } catch (e) {
    console.error("[support] client email", e);
  }
}
