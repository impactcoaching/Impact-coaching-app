import { z } from "zod";

// Custom forms (0088): a coach's own questionnaires. Shared by the coach builder, the client form and the answers.

export const QUESTION_TYPES = [
  { value: "short", label: "Short answer" },
  { value: "long", label: "Long answer" },
  { value: "number", label: "Number" },
  { value: "scale", label: "Scale 1-10" },
  { value: "choice", label: "Choice" },
  { value: "multi", label: "Tick all that apply" },
  { value: "yesno", label: "Yes / No" },
  { value: "photo", label: "Photo" },
  { value: "date", label: "Date" },
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number]["value"];
export const typeLabel = (t: string) => QUESTION_TYPES.find((x) => x.value === t)?.label ?? t;

export const CATEGORIES = [
  { value: "welcome", label: "Welcome" },
  { value: "review", label: "Review" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "other", label: "Other" },
] as const;
export type Category = (typeof CATEGORIES)[number]["value"];

export const REPEAT_WEEKS = [2, 4, 6, 8, 12] as const;
export const MAX_QUESTIONS = 40;
export const MAX_PHOTOS = 4;
/** Private storage bucket for photo answers, in the client's own folder. */
export const FORMS_BUCKET = "form-photos";

export const questionSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{4,16}$/),
  type: z.enum(QUESTION_TYPES.map((t) => t.value) as [QuestionType, ...QuestionType[]]),
  label: z.string().trim().min(1).max(300),
  help: z.string().trim().max(200).optional(),
  optional: z.boolean().optional(),
  /** choice and multi */
  options: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  /** number */
  unit: z.string().trim().max(20).optional(),
  /** scale: what 1 and 10 mean */
  low: z.string().trim().max(30).optional(),
  high: z.string().trim().max(30).optional(),
  /** yesno: ask for details after a Yes */
  details: z.boolean().optional(),
});
export type FormQuestion = z.infer<typeof questionSchema>;
export const questionsSchema = z.array(questionSchema).max(MAX_QUESTIONS);

/** A question's answer: text, a number, a list (ticks or photo paths), or yes/no with optional details. */
export type AnswerValue = string | number | string[] | { yes: boolean; details?: string };
export type Answers = Record<string, AnswerValue>;

export const newId = () => Math.random().toString(36).slice(2, 10).padEnd(6, "0");

export function blankQuestion(type: QuestionType): FormQuestion {
  const q: FormQuestion = { id: newId(), type, label: "" };
  if (type === "choice" || type === "multi") q.options = ["", ""];
  if (type === "scale") Object.assign(q, { low: "Poor", high: "Great" });
  if (type === "yesno") q.details = true;
  return q;
}

/** Tidy a question list from the builder: drop empty options, keep only the fields each type uses. */
export function cleanQuestions(raw: unknown): FormQuestion[] | null {
  const parsed = questionsSchema.safeParse(
    Array.isArray(raw)
      ? raw.map((q) => {
          const o = (q ?? {}) as Record<string, unknown>;
          const opts = Array.isArray(o.options) ? (o.options as unknown[]).map((x) => String(x ?? "").trim()).filter(Boolean) : undefined;
          const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
          const type = o.type as QuestionType;
          return {
            id: o.id,
            type,
            label: o.label,
            help: s(o.help),
            optional: o.optional === true ? true : undefined,
            options: type === "choice" || type === "multi" ? opts : undefined,
            unit: type === "number" ? s(o.unit) : undefined,
            low: type === "scale" ? s(o.low) : undefined,
            high: type === "scale" ? s(o.high) : undefined,
            details: type === "yesno" ? o.details === true : undefined,
          };
        })
      : raw,
  );
  if (!parsed.success) return null;
  // Choice questions need at least 2 options.
  if (parsed.data.some((q) => (q.type === "choice" || q.type === "multi") && (q.options?.length ?? 0) < 2)) return null;
  return parsed.data.map((q) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)) as FormQuestion);
}

/** Is this answer filled in? */
export function answered(q: FormQuestion, v: AnswerValue | undefined) {
  if (v == null) return false;
  if (q.type === "yesno") return typeof v === "object" && !Array.isArray(v) && typeof v.yes === "boolean";
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "number") return Number.isFinite(v);
  return String(v).trim() !== "";
}

/**
 * Keep only answers that fit their questions, so nothing unexpected is stored. Photo paths must sit in the
 * client's own folder. Returns the tidy answers and the first required question left blank (for submit).
 */
export function cleanAnswers(questions: FormQuestion[], raw: unknown, clientId: string): { answers: Answers; missing: FormQuestion | null } {
  const src = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out: Answers = {};
  const photoOk = (p: unknown) => typeof p === "string" && p.startsWith(`${clientId}/`) && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/.test(p.slice(clientId.length + 1)) && !p.includes("..");
  for (const q of questions) {
    const v = src[q.id];
    if (v == null || v === "") continue;
    switch (q.type) {
      case "short":
      case "long":
        if (typeof v === "string" && v.trim()) out[q.id] = v.trim().slice(0, q.type === "short" ? 300 : 4000);
        break;
      case "date":
        if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) out[q.id] = v;
        break;
      case "number": {
        const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
        if (Number.isFinite(n) && Math.abs(n) < 1e7) out[q.id] = n;
        break;
      }
      case "scale":
        if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10) out[q.id] = v;
        break;
      case "choice":
        if (typeof v === "string" && q.options?.includes(v)) out[q.id] = v;
        break;
      case "multi":
        if (Array.isArray(v)) {
          const picks = q.options?.filter((o) => v.includes(o)) ?? [];
          if (picks.length) out[q.id] = picks;
        }
        break;
      case "photo":
        if (Array.isArray(v)) {
          const paths = v.filter(photoOk).slice(0, MAX_PHOTOS) as string[];
          if (paths.length) out[q.id] = paths;
        }
        break;
      case "yesno":
        if (typeof v === "object" && !Array.isArray(v) && typeof (v as { yes?: unknown }).yes === "boolean") {
          const y = v as { yes: boolean; details?: unknown };
          const details = y.yes && q.details && typeof y.details === "string" && y.details.trim() ? y.details.trim().slice(0, 2000) : undefined;
          out[q.id] = details ? { yes: y.yes, details } : { yes: y.yes };
        }
        break;
    }
  }
  const missing = questions.find((q) => !q.optional && !answered(q, out[q.id])) ?? null;
  return { answers: out, missing };
}

/** An answer as plain text, for lists and the PDF-free summary. Photos are shown separately. */
export function answerText(q: FormQuestion, v: AnswerValue | undefined): string {
  if (!answered(q, v)) return "–";
  if (q.type === "scale") return `${v}/10`;
  if (q.type === "number") return `${v}${q.unit ? ` ${q.unit}` : ""}`;
  if (q.type === "date") return new Date(`${v}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  if (q.type === "yesno") {
    const y = v as { yes: boolean; details?: string };
    return y.yes ? `Yes${y.details ? `: ${y.details}` : ""}` : "No";
  }
  if (q.type === "photo") return `${(v as string[]).length} photo${(v as string[]).length === 1 ? "" : "s"}`;
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

export const minutesFor = (qs: FormQuestion[]) => Math.max(1, Math.round(qs.reduce((n, q) => n + (q.type === "long" || q.type === "photo" ? 0.8 : 0.35), 0)));

export type FormRow = { id: string; title: string; intro: string | null; category: Category; questions: FormQuestion[]; updated_at: string };
export type SendRow = {
  id: string;
  client_id: string;
  form_id: string | null;
  title: string;
  intro: string | null;
  message: string | null;
  questions: FormQuestion[];
  answers: Answers;
  status: "open" | "done";
  due_on: string | null;
  checkin_id: string | null;
  submitted_at: string | null;
  seen_at: string | null;
  created_at: string;
};

const q = (type: QuestionType, label: string, extra: Partial<FormQuestion> = {}): FormQuestion => ({ id: newId(), type, label, ...extra });

/** Ready-made forms a coach can copy and change. Written for any coach: no names. */
export const STARTERS: { key: string; title: string; category: Category; intro: string; questions: () => FormQuestion[] }[] = [
  {
    key: "welcome",
    title: "Welcome questionnaire",
    category: "welcome",
    intro: "A bit more about you, so your plan fits your life. No wrong answers.",
    questions: () => [
      q("long", "What would make the next 12 weeks a success for you?"),
      q("long", "What's got in the way when you've tried before?", { optional: true }),
      q("choice", "How many days a week can you realistically train?", { options: ["2", "3", "4", "5", "6"] }),
      q("number", "Roughly how long can each session be?", { unit: "minutes" }),
      q("multi", "Which of these do you enjoy?", { options: ["Weights", "Classes", "Walking", "Running", "Cycling", "Swimming", "Sport"], optional: true }),
      q("choice", "How would you describe your cooking?", { options: ["I avoid it", "Basics only", "Happy cooking most days", "I love it"] }),
      q("long", "Any foods you really don't like?", { optional: true }),
      q("number", "Average hours of sleep a night", { unit: "hours" }),
      q("scale", "How stressful is life at the moment?", { low: "Calm", high: "Very stressed" }),
      q("yesno", "Any injuries or pain we should work around?", { details: true }),
      q("short", "What does a normal working day look like?", { optional: true }),
      q("photo", "Front, side and back photo to start from", { optional: true, help: "Only your coach sees these." }),
    ],
  },
  {
    key: "block",
    title: "End of block review",
    category: "review",
    intro: "Quick one before your next block. Be honest, it helps plan the next one.",
    questions: () => [
      q("scale", "How was your energy in training?", { low: "Flat", high: "Flying" }),
      q("scale", "How much did you enjoy this block?", { low: "Not at all", high: "Loved it" }),
      q("long", "Which exercises did you enjoy most?", { optional: true }),
      q("long", "Anything you'd like to swap out?", { optional: true }),
      q("yesno", "Any niggles or pain?", { details: true }),
      q("number", "Current body weight", { unit: "kg", optional: true }),
      q("photo", "Front and side photo", { optional: true }),
    ],
  },
  {
    key: "monthly",
    title: "Monthly lifestyle check",
    category: "lifestyle",
    intro: "The bits outside the gym that make the biggest difference.",
    questions: () => [
      q("scale", "Sleep quality this month", { low: "Poor", high: "Great" }),
      q("scale", "Stress this month", { low: "Calm", high: "Very stressed" }),
      q("scale", "How easy has the food plan been to stick to?", { low: "Really hard", high: "Easy" }),
      q("choice", "Average daily steps", { options: ["Under 5k", "5-8k", "8-10k", "10-12k", "12k+"] }),
      q("multi", "What's been hardest?", { options: ["Weekends", "Eating out", "Evenings", "Work", "Family", "Motivation"], optional: true }),
      q("long", "Anything coming up next month we should plan around?", { optional: true }),
      q("long", "Anything else on your mind?", { optional: true }),
    ],
  },
];
