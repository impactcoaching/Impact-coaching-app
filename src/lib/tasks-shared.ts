/** Coach tasks and reminders (0064): shared by the server pages and the add/edit form. */

export const REPEATS = [
  { value: "none", label: "Doesn't repeat" },
  { value: "weekly", label: "Every week" },
  { value: "fortnightly", label: "Every 2 weeks" },
  { value: "monthly", label: "Every month" },
] as const;
export type Repeat = (typeof REPEATS)[number]["value"];

export type Task = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  title: string;
  note: string | null;
  due_on: string | null;
  repeat: Repeat;
  done_at: string | null;
  created_at: string;
};

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The next date for a repeating task, moved past today so ticking a late one doesn't leave it overdue. */
export function nextDue(due: string, repeat: Repeat, today: string) {
  if (repeat === "none") return null;
  let d = due;
  for (let i = 0; i < 120 && (d === due || d <= today); i++) {
    if (repeat === "weekly") d = addDays(d, 7);
    else if (repeat === "fortnightly") d = addDays(d, 14);
    else {
      const x = new Date(`${d}T12:00:00Z`);
      const day = x.getUTCDate();
      x.setUTCDate(1);
      x.setUTCMonth(x.getUTCMonth() + 1);
      const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
      x.setUTCDate(Math.min(day, last));
      d = x.toISOString().slice(0, 10);
    }
  }
  return d;
}

export type Bucket = "overdue" | "today" | "week" | "later" | "someday";
export const BUCKETS: { key: Bucket; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "week", label: "Next 7 days" },
  { key: "later", label: "Later" },
  { key: "someday", label: "No date" },
];

export function bucketOf(t: Pick<Task, "due_on">, today: string): Bucket {
  if (!t.due_on) return "someday";
  if (t.due_on < today) return "overdue";
  if (t.due_on === today) return "today";
  if (t.due_on <= addDays(today, 7)) return "week";
  return "later";
}

/** "Today", "Tomorrow", "Fri 5 Dec", "2 days late". */
export function dueLabel(due: string | null, today: string) {
  if (!due) return "";
  if (due === today) return "Today";
  if (due === addDays(today, 1)) return "Tomorrow";
  if (due < today) {
    const n = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86400000);
    return n === 1 ? "1 day late" : `${n} days late`;
  }
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" };
  if (due.slice(0, 4) !== today.slice(0, 4)) opts.year = "numeric";
  return new Date(`${due}T12:00:00Z`).toLocaleDateString("en-GB", opts);
}
