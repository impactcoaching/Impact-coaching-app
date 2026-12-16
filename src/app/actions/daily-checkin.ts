"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { addDays, isDate, todayIn } from "@/lib/nutrition";
import { DAILY_KEYS } from "@/lib/daily-checkin";

const input = z.object({
  date: z.string().refine((d) => isDate(d), "Bad date"),
  scores: z.record(z.enum(DAILY_KEYS as [string, ...string[]]), z.number().int().min(1).max(10)),
  note: z.string().max(1000).optional(),
});

/** Save (or change) the client's daily mini check-in for today. */
export async function saveDailyCheckin(raw: z.input<typeof input>): Promise<{ error?: string }> {
  const { supabase, user, profile } = await requireProfile();
  const p = input.safeParse(raw);
  if (!p.success) return { error: "Couldn't save that. Please try again." };
  const today = todayIn(profile.time_zone);
  // Today, or yesterday for someone filling it in just after midnight.
  if (p.data.date > today || p.data.date < addDays(today, -1)) return { error: "You can only fill in today's." };
  const note = p.data.note?.trim() || null;
  if (!Object.keys(p.data.scores).length && !note) return { error: "Tap a score or two first." };
  const { error } = await supabase
    .from("daily_checkins")
    .upsert({ client_id: user.id, log_date: p.data.date, scores: p.data.scores, note, updated_at: new Date().toISOString() }, { onConflict: "client_id,log_date" });
  if (error?.code === "42501") return { error: "Your plan isn't active, so this can't be saved." };
  if (error) return { error: "Couldn't save that. Please try again." };
  revalidatePath("/app");
  revalidatePath("/app/checkin");
  return {};
}
