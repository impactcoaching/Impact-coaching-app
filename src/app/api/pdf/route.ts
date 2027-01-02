// PDF of a client's plan: /api/pdf?client=<id>&kind=programme|workout|full|week[&workout=<id>][&programme=<id>][&theme=light|dark]
// kind=week is the next 7 days of food: [&from=YYYY-MM-DD][&picks=<date.meal.option_...>]
// The coach can download any of his clients' plans (and his own). A client can only download their own,
// and only what's live for them (row level security enforces that too).
import path from "node:path";
import { createElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { needsSecondStep } from "@/lib/mfa";
import { needsGpCheck } from "@/lib/trial-server";
import type { Profile } from "@/lib/auth";
import { PlanPdf, registerPdfFonts } from "@/lib/pdf/PlanPdf";
import { loadPdfData } from "@/lib/pdf/load";
import { GymPlanPdf } from "@/lib/pdf/GymPlanPdf";
import { loadGymPlan } from "@/lib/pdf/gym-plan";
import { isDate } from "@/lib/nutrition";
import { getBrand } from "@/lib/brand-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Query = z.object({
  client: z.string().uuid(),
  kind: z.enum(["programme", "workout", "full", "week"]),
  workout: z.string().uuid().nullish(),
  programme: z.string().uuid().nullish(),
  from: z.string().refine(isDate).nullish(),
  picks: z.string().max(4000).nullish(),
  theme: z.enum(["light", "dark"]).catch("light"),
});

const KIND_NAME = { programme: "Programme", workout: "Workout", full: "Full plan", week: "Week of food" } as const;

function fail(status: number, message: string) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

function pdfResponse(pdf: Buffer, name: string) {
  const ascii = name.replace(/[^\w .,()-]+/g, "").replace(/\s+/g, " ");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET(req: Request) {
  const brand = await getBrand();
  const sp = new URL(req.url).searchParams;
  const q = Query.safeParse({
    client: sp.get("client"),
    kind: sp.get("kind"),
    workout: sp.get("workout"),
    programme: sp.get("programme"),
    from: sp.get("from"),
    picks: sp.get("picks"),
    theme: sp.get("theme") ?? "light",
  });
  if (!q.success) return fail(400, "That link isn't quite right. Please go back and try again.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "Please sign in first.");
  if (await needsSecondStep(supabase, user)) return fail(401, "Please enter the code from your authenticator app first.");
  const { data: me } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  if (!me) return fail(401, "Please sign in first.");

  const asCoach = me.role === "coach";
  if (asCoach) {
    // Only the coach's own clients, or himself.
    if (q.data.client !== me.id) {
      const { data: c } = await supabase.from("profiles").select("id").eq("id", q.data.client).eq("role", "client").maybeSingle();
      if (!c) return fail(404, "Couldn't find that client.");
    }
  } else {
    if (q.data.client !== me.id) return fail(403, "You can only download your own plan.");
    if (me.status === "signing_up" || me.status === "ended") return fail(403, "Your plan isn't available to download.");
    if (q.data.kind !== "full" && q.data.kind !== "week" && (await needsGpCheck(supabase, me))) return fail(403, "Your workouts unlock once you've confirmed your GP check in the Train tab.");
  }

  const p = q.data;
  const viewer = me;
  const stage = { now: "reading the plan" };
  try {
    return await build();
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    console.error(`[pdf] failed while ${stage.now}`, { client: p.client, kind: p.kind, theme: p.theme }, err);
    // The coach sees the technical reason so he can pass it on. Clients get a plain message.
    const detail = asCoach ? ` (${stage.now}: ${err.message.slice(0, 160)})` : "";
    return fail(500, `Sorry, something went wrong making the PDF. Please try again in a minute.${detail}`);
  }

  async function build() {
  const data = await loadPdfData(supabase, {
    kind: p.kind,
    theme: p.theme,
    clientId: p.client,
    asCoach,
    workoutId: p.workout,
    programmeId: p.programme,
    from: p.from,
    picks: p.picks,
    own: asCoach && p.client === viewer.id,
    hideTraining: !asCoach && (await needsGpCheck(supabase, viewer)),
  });
  if (!data) return fail(404, "There's nothing to put in this PDF yet.");

  stage.now = "loading the fonts";
  registerPdfFonts(path.join(process.cwd(), "src/lib/pdf/fonts"));
  stage.now = "laying out the pages";
  const doc = createElement(PlanPdf, { data: { ...data, brand } }) as unknown as React.ReactElement<DocumentProps>;
  const pdf = await renderToBuffer(doc);

  const what = p.kind === "workout" && data.workout ? data.workout.name : KIND_NAME[p.kind];
  return pdfResponse(pdf, `${brand.BRAND_SHORT} - ${data.clientName} - ${what}.pdf`);
  }
}

const typed = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const GymPlan = z.object({
  template: z.string().uuid(),
  name: typed(60),
  goal: typed(160),
  measure: typed(160),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).transform((v) => v || null),
});

/**
 * The printed 4-week gym plan, from a programme template: POST { template, name, start, goal, measure }. Coach only (row level
 * security keeps it to their own templates). A POST so the person's name and goal never land in a web address or a log.
 */
export async function POST(req: Request) {
  const q = GymPlan.safeParse(await req.json().catch(() => null));
  if (!q.success) return fail(400, "Something wasn't right there. Check what you typed and try again.");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "Please sign in first.");
  if (await needsSecondStep(supabase, user)) return fail(401, "Please enter the code from your authenticator app first.");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single<Pick<Profile, "role">>();
  if (me?.role !== "coach") return fail(403, "Only a coach can print this.");
  try {
    const [brand, data] = await Promise.all([getBrand(), loadGymPlan(supabase, { ...q.data, templateId: q.data.template })]);
    if (!data) return fail(404, "Add some exercises to the plan first, then print it.");
    registerPdfFonts(path.join(process.cwd(), "src/lib/pdf/fonts"));
    const doc = createElement(GymPlanPdf, { data: { ...data, brand } }) as unknown as React.ReactElement<DocumentProps>;
    return pdfResponse(await renderToBuffer(doc), `${[brand.BRAND_SHORT, data.planName, data.personName].filter(Boolean).join(" - ")}.pdf`);
  } catch (e) {
    console.error("[pdf] gym plan failed", { template: q.data.template }, e);
    return fail(500, "Sorry, something went wrong making the plan. Please try again in a minute.");
  }
}
