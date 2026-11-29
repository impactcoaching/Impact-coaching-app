import { z } from "zod";

/** How often a supplement is taken. "twice" counts two ticks a day; "needed" has no daily tick. */
export const HOW_OFTEN = {
  daily: "Every day",
  twice: "Twice a day",
  training: "Training days",
  rest: "Rest days",
  weekly: "Once a week",
  needed: "When needed",
} as const;
export type HowOften = keyof typeof HOW_OFTEN;

export const supplementSchema = z.object({
  id: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(80),
  amount: z.string().trim().max(60).default(""),
  often: z.enum(Object.keys(HOW_OFTEN) as [HowOften, ...HowOften[]]),
  timing: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(200).optional(),
});
export type Supplement = z.infer<typeof supplementSchema>;
export const MAX_SUPPLEMENTS = 20;

/** Supplements from client_settings.supplements, dropping anything malformed. */
export function readSupplements(settings: { supplements?: unknown } | null | undefined): Supplement[] {
  const raw = Array.isArray(settings?.supplements) ? (settings!.supplements as unknown[]) : [];
  return raw.flatMap((s) => {
    const p = supplementSchema.safeParse(s);
    return p.success ? [p.data] : [];
  });
}

/** Ticks a day: 2 for twice a day, 0 for when needed, else 1. */
export const dosesPerDay = (s: Supplement) => (s.often === "twice" ? 2 : s.often === "needed" ? 0 : 1);

/** Ticks for supplements are kept in habit_logs under this id, so they never clash with a habit. */
export const supLogId = (s: Supplement) => `sup:${s.id}`;

/** "5 g · Every day · with breakfast", for lists and the plan PDF. */
export function supplementDetail(s: Supplement) {
  return [s.amount, HOW_OFTEN[s.often], s.timing].filter(Boolean).join(" · ");
}
