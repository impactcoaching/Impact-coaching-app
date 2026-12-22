/** Lead tracker (0096): people a coach is talking to who aren't clients yet. Shared by pages, actions and forms. */
import { addDays } from "@/lib/tasks-shared";

export const LEAD_STAGES = [
  { value: "new", label: "New" },
  { value: "chatting", label: "Chatting" },
  { value: "trial", label: "Trial" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number]["value"];

export const LEAD_SOURCES = [
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "referral", label: "Referral" },
  { value: "website", label: "Website" },
  { value: "other", label: "Other" },
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number]["value"];

/** How soon to follow up. The same three when adding a lead and when ticking one off. */
export const REMIND_IN = [
  { days: 2, label: "2 days" },
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
] as const;
export const DEFAULT_REMIND = 7;

/**
 * Delete lost leads this many months after they were marked lost. null = off: they stay until the coach deletes them.
 * Off until Adam decides (deleting is for good). The daily job, the lead page and the privacy policy all follow this.
 */
export const LOST_MONTHS: number | null = null;

export type Lead = {
  id: string;
  name: string;
  contact: string | null;
  source: LeadSource;
  wants: string | null;
  stage: LeadStage;
  stage_on: string;
  next_on: string | null;
  last_on: string | null;
};
export type LeadNote = { id: string; noted_on: string; body: string };

export const LEAD_COLS = "id, name, contact, source, wants, stage, stage_on, next_on, last_on";

/** Won and lost leads need no follow-up. */
export const isOpen = (stage: LeadStage) => stage !== "won" && stage !== "lost";
export const sourceLabel = (s: LeadSource) => LEAD_SOURCES.find((x) => x.value === s)?.label ?? "Other";

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** "Chatting", or "Trial day 10" while on one. */
export function stageLabel(l: Pick<Lead, "stage" | "stage_on">, today: string) {
  const label = LEAD_STAGES.find((s) => s.value === l.stage)?.label ?? "New";
  return l.stage === "trial" ? `${label} day ${Math.max(1, daysBetween(l.stage_on, today) + 1)}` : label;
}

/** "17 Dec" (with the year when it isn't this one). */
export function leadDate(date: string, today: string, weekday = false) {
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", timeZone: "UTC" };
  if (weekday) opts.weekday = "short";
  if (date.slice(0, 4) !== today.slice(0, 4)) opts.year = "numeric";
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", opts);
}

/** "today", "yesterday", "6 days ago". */
export function daysAgo(date: string, today: string) {
  const n = daysBetween(date, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}

/** The date `months` before (or after, if negative) a date, kept inside the month. */
export function monthsBefore(date: string, months: number) {
  const d = new Date(`${date}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

export const remindOn = (today: string, days: number) => addDays(today, days);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * An Instagram handle or an email, and nothing else (no phone numbers or addresses).
 * Tidies a pasted profile link or a handle without its @. Returns null if it's neither; "" stays empty.
 */
export function cleanContact(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  if (EMAIL.test(v)) return v.length <= 160 ? v : null;
  const handle = v.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@+/, "");
  // Instagram allows letters, numbers, full stops and underscores. All numbers is a phone number.
  if (!/^[a-z0-9._]{1,30}$/i.test(handle) || /^\d{6,}$/.test(handle)) return null;
  return `@${handle}`;
}

/** Opens a message to them: an Instagram chat, or an email. */
export function messageLink(contact: string | null) {
  if (!contact) return null;
  return contact.startsWith("@") ? `https://ig.me/m/${encodeURIComponent(contact.slice(1))}` : `mailto:${encodeURIComponent(contact).replace("%40", "@")}`;
}
