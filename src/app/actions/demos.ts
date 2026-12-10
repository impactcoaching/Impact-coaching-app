"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { youtubeEmbed, type Demo } from "@/lib/demos";
import { ALL_EQUIPMENT } from "@/lib/options";
import { inFolder } from "@/lib/paths";
import type { Exercise } from "@/lib/training";
import { probeWorkoutX, searchWorkoutX, workoutxCatalogue, workoutxMedia, workoutxReady, WorkoutXError, WX_ID, type WxExercise } from "@/lib/workoutx";
import { AUTO_SCORE, rankMatches } from "@/lib/wx-match";

const uuid = z.string().uuid();
const wxId = z.string().regex(WX_ID).nullable();
const BUCKET = "exercise-demos";

// ---------- anyone signed in: play a demo ----------

/** The demo to play for one exercise. Clients see the female or male model to match them, where WorkoutX has both. */
export async function getDemo(exerciseId: string): Promise<Demo> {
  const { supabase, user, profile } = await requireProfile();
  const id = uuid.safeParse(exerciseId);
  if (!id.success) return { kind: "none", reason: "That exercise wasn't found." };
  const { data: e } = await supabase.from("exercises").select("demo_path, wx_female, wx_male, demo_url").eq("id", id.data).maybeSingle();
  if (!e) return { kind: "none", reason: "That exercise wasn't found." };

  if (e.demo_path) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(e.demo_path, 6 * 3600);
    if (data?.signedUrl) return { kind: "video", src: data.signedUrl, poster: null, stock: false, watermarked: false };
  }

  if ((e.wx_female || e.wx_male) && workoutxReady()) {
    let order = [e.wx_female, e.wx_male];
    if (profile.role === "client") {
      const { data: intake } = await supabase.from("client_intake").select("sex").eq("client_id", user.id).maybeSingle();
      if (intake?.sex === "male") order = [e.wx_male, e.wx_female];
    }
    for (const wid of order.filter((x): x is string => Boolean(x))) {
      try {
        const m = await workoutxMedia(wid);
        if (m) return { kind: "video", src: m.mp4, poster: m.poster, stock: true, watermarked: m.watermarked };
      } catch {
        // fall through to the other model, then the link
      }
    }
  }

  const embed = youtubeEmbed(e.demo_url);
  if (embed) return { kind: "embed", src: embed.src, start: embed.start };
  if (e.demo_url) return { kind: "link", href: e.demo_url };
  return { kind: "none", reason: "The demo isn't loading just now. Try again in a minute." };
}

// ---------- coach: the Library ----------

const exerciseForm = z.object({
  name: z.string().trim().min(2, "Give it a name").max(80),
  muscle: z.string().trim().min(2, "Pick a muscle group").max(40),
  cues: z.string().trim().max(1000).optional(),
  demo_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Links need to start with https://")
    .optional(),
});

function readForm(form: FormData) {
  const parsed = exerciseForm.safeParse({
    name: form.get("name") ?? "",
    muscle: form.get("muscle") ?? "",
    cues: form.get("cues") ?? "",
    demo_url: form.get("demo_url") ?? "",
  });
  const equipment = form.getAll("equipment").map(String).filter((k) => (ALL_EQUIPMENT as string[]).includes(k));
  return { parsed, equipment };
}

type Result = { ok?: true; error?: string };

export async function createExercise(_: Result | null, form: FormData): Promise<Result> {
  const { supabase } = await requireCoach();
  const { parsed, equipment } = readForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { data, error } = await supabase
    .from("exercises")
    .insert({ name: parsed.data.name, muscle: parsed.data.muscle, equipment, cues: parsed.data.cues || null })
    .select("id")
    .single();
  if (error?.code === "23505") return { error: "There's already an exercise with that name." };
  if (error || !data) return { error: "That didn't save. Try again." };
  revalidatePath("/coach/library");
  redirect(`/coach/library/${data.id}`);
}

/** Add a new exercise straight from the workout builder's picker, without leaving the session. */
export async function quickAddExercise(input: { name: string; muscle: string; equipment: string[]; demo_url: string }): Promise<{ exercise?: Exercise; error?: string }> {
  const { supabase } = await requireCoach();
  const parsed = exerciseForm.safeParse({ name: input.name, muscle: input.muscle, cues: "", demo_url: input.demo_url });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const equipment = (Array.isArray(input.equipment) ? input.equipment : []).map(String).filter((k) => (ALL_EQUIPMENT as string[]).includes(k));
  const { data, error } = await supabase
    .from("exercises")
    .insert({ name: parsed.data.name, muscle: parsed.data.muscle, equipment, demo_url: parsed.data.demo_url || null })
    .select("id, name, muscle, equipment, demo_url, cues")
    .single();
  if (error?.code === "23505") return { error: "There's already an exercise with that name. Try searching for it." };
  if (error || !data) return { error: "That didn't save. Try again." };
  revalidatePath("/coach/library");
  return { exercise: data as Exercise };
}

export async function saveExercise(_: Result | null, form: FormData): Promise<Result> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "That exercise wasn't found." };
  const { parsed, equipment } = readForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await supabase
    .from("exercises")
    .update({ name: parsed.data.name, muscle: parsed.data.muscle, equipment, cues: parsed.data.cues || null, demo_url: parsed.data.demo_url || null })
    .eq("id", id.data);
  if (error?.code === "23505") return { error: "There's already an exercise with that name." };
  if (error) return { error: "That didn't save. Try again." };
  revalidatePath("/coach/library");
  revalidatePath(`/coach/library/${id.data}`);
  return { ok: true };
}

export async function deleteExercise(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("id"));
  const { data: e } = await supabase.from("exercises").select("demo_path").eq("id", id).maybeSingle();
  const { error } = await supabase.from("exercises").delete().eq("id", id);
  if (error) redirect(`/coach/library/${id}?error=in-use`);
  if (e?.demo_path) await supabase.storage.from(BUCKET).remove([e.demo_path]);
  revalidatePath("/coach/library");
  redirect("/coach/library");
}

/** After the browser uploads the coach's own video into exercise-demos/coach/, link it to the exercise. */
export async function setOwnVideo(exerciseId: string, path: string | null): Promise<Result> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(exerciseId);
  if (!id.success) return { error: "That exercise wasn't found." };
  if (path !== null && !inFolder(path, "coach")) return { error: "That upload didn't work. Try again." };
  const { data: before } = await supabase.from("exercises").select("demo_path").eq("id", id.data).maybeSingle();
  const { error } = await supabase.from("exercises").update({ demo_path: path }).eq("id", id.data);
  if (error) return { error: "That didn't save. Try again." };
  if (before?.demo_path && before.demo_path !== path) await supabase.storage.from(BUCKET).remove([before.demo_path]);
  revalidatePath("/coach/library");
  revalidatePath(`/coach/library/${id.data}`);
  return { ok: true };
}

export async function searchStock(q: string): Promise<{ results?: WxExercise[]; error?: string }> {
  await requireCoach();
  if (!workoutxReady()) return { error: "WorkoutX isn't set up yet. Add WORKOUTX_API_KEY in Vercel first." };
  const term = q.trim().slice(0, 60);
  if (term.length < 3) return { error: "Type at least 3 letters." };
  try {
    return { results: await searchWorkoutX(term, 10) };
  } catch (e) {
    return { error: e instanceof WorkoutXError ? e.message : "WorkoutX didn't answer. Try again in a minute." };
  }
}

export async function setStock(exerciseId: string, female: string | null, male: string | null): Promise<Result> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(exerciseId);
  const f = wxId.safeParse(female);
  const m = wxId.safeParse(male);
  if (!id.success || !f.success || !m.success) return { error: "That clip wasn't recognised." };
  const { data, error } = await supabase.from("exercises").update({ wx_female: f.data, wx_male: m.data, wx_auto: false }).eq("id", id.data).select("id");
  if (error) return { error: "That didn't save. Try again." };
  if (!data?.length) return { error: "This one's in the shared library, so its stock demo is set for you. Add your own video instead if you like." };
  revalidatePath("/coach/library");
  revalidatePath(`/coach/library/${id.data}`);
  return { ok: true };
}

type MatchRow = { id: string; name: string; muscle: string | null; equipment: string[] | null };

/**
 * Find stock clips for exercises that have none, against WorkoutX's whole list (fetched once and
 * cached for everyone, so a press costs a handful of requests at most). Strict: unsure ones are
 * left blank for the coach. Skips exercises with the coach's own video, since that plays first.
 * Works through 100 a call; the Library page calls again until remaining is 0.
 */
export async function autoMatchStock(skipIds: string[]): Promise<{ matched: number; missed: { id: string; name: string }[]; remaining: number; wait?: boolean; error?: string }> {
  const { supabase } = await requireCoach();
  const none = { matched: 0, missed: [], remaining: 0 };
  if (!workoutxReady()) return { ...none, error: "WorkoutX isn't set up yet. Add WORKOUTX_API_KEY in Vercel first." };
  const skip = new Set(skipIds.filter((x) => uuid.safeParse(x).success));
  let catalogue;
  try {
    catalogue = await workoutxCatalogue();
  } catch (err) {
    if (err instanceof WorkoutXError && err.status === 429) return { ...none, remaining: 1, wait: true };
    return { ...none, error: err instanceof WorkoutXError ? err.message : "WorkoutX didn't answer. Try again in a minute." };
  }
  if (!catalogue.length) return { ...none, error: "WorkoutX sent back an empty list. Try again in a minute." };
  // The platform owner does the shared library for everyone; other coaches their own rows and their clients'.
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  let query = supabase.from("exercises").select("id, name, muscle, equipment").is("demo_path", null).is("wx_female", null).is("wx_male", null);
  if (isAdmin !== true) query = query.or("coach_id.not.is.null,owner_id.not.is.null");
  const { data } = await query.order("name");
  const todo = ((data ?? []) as unknown as MatchRow[]).filter((e) => !skip.has(e.id));
  let matched = 0;
  const missed: { id: string; name: string }[] = [];
  const batch = todo.slice(0, 100);
  for (const e of batch) {
    const [best] = rankMatches(e, catalogue, 1);
    if (!best || best.score < AUTO_SCORE || (!best.female && !best.male)) {
      missed.push({ id: e.id, name: e.name });
      continue;
    }
    const { data: saved } = await supabase.from("exercises").update({ wx_female: best.female, wx_male: best.male, wx_auto: true }).eq("id", e.id).select("id");
    if (saved?.length) matched++;
    else missed.push({ id: e.id, name: e.name });
  }
  revalidatePath("/coach/library");
  return { matched, missed, remaining: todo.length - batch.length };
}

/** Clear the stock matches made automatically that the coach hasn't checked yet, so Match can run again. */
export async function clearAutoMatches(): Promise<{ cleared: number; error?: string }> {
  const { supabase } = await requireCoach();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  let query = supabase.from("exercises").update({ wx_female: null, wx_male: null, wx_auto: false }).eq("wx_auto", true);
  if (isAdmin !== true) query = query.or("coach_id.not.is.null,owner_id.not.is.null");
  const { data, error } = await query.select("id");
  if (error) return { cleared: 0, error: "That didn't work. Try again." };
  revalidatePath("/coach/library");
  return { cleared: data?.length ?? 0 };
}

export type StockOption = { female: string | null; male: string | null; name: string };

/** For the review screen: the clip set now, and up to 3 other close ones. No requests once the list is cached. */
export async function stockOptions(exerciseId: string): Promise<{ current: StockOption | null; others: StockOption[]; error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(exerciseId);
  if (!id.success) return { current: null, others: [], error: "That exercise wasn't found." };
  const { data: e } = await supabase.from("exercises").select("name, muscle, equipment, wx_female, wx_male").eq("id", id.data).maybeSingle();
  if (!e) return { current: null, others: [], error: "That exercise wasn't found." };
  try {
    const catalogue = await workoutxCatalogue();
    const byId = new Map(catalogue.map((c) => [c.id, c]));
    const cur = byId.get(e.wx_female ?? "") ?? byId.get(e.wx_male ?? "");
    const current = e.wx_female || e.wx_male ? { female: e.wx_female, male: e.wx_male, name: cur?.name ?? "Current clip" } : null;
    const others = rankMatches({ name: e.name, muscle: e.muscle, equipment: e.equipment }, catalogue, 4)
      .filter((o) => !current || (o.female !== current.female && o.male !== current.male))
      .slice(0, 3)
      .map(({ female, male, name }) => ({ female, male, name }));
    return { current, others };
  } catch (err) {
    return { current: null, others: [], error: err instanceof WorkoutXError ? err.message : "WorkoutX didn't answer. Try again in a minute." };
  }
}

/** A playable link for one stock clip, for the coach to preview. */
export async function stockClip(wxClipId: string): Promise<{ src?: string; poster?: string | null; error?: string }> {
  await requireCoach();
  if (!WX_ID.test(wxClipId)) return { error: "That clip wasn't recognised." };
  try {
    const m = await workoutxMedia(wxClipId);
    return m ? { src: m.mp4, poster: m.poster } : { error: "That clip isn't available." };
  } catch (err) {
    return { error: err instanceof WorkoutXError ? err.message : "WorkoutX didn't answer. Try again in a minute." };
  }
}

/** Platform owner only: try the WorkoutX key and show what comes back (2 requests). */
export async function testWorkoutX(): Promise<string> {
  const { supabase } = await requireCoach();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin !== true) return "Only the platform owner can run this.";
  if (!workoutxReady()) return "No key yet. Add WORKOUTX_API_KEY in Vercel, then redeploy.";
  return probeWorkoutX();
}

/** A client's own exercise (0063_own_exercises.sql) goes into the library, for everyone. */
export async function shareExercise(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("id"));
  await supabase.from("exercises").update({ owner_id: null }).eq("id", id);
  revalidatePath("/coach/library");
  revalidatePath(`/coach/library/${id}`);
}
