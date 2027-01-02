// Zod schemas shared by the client plan actions and the templates library.

import { z } from "zod";
import { BLOCKS } from "@/lib/athlete";

const uuid = z.string().uuid();
const int = (max: number) => z.number().int().min(0).max(max).nullable();
const portion = z.number().min(0).max(20).nullable();

export const intensifier = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("drop"), drops: z.number().int().min(1).max(5), pct: z.number().int().min(5).max(60) }),
    z.object({ type: z.literal("rp"), mini: z.number().int().min(1).max(6), rest: z.number().int().min(5).max(60) }),
    z.object({ type: z.literal("cluster"), clusters: z.number().int().min(2).max(8), reps: z.number().int().min(1).max(10), rest: z.number().int().min(5).max(90) }),
    z.object({ type: z.literal("myo"), mini: z.number().int().min(1).max(8), reps: z.number().int().min(1).max(10), rest: z.number().int().min(3).max(30) }),
    z.object({ type: z.literal("partials"), reps: z.number().int().min(1).max(20) }),
    z.object({ type: z.literal("forced"), reps: z.number().int().min(1).max(6) }),
  ])
  .nullable();

export const planExercise = z.object({
  exercise_id: uuid,
  linked_to_previous: z.boolean(),
  warmup_sets: z.number().int().min(0).max(10),
  work_sets: z.number().int().min(1).max(20),
  reps_type: z.enum(["fixed", "range", "amrap", "time"]),
  reps_min: z.number().int().min(1).max(300).nullable(),
  reps_max: z.number().int().min(1).max(300).nullable(),
  tempo: z.string().max(20).nullable(),
  effort_type: z.enum(["RIR", "RPE", "%1RM", "Weight"]),
  effort_value: z.string().max(20).nullable(),
  rest_seconds: z.number().int().min(0).max(900),
  intensifier,
  intensifier_on: z.enum(["last", "all"]),
  film_set: z.number().int().min(1).max(20).nullable(),
  notes: z.string().max(1000).nullable(),
  /** Athletes: part of the session (0099). */
  block: z.enum(BLOCKS).nullable().optional(),
  /** Auto progression (0090). Checked again with readProgression before it's saved. */
  progression: z
    .discriminatedUnion("type", [
      z.object({
        type: z.literal("pct"),
        max: z.number().positive().max(1000),
        round: z.number().positive().max(10),
        tpl: z.string().max(20),
        weeks: z.array(z.object({ p: z.number().positive().max(110), s: z.number().int().min(1).max(20), r: z.number().int().min(1).max(50), deload: z.boolean().optional() })).min(1).max(12),
        miss: z.enum(["repeat", "go"]),
        end: z.enum(["retest", "add", "stop"]),
        over: z.record(z.string().regex(/^\d{1,3}:\d{1,2}$/), z.number().positive().max(1000)).optional(),
        since: z.string().datetime(),
      }),
      z.object({ type: z.literal("topup"), start: z.number().positive().max(1000), step: z.number().positive().max(20), deload: z.number().int().min(0).max(16), since: z.string().datetime() }),
    ])
    .nullable()
    .optional(),
});

export const dayTypeInput = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1).max(40),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7),
  /** Menu week in a rotating plan (SQL 0029). Empty = every week. */
  week: z.number().int().min(1).max(4).nullable().optional(),
  kcal: int(10000),
  protein_g: int(1000),
  carbs_g: int(2000),
  fat_g: int(1000),
  fibre_g: int(200),
  sodium_mg: int(20000),
  water_ml: int(15000),
  palms: portion,
  fists: portion,
  cupped: portion,
  thumbs: portion,
  notes: z.string().max(1000).nullable(),
  meals: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        notes: z.string().max(500).nullable(),
        items: z.array(z.object({ food_id: uuid, grams: z.number().min(1).max(5000) })).max(30),
        /** Options 2 to 5 (SQL 0070). */
        options: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(60),
              notes: z.string().max(500).nullable(),
              items: z.array(z.object({ food_id: uuid, grams: z.number().min(1).max(5000) })).min(1).max(30),
              recipe_id: uuid.nullable().optional(),
              recipe_servings: z.number().min(0.25).max(24).nullable().optional(),
            }),
          )
          .max(4)
          .optional(),
        /** Made from a recipe (SQL 0067). */
        recipe_id: uuid.nullable().optional(),
        recipe_servings: z.number().min(0.25).max(24).nullable().optional(),
      }),
    )
    .max(10),
});


/** The answers behind an AI-built programme template. Tidied with fitAnswers (src/lib/template-brief.ts) after this. */
const shortList = (n: number) => z.array(z.string().max(60)).max(n);
export const templateAnswers = z.object({
  who: z.enum(["female", "male", "any"]),
  comp: z.enum(["no", "offseason", "prep"]),
  cls: z.string().max(60),
  goal: z.string().max(40),
  level: z.enum(["Beginner", "Intermediate", "Advanced"]),
  days: z.number().int().min(2).max(6),
  split: z.enum(["auto", "full", "ul", "ppl", "lower", "part"]),
  mins: z.number().int().min(30).max(90),
  focus: shortList(2),
  less: shortList(3),
  lower: z.enum(["bal", "qh", "gh"]),
  place: z.enum(["big", "small", "home", "none"]),
  kit: shortList(40),
  style: z.enum(["free", "bal", "mach"]),
  sets: z.number().int().min(6).max(15),
  reps: z.enum(["low", "mix", "high"]),
  rir: z.number().int().min(1).max(3),
  hard: z.enum(["no", "few", "each"]),
  ss: z.enum(["no", "yes"]),
  abs: z.enum(["no", "two", "all"]),
  care: shortList(5),
  must: z.string().max(150),
  ban: z.string().max(150),
  more: z.string().max(250),
});

const warmMove = z.object({ name: z.string().trim().min(1).max(80), dose: z.string().trim().max(80) });
/** One session's warm-up or cool-down: automatic (null), off, or the coach's own moves. */
export const warmBlock = z.union([z.null(), z.object({ off: z.literal(true) }), z.object({ moves: z.array(warmMove).max(12) })]);
