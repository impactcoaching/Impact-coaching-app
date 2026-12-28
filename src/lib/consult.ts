/**
 * The consult (0095): what a coach asks a new client to understand them and their goals, before the sign-up
 * questions. Answers are kept by question id in client_consults.answers, so wording can change without losing them.
 * Coach only: the client never sees this.
 */
export type ConsultQuestion = { id: string; q: string; kind: "text" | "scale"; hint?: string; placeholder?: string };
export type ConsultSection = { id: string; label: string; questions: ConsultQuestion[] };

export const CONSULT: ConsultSection[] = [
  {
    id: "goal",
    label: "Goal and why",
    questions: [
      { id: "want", q: "What do you want to achieve?", kind: "text" },
      { id: "why_now", q: "Why now? What's made you start?", kind: "text" },
      { id: "change", q: "What would that change for you, day to day?", kind: "text" },
      { id: "success", q: "In 12 weeks, how will you know it's worked?", kind: "text" },
      { id: "importance", q: "How important is this to you right now?", kind: "scale" },
      { id: "confidence", q: "How confident are you that you can do it?", kind: "scale", hint: "A gap between the two is worth asking about: what would make it an 8?" },
    ],
  },
  {
    id: "tried",
    label: "What they've tried",
    questions: [
      { id: "tried", q: "What have you tried before?", kind: "text" },
      { id: "worked", q: "What worked, and why did it stop?", kind: "text" },
      { id: "background", q: "Any sport or training background?", kind: "text" },
    ],
  },
  {
    id: "life",
    label: "Life and routine",
    questions: [
      { id: "day", q: "Work, hours and a typical day", kind: "text" },
      { id: "sleep", q: "Sleep: how many hours, and how well?", kind: "text" },
      { id: "stress", q: "Stress right now", kind: "scale" },
      { id: "social", q: "Eating out, takeaways and alcohol", kind: "text" },
    ],
  },
  {
    id: "barriers",
    label: "What gets in the way",
    questions: [
      { id: "off_track", q: "What usually knocks you off track?", kind: "text" },
      { id: "hardest", q: "What do you think will be hardest this time?", kind: "text" },
      { id: "support", q: "Who's in your corner at home?", kind: "text" },
    ],
  },
  {
    id: "style",
    label: "How they like to be coached",
    questions: [
      { id: "tone", q: "Straight talking, or gentle encouragement?", kind: "text" },
      { id: "enjoy", q: "Training you enjoy, and anything you hate?", kind: "text" },
      { id: "foods", q: "Foods you love and don't want to lose", kind: "text" },
    ],
  },
  {
    id: "takeaways",
    label: "Your takeaways",
    questions: [
      { id: "why", q: "Their why, in a line", kind: "text" },
      { id: "watch", q: "Watch out for", kind: "text" },
      { id: "first_win", q: "First win to aim for", kind: "text" },
    ],
  },
];

export const CONSULT_IDS = CONSULT.flatMap((s) => s.questions.map((q) => q.id));
export const TAKEAWAYS = CONSULT.find((s) => s.id === "takeaways")!.questions;
export type ConsultAnswers = Record<string, string | number>;

/** Keep only known ids: text up to 2,000 characters, scales 1 to 10. Blank answers are dropped. */
export function cleanConsult(raw: unknown): ConsultAnswers {
  const out: ConsultAnswers = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const s of CONSULT)
    for (const q of s.questions) {
      const v = (raw as Record<string, unknown>)[q.id];
      if (q.kind === "scale") {
        const n = Number(v);
        if (Number.isInteger(n) && n >= 1 && n <= 10) out[q.id] = n;
      } else if (typeof v === "string" && v.trim()) out[q.id] = v.trim().slice(0, 2000);
    }
  return out;
}

/** Read the consult fields from a form (names consult_<id>). */
export function consultFromForm(form: FormData): ConsultAnswers {
  const raw: Record<string, unknown> = {};
  for (const id of CONSULT_IDS) raw[id] = form.get(`consult_${id}`) ?? "";
  return cleanConsult(raw);
}
