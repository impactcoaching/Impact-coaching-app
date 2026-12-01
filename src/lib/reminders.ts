// Self-guided reminder emails (Adam, 1 Dec 2026): pure rules, so they can be tested without a database.
import { RULES } from "@/lib/self-guided";

export type ReminderKind = "due" | "late" | "weigh";
export type Reminder = { kind: ReminderKind; forDate: string; subject: string; text: string };

const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const gapDays = (from: string, to: string) => Math.round((+new Date(`${to}T12:00:00Z`) - +new Date(`${from}T12:00:00Z`)) / 86_400_000);

/**
 * Which reminder (if any) someone gets today. At most one a day: a check-in one first, then the weigh-in nudge.
 *  - due:   their check-in falls due (sent on the day, or the next 2 days if a send was missed).
 *  - late:  3 days after it fell due, still not done (up to 10 days after; then we leave them be).
 *  - weigh: 3 or more days since their last weigh-in (once per gap).
 */
export function pickReminder(a: {
  first: string;
  site: string;
  today: string;
  startDate: string;
  due: string;
  week1: boolean;
  lastWeighIn: string | null;
  sent: Set<string>; // `${kind}:${forDate}`
}): Reminder | null {
  const link = `${a.site}/app/checkin`;
  const off = `\n\nYou get these because you're on self-guided. To turn them off, go to Account: ${a.site}/app/subscribe`;
  const hi = `Hi ${a.first},`;
  const late = gapDays(a.due, a.today);

  if (late >= 0 && late < 3 && !a.sent.has(`due:${a.due}`))
    return a.week1
      ? {
          kind: "due",
          forDate: a.due,
          subject: "Your week 1 check-in is ready",
          text: `${hi}\n\nThat's your first week done. Nice one.\n\nYour week 1 check-in is ready. Score your week and change anything in your plan you're not getting on with. It takes about 5 minutes.\n\nCheck in here: ${link}\n\nAdam${off}`,
        }
      : {
          kind: "due",
          forDate: a.due,
          subject: "Your check-in is due",
          text: `${hi}\n\nAnother 2 weeks done. Your check-in is due, and as soon as it's in, your calories, steps and cardio update based on your last 2 weeks.\n\nCheck in here: ${link}\n\nAdam${off}`,
        };

  if (late >= 3 && late <= 10 && !a.sent.has(`late:${a.due}`))
    return {
      kind: "late",
      forDate: a.due,
      subject: "Your check-in's waiting for you",
      text: `${hi}\n\nJust a nudge: your check-in was due on ${longDay(a.due)}.${a.week1 ? "" : " Your targets won't update until it's in."} Any time today is perfect, it only takes a few minutes.\n\nCheck in here: ${link}\n\nAdam${off}`,
    };

  const since = a.lastWeighIn && a.lastWeighIn >= a.startDate ? a.lastWeighIn : a.startDate;
  const quiet = gapDays(since, a.today);
  if (quiet >= 3 && quiet <= 21 && !a.sent.has(`weigh:${since}`))
    return {
      kind: "weigh",
      forDate: since,
      subject: "Quick one: weigh in tomorrow?",
      text: `${hi}\n\n${a.lastWeighIn && a.lastWeighIn >= a.startDate ? `I've not seen a weigh-in for ${quiet} days.` : "I've not seen your first weigh-in yet."} No stress, life happens. Hop on the scales tomorrow morning, after the loo and before food, and pop it in on Home.\n\nYour review needs at least ${RULES.minWeighIns} weigh-ins a fortnight to judge things fairly, and every one makes it more accurate.\n\n${a.site}/app\n\nAdam${off}`,
    };

  return null;
}

