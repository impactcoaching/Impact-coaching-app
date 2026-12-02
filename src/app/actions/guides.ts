"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach, requireProfile } from "@/lib/auth";
import { cleanMuscles, readGuide, type GuideData } from "@/lib/muscles";

const uuid = z.string().uuid();

/** The how-to guide and muscles for one exercise. Works before 0061_exercise_guides.sql (no guide yet). */
export async function getExerciseGuide(exerciseId: string): Promise<GuideData | null> {
  const { supabase } = await requireProfile();
  const id = uuid.safeParse(exerciseId);
  if (!id.success) return null;
  const { data } = await supabase.from("exercises").select("*").eq("id", id.data).maybeSingle();
  if (!data) return null;
  const e = data as Record<string, unknown>;
  return {
    id: String(e.id),
    name: String(e.name),
    muscle: String(e.muscle ?? ""),
    guide: readGuide(e.guide),
    main: cleanMuscles(e.muscles_main),
    also: cleanMuscles(e.muscles_also),
    cues: typeof e.cues === "string" && e.cues.trim() ? e.cues : null,
    hasVideo: Boolean(e.demo_path || e.demo_url),
  };
}

const lines = (v: unknown, n: number, max: number) =>
  String(v ?? "")
    .split("\n")
    .map((s) => s.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim().slice(0, max))
    .filter(Boolean)
    .slice(0, n);

/** Adam edits a guide and its muscles in the Library. */
export async function saveGuide(_: { ok?: true; error?: string } | null, form: FormData): Promise<{ ok?: true; error?: string }> {
  const { supabase } = await requireCoach();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "That exercise wasn't found." };
  const guide = {
    setup: String(form.get("setup") ?? "").trim().slice(0, 400),
    steps: lines(form.get("steps"), 8, 300),
    cues: lines(form.get("cues"), 5, 120),
    mistake: String(form.get("mistake") ?? "").trim().slice(0, 300),
  };
  const main = cleanMuscles(form.getAll("main").map(String));
  const also = cleanMuscles(form.getAll("also").map(String)).filter((m) => !main.includes(m));
  const { error } = await supabase.from("exercises").update({ guide, muscles_main: main, muscles_also: also }).eq("id", id.data);
  if (error?.code === "42703" || error?.code === "PGRST204") return { error: "Run 0061_exercise_guides.sql in Supabase first, then try again." };
  if (error) return { error: "That didn't save. Try again." };
  revalidatePath(`/coach/library/${id.data}`);
  revalidatePath("/coach/library");
  return { ok: true };
}
