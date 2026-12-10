// Custom forms (0088), server side: loading, photo links, and the daily job (repeats + due-day reminder emails).
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeBrand, type BrandRow } from "@/lib/brand";
import { emailReady, sendEmail } from "@/lib/email";
import { addDays, todayIn } from "@/lib/nutrition";
import { FORMS_BUCKET, type FormQuestion, type SendRow } from "@/lib/forms";

export const SEND_COLS = "id, client_id, form_id, title, intro, message, questions, answers, status, due_on, checkin_id, submitted_at, seen_at, created_at";

/** True when 0088 hasn't been run yet (no tables), so pages can say so instead of erroring. */
export const formsNeedSql = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/.test(e.message ?? ""));

/** Signed links for every photo answer in these sends. */
export async function signFormPhotos(supabase: SupabaseClient, sends: Pick<SendRow, "questions" | "answers">[]) {
  const paths = sends.flatMap((s) => s.questions.filter((q) => q.type === "photo").flatMap((q) => (Array.isArray(s.answers?.[q.id]) ? (s.answers[q.id] as string[]) : [])));
  const out: Record<string, string> = {};
  if (!paths.length) return out;
  const { data } = await supabase.storage.from(FORMS_BUCKET).createSignedUrls(paths, 3600);
  data?.forEach((d) => d.path && d.signedUrl && (out[d.path] = d.signedUrl));
  return out;
}

/** The client's forms waiting to be filled in, oldest due first. */
export async function openFormsFor(supabase: SupabaseClient, clientId: string) {
  const { data } = await supabase
    .from("form_sends")
    .select("id, title, questions, due_on, message, answers, created_at")
    .eq("client_id", clientId)
    .eq("status", "open")
    .order("due_on", { ascending: true, nullsFirst: false })
    .order("created_at");
  return (data ?? []) as Pick<SendRow, "id" | "title" | "questions" | "due_on" | "message" | "answers" | "created_at">[];
}

/** Forms asked at the client's check-in (newest questions from the form itself). */
export async function checkinFormsFor(supabase: SupabaseClient, clientId: string) {
  const { data: links, error } = await supabase.from("form_checkin_clients").select("form_id").eq("client_id", clientId);
  if (error || !links?.length) return [];
  const { data } = await supabase.from("forms").select("id, title, questions").in("id", links.map((l) => l.form_id));
  return ((data ?? []) as { id: string; title: string; questions: FormQuestion[] }[]).filter((f) => f.questions?.length);
}

const fmtDue = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/**
 * Once a day: send the next copy of every repeat that's due, then email clients whose form is due today and
 * still open (one email each). Uses the service key, so it reaches every coach's clients.
 */
export async function runFormsJob(db: SupabaseClient, dry = false) {
  const utcToday = new Date().toISOString().slice(0, 10);
  const made: string[] = [];
  const reminded: { client: string; ok: boolean; why?: string }[] = [];

  // 1. Repeats. Due by tomorrow in UTC covers every time zone; each client's own date decides.
  const { data: reps, error } = await db.from("form_repeats").select("id, coach_id, form_id, client_id, every_weeks, due_days, message, next_on").lte("next_on", addDays(utcToday, 1));
  if (error) return { error: `form_repeats: ${error.message} (has 0088_custom_forms.sql been run?)` };
  if (reps?.length) {
    const [{ data: forms }, { data: people }] = await Promise.all([
      db.from("forms").select("id, title, intro, questions").in("id", [...new Set(reps.map((r) => r.form_id))]),
      db.from("profiles").select("id, time_zone, status").in("id", [...new Set(reps.map((r) => r.client_id))]),
    ]);
    const form = new Map((forms ?? []).map((f) => [f.id as string, f]));
    const person = new Map((people ?? []).map((p) => [p.id as string, p]));
    for (const r of reps) {
      const p = person.get(r.client_id);
      const f = form.get(r.form_id);
      const today = todayIn((p?.time_zone as string | null) ?? null);
      if (r.next_on > today) continue;
      // Move the next date past today whatever happens, so a paused or ended client isn't retried daily.
      let next = r.next_on as string;
      while (next <= today) next = addDays(next, r.every_weeks * 7);
      if (dry) {
        made.push(r.client_id);
        continue;
      }
      await db.from("form_repeats").update({ next_on: next }).eq("id", r.id);
      if (!p || !f || !["active", "self_guided", "trial"].includes(p.status as string) || !(f.questions as unknown[])?.length) continue;
      // Skip if last time's copy is still unanswered: no pile-up of the same form.
      const { count } = await db.from("form_sends").select("id", { count: "exact", head: true }).eq("form_id", r.form_id).eq("client_id", r.client_id).eq("status", "open");
      if (count) continue;
      const { error: e } = await db.from("form_sends").insert({
        coach_id: r.coach_id,
        client_id: r.client_id,
        form_id: r.form_id,
        title: f.title,
        intro: f.intro,
        message: r.message,
        questions: f.questions,
        due_on: r.due_days != null ? addDays(today, r.due_days) : null,
      });
      if (!e) made.push(r.client_id);
      else console.error("[forms job] repeat", r.id, e.message);
    }
  }

  // 2. Due-day reminder emails.
  if (!dry && !emailReady()) return { made, reminded, skipped: "RESEND_API_KEY not set, so no reminder emails" };
  const { data: due } = await db
    .from("form_sends")
    .select("id, coach_id, client_id, title, due_on")
    .eq("status", "open")
    .is("reminded_on", null)
    .gte("due_on", addDays(utcToday, -1))
    .lte("due_on", addDays(utcToday, 1));
  if (due?.length) {
    const [{ data: people }, { data: coaches }] = await Promise.all([
      db.from("profiles").select("id, full_name, time_zone, status").in("id", [...new Set(due.map((d) => d.client_id))]),
      db.from("coaches").select("*").in("id", [...new Set(due.map((d) => d.coach_id))]),
    ]);
    const person = new Map((people ?? []).map((p) => [p.id as string, p]));
    const coach = new Map((coaches ?? []).map((c) => [c.id as string, c]));
    for (const s of due) {
      const p = person.get(s.client_id);
      if (!p || p.status === "ended" || todayIn(p.time_zone as string | null) !== s.due_on) continue;
      const brand = makeBrand(coach.get(s.coach_id) as Partial<BrandRow> | undefined);
      const first = ((p.full_name as string | null) ?? "").split(" ")[0] || "there";
      const link = `https://${brand.SITE_DOMAIN}/app/forms/${s.id}`;
      const subject = `Quick reminder: ${s.title}`;
      const text = `Hi ${first},\n\n${brand.COACH_NAME} asked you to fill in "${s.title}" by today (${fmtDue(s.due_on)}). It only takes a few minutes, and anything you've already answered is saved.\n\n${link}\n\nThanks!`;
      if (dry) {
        reminded.push({ client: s.client_id, ok: true, why: subject });
        continue;
      }
      const { data: u } = await db.auth.admin.getUserById(s.client_id);
      const to = u?.user?.email;
      if (!to) {
        reminded.push({ client: s.client_id, ok: false, why: "no email" });
        continue;
      }
      const res = await sendEmail(to, subject, text, brand);
      // Marked either way, so a failing address isn't emailed every run.
      await db.from("form_sends").update({ reminded_on: s.due_on }).eq("id", s.id);
      reminded.push({ client: s.client_id, ok: res.ok, why: res.why });
    }
  }
  return { made, reminded };
}
