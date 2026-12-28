"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z as z4 } from "zod/v4";
import { requireCoach } from "@/lib/auth";
import { aiEnabled, draftWithAi } from "@/lib/ai";
import { getBrand } from "@/lib/brand-server";
import { exercisesFor } from "@/lib/exercise-scope";
import { loadFeatures } from "@/lib/features-server";
import { SETS } from "@/lib/own-plans";
import { templateAnswers } from "@/lib/schemas";
import { briefText, draftWorkouts, fitAnswers, templateName, templateTags, usableFor, type LibEx } from "@/lib/template-brief";
import { templatePath, type TrainingBody } from "@/lib/templates";

const Draft = z4.object({
  summary: z4.string(),
  notes: z4.string(),
  workouts: z4.array(
    z4.object({
      name: z4.string(),
      exercises: z4.array(
        z4.object({
          n: z4.number(),
          superset_with_previous: z4.boolean(),
          warmup_sets: z4.number(),
          work_sets: z4.number(),
          reps_min: z4.number(),
          reps_max: z4.number(),
          rest_seconds: z4.number(),
          tempo: z4.string(),
          intensifier: z4.enum(["none", "drop", "rp", "cluster", "myo", "partials", "forced"]),
          notes: z4.string(),
        }),
      ),
    }),
  ),
});

/** Draft a programme template from the set questions. No client involved, so nothing personal is sent. */
export async function draftTemplate(_prev: { error?: string } | null, form: FormData): Promise<{ error?: string } | null> {
  const { supabase, user } = await requireCoach();
  if (!aiEnabled()) return { error: "AI isn't switched on for this app yet." };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("answers") ?? ""));
  } catch {
    raw = null;
  }
  const p = templateAnswers.safeParse(raw);
  if (!p.success) return { error: "Some answers didn't come through. Please refresh and try again." };
  const [{ COACH_NAME }, features, library] = await Promise.all([getBrand(), loadFeatures(supabase), exercisesFor<LibEx>(supabase, "id, name, muscle, equipment", null, { byMuscle: true })]);
  const a = fitAnswers(p.data);
  if (!features.intensifiers) a.hard = "no";
  if (a.comp !== "no" && !a.cls) return { error: "Pick a class first." };

  const usable = usableFor(a, library);
  if (usable.length < 5) return { error: "Hardly any exercises in your library fit that kit. Tick more kit, or leave fewer out." };

  const prompt = `Draft a training programme template for ${COACH_NAME}'s library. It isn't for one named client: it will be copied onto anyone who fits, then tweaked.

${COACH_NAME}'s brief (follow every line; text after "Must include", "Leave out" and "Also" is about this programme only):
${briefText(a)}

Exercise library (use only these, by number):
${usable.map((e, i) => `${i + 1} | ${e.name} | ${e.muscle}`).join("\n")}

Rules for the draft:
- Exactly ${a.days} workouts, in the order of the split. Name each for what it trains, like "Upper". Don't repeat an exercise within a workout.
- About ${a.sets} working sets in each workout, never over ${SETS.max}. Abs and warm-up sets don't count, so add abs on top. Usually 2 to 4 sets an exercise.
- Focus areas come first in their sessions, get the most weekly sets and are trained in at least 2 sessions.
- Main lifts first, isolation work after, abs last. Fit the session length.
- Exercises to suit the level: simple and stable for beginners.
- For "Go easy on", choose exercises that keep heavy load off that area.
- Abs means crunch and leg or knee raise types. Never planks, dead bugs or other holds.
- n is the exercise's number in the list. reps_min and reps_max are a rep range within the brief. rest_seconds 30 to 240.
- Tempo like "3-1-1-0", or "" if not needed. warmup_sets 0 to 3 (usually 1 to 2 on the first main lift).
- superset_with_previous is true only to pair an exercise with the one before it, and only if the brief asks for supersets.
- intensifier: drop (drop set), rp (rest-pause), myo (myo-reps), partials, forced (needs a partner) or cluster, only as often as the brief says, on safe isolation or machine exercises. Otherwise "none".
- Exercise notes: one short coaching cue, or "".
- summary: one short line for ${COACH_NAME} on the split and emphasis.
- notes: 2 or 3 sentences the client reads at the top of their programme, on how to progress. Don't mention AI or the brief.`;

  // Logged like the other drafts. There's no client, so it goes against the coach.
  await supabase.from("ai_calls").insert({ client_id: user.id, kind: "programme" });
  const res = await draftWithAi({ schema: Draft, prompt, effort: "medium", maxTokens: 24000, timeoutMs: 280_000 });
  if ("error" in res) return { error: res.error };

  const workouts = draftWorkouts(res.data, a, usable);
  if (!workouts.length) return { error: "The draft came back empty. Please try again." };
  const body: TrainingBody = { notes: res.data.notes.trim().slice(0, 2000) || null, workouts, cardio: null, brief: a };
  const { data, error } = await supabase
    .from("templates")
    .insert({ kind: "training", name: templateName(a), summary: res.data.summary.trim().slice(0, 300) || null, ...templateTags(a), body })
    .select("id")
    .single();
  if (error || !data) return { error: "Couldn't save the template. Please try again." };
  revalidatePath("/coach/library/programmes");
  redirect(`${templatePath({ id: data.id, kind: "training" })}?drafted=1`);
}
