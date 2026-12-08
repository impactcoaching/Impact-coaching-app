// Who the app belongs to: coach name, business name, colours, contact email and web address.
// Everything defaults to Impact Coaching, so Adam's app needs none of these set.
// A separate copy of the app for another coach (its own Vercel project and database) sets the
// NEXT_PUBLIC_* values below in that Vercel project. See docs/trial-copy.md.
// Each one is written out in full (process.env.NEXT_PUBLIC_...) so Next.js can bake it into the build.

const pick = (v: string | undefined, fallback: string) => (v && v.trim() ? v.trim() : fallback);

/** True on Adam's own app, false on a copy set up for another coach. */
export const IS_IMPACT = !process.env.NEXT_PUBLIC_BRAND_NAME?.trim();

/** The coach's first name, as clients see it: "Message Adam". */
export const COACH_NAME = pick(process.env.NEXT_PUBLIC_COACH_NAME, "Adam");
/** Full name for the privacy policy and terms. */
export const COACH_FULL_NAME = pick(process.env.NEXT_PUBLIC_COACH_FULL_NAME, IS_IMPACT ? "Adam Nugent" : COACH_NAME);

const she = process.env.NEXT_PUBLIC_COACH_PRONOUN?.trim().toLowerCase() === "she";
/** Where the coach is based, for the privacy policy and terms. */
export const COACH_COUNTRY = pick(process.env.NEXT_PUBLIC_COACH_COUNTRY, "New Zealand");

const sydney = process.env.NEXT_PUBLIC_DATA_REGION?.trim().toLowerCase() === "sydney";
/** Where the database and app server run (NEXT_PUBLIC_DATA_REGION: london or sydney), for the privacy policy. */
export const DATA_CITY = sydney ? "Sydney, Australia" : "London, UK";
export const DATA_COUNTRY = sydney ? "Australia" : "the UK";

/** "he" or "she" (NEXT_PUBLIC_COACH_PRONOUN). */
export const HE = she ? "she" : "he";
/** "him" or "her". */
export const HIM = she ? "her" : "him";
/** "his" or "her". */
export const HIS = she ? "her" : "his";

/** The business name: "Impact Coaching". */
export const BRAND_NAME = pick(process.env.NEXT_PUBLIC_BRAND_NAME, "Impact Coaching");
/** Short name under the home screen icon: "Impact". */
export const BRAND_SHORT = pick(process.env.NEXT_PUBLIC_BRAND_SHORT, IS_IMPACT ? "Impact" : BRAND_NAME.split(" ")[0]);
/** The wordmark in the top corner, shown in capitals with a coloured dot: "IMPACT." */
export const WORDMARK = pick(process.env.NEXT_PUBLIC_WORDMARK, BRAND_SHORT).toUpperCase();

/** Accent colour (hex). Impact hot pink by default; a plain blue on a copy until it has its own. */
export const ACCENT = hex(process.env.NEXT_PUBLIC_ACCENT, IS_IMPACT ? "#ff2e88" : "#4f9dff");
/** A lighter accent for links and chart lines. */
export const ACCENT_HI = hex(process.env.NEXT_PUBLIC_ACCENT_HI, IS_IMPACT && !process.env.NEXT_PUBLIC_ACCENT ? "#ff5ca3" : mix(ACCENT, "#ffffff", 0.22));
/** The accent as "r, g, b" for rgba(). */
export const ACCENT_RGB = rgb(ACCENT).join(", ");

/** Currency new coaching packages start in (NEXT_PUBLIC_CURRENCY: gbp, nzd, aud, usd, eur or cad). */
export const CURRENCY = (["gbp", "nzd", "aud", "usd", "eur", "cad"] as const).find((c) => c === process.env.NEXT_PUBLIC_CURRENCY?.trim().toLowerCase()) ?? "gbp";

/** Public contact address: privacy page, terms, and the reply-to on app emails. Not used for sign-in. */
export const CONTACT_EMAIL = pick(process.env.NEXT_PUBLIC_CONTACT_EMAIL, "hello@impactcoachingapp.com");
/** The app's web address without https://, for wording such as "Share example.com/join". */
export const SITE_DOMAIN = pick(process.env.NEXT_PUBLIC_SITE_URL?.replace(/^https?:\/\//, "").replace(/\/+$/, ""), "impactcoachingapp.com");
/** Optional full logo image (path in public/, e.g. /icons-er/logo.png), shown on the welcome, sign-in and join screens. */
export const LOGO = process.env.NEXT_PUBLIC_LOGO?.trim() || null;
/** Folder in public/ holding icon-192.png, icon-512.png, maskable-512.png and apple-icon.png. */
export const ICON_DIR = pick(process.env.NEXT_PUBLIC_ICON_DIR, IS_IMPACT ? "/icons" : "/icons-plain").replace(/\/+$/, "");

function hex(v: string | undefined, fallback: string) {
  const s = v?.trim();
  return s && /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : fallback;
}
function rgb(h: string) {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}
export function mix(a: string, b: string, t: number) {
  const x = rgb(a), y = rgb(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

/** Capital first letter, for a pronoun at the start of a sentence: cap(HE) is "He". */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
