// Who the app belongs to: coach name, business name, colours, contact email and web address.
//
// One app now serves several coach businesses (0078/0079). Each request works out its coach from the
// web address (lib/brand-server.ts) and gets a Brand: the coach's own settings from the database, laid
// over the defaults below. Server code: `const { COACH_NAME } = await getBrand()`. Client components:
// `const { COACH_NAME } = useBrand()` (components/BrandProvider.tsx).
//
// The defaults are Impact Coaching, so Adam's app needs nothing set. A separate copy of the app (its own
// Vercel project and database, docs/trial-copy.md) can still set NEXT_PUBLIC_* values in Vercel; the
// coach's database settings win over them. Each one is written out in full so Next.js can bake it in.

const pick = (v: string | undefined | null, fallback: string) => (v && v.trim() ? v.trim() : fallback);

const ENV_IS_IMPACT = !process.env.NEXT_PUBLIC_BRAND_NAME?.trim();

/** A coach business's own settings, as saved in public.coaches (0079). Blank = use the default. */
export type BrandRow = {
  id: string;
  is_owner: boolean;
  slug: string | null;
  custom_domain: string | null;
  brand_name: string | null;
  brand_short: string | null;
  wordmark: string | null;
  accent: string | null;
  coach_first_name: string | null;
  coach_full_name: string | null;
  pronoun: string | null;
  contact_email: string | null;
  currency: string | null;
  country: string | null;
  logo_url: string | null;
  icon_dir: string | null;
};

export type Brand = {
  /** Which coach business this is (null before 0079 is run, or with no coach yet). */
  COACH_ID: string | null;
  /** True for Adam's own business: the free trial, self-guided tier and Impact pages only show there. */
  IS_IMPACT: boolean;
  /** The coach's first name, as clients see it: "Message Adam". */
  COACH_NAME: string;
  /** Full name for the privacy policy and terms. */
  COACH_FULL_NAME: string;
  /** Where the coach is based, for the privacy policy and terms. */
  COACH_COUNTRY: string;
  /** Where the database and app server run, for the privacy policy. */
  DATA_CITY: string;
  DATA_COUNTRY: string;
  /** "he" or "she". */
  HE: string;
  /** "him" or "her". */
  HIM: string;
  /** "his" or "her". */
  HIS: string;
  /** The business name: "Impact Coaching". */
  BRAND_NAME: string;
  /** Short name under the home screen icon: "Impact". */
  BRAND_SHORT: string;
  /** The wordmark in the top corner, in capitals with a coloured dot: "IMPACT." */
  WORDMARK: string;
  /** Accent colour (hex). */
  ACCENT: string;
  /** A lighter accent for links and chart lines. */
  ACCENT_HI: string;
  /** The accent as "r, g, b" for rgba(). */
  ACCENT_RGB: string;
  /** Currency new coaching packages start in. */
  CURRENCY: Currency;
  /** Public contact address: privacy page, terms, and the reply-to on app emails. Not used for sign-in. */
  CONTACT_EMAIL: string;
  /** This coach's web address without https://, for wording such as "Share example.com/join". */
  SITE_DOMAIN: string;
  /** Optional full logo image, shown on the welcome, sign-in and join screens. */
  LOGO: string | null;
  /** Folder (path in public/ or a full web address) holding favicon-64.png, icon-192.png, icon-512.png,
   *  maskable-512.png and apple-icon.png. */
  ICON_DIR: string;
};

export const CURRENCIES = ["gbp", "nzd", "aud", "usd", "eur", "cad"] as const;
export type Currency = (typeof CURRENCIES)[number];
const currency = (v: string | undefined | null): Currency => CURRENCIES.find((c) => c === v?.trim().toLowerCase()) ?? "gbp";

/** The main web address everything runs under. Coaches get <slug>.<this>. */
export const PLATFORM_DOMAIN = pick(
  process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? process.env.NEXT_PUBLIC_SITE_URL?.replace(/^https?:\/\//, "").replace(/\/+$/, ""),
  "impactcoachingapp.com",
).toLowerCase();

/**
 * The platform owner's own coaching address: Adam's business lives at impactcoaching.impactcoachingapp.com, the
 * same way every coach gets <slug>.<platform domain>, and the bare domain is the platform's home (the coach site).
 * Only Adam's app (no copy settings) has one. RESERVED_SLUGS keeps it from other coaches.
 */
export const OWNER_SLUG = ENV_IS_IMPACT ? pick(process.env.NEXT_PUBLIC_OWNER_SLUG, "impactcoaching").toLowerCase() : null;

/** The brand from build settings alone (Impact, or a copy's NEXT_PUBLIC_* values). */
const ENV = {
  coachName: pick(process.env.NEXT_PUBLIC_COACH_NAME, "Adam"),
  coachFullName: process.env.NEXT_PUBLIC_COACH_FULL_NAME,
  she: process.env.NEXT_PUBLIC_COACH_PRONOUN?.trim().toLowerCase() === "she",
  country: pick(process.env.NEXT_PUBLIC_COACH_COUNTRY, "New Zealand"),
  sydney: process.env.NEXT_PUBLIC_DATA_REGION?.trim().toLowerCase() === "sydney",
  brandName: pick(process.env.NEXT_PUBLIC_BRAND_NAME, "Impact Coaching"),
  brandShort: process.env.NEXT_PUBLIC_BRAND_SHORT,
  wordmark: process.env.NEXT_PUBLIC_WORDMARK,
  accent: process.env.NEXT_PUBLIC_ACCENT,
  accentHi: process.env.NEXT_PUBLIC_ACCENT_HI,
  currency: process.env.NEXT_PUBLIC_CURRENCY,
  contact: pick(process.env.NEXT_PUBLIC_CONTACT_EMAIL, "hello@impactcoachingapp.com"),
  site: pick(process.env.NEXT_PUBLIC_SITE_URL?.replace(/^https?:\/\//, "").replace(/\/+$/, ""), "impactcoachingapp.com"),
  logo: process.env.NEXT_PUBLIC_LOGO?.trim() || null,
  iconDir: process.env.NEXT_PUBLIC_ICON_DIR,
};

/** Build the brand for one coach business. With no row (or blank fields) the build settings fill in. */
export function makeBrand(row?: Partial<BrandRow> | null): Brand {
  const r = row ?? {};
  // Adam's own business: his app (no copy settings) and the owner row (or no row yet).
  const isImpact = ENV_IS_IMPACT && (r.is_owner ?? true);
  const brandName = pick(r.brand_name, isImpact || !r.id || r.is_owner ? ENV.brandName : "Your coach");
  const brandShort = pick(r.brand_short, pick(isImpact ? ENV.brandShort : r.brand_name ? undefined : ENV.brandShort, isImpact ? "Impact" : brandName.split(" ")[0]));
  const usesEnvAccent = !r.accent;
  const accent = hex(r.accent ?? ENV.accent, isImpact ? "#ff2e88" : "#4f9dff");
  const accentHi = usesEnvAccent ? hex(ENV.accentHi, isImpact && !ENV.accent ? "#ff5ca3" : mix(accent, "#ffffff", 0.22)) : mix(accent, "#ffffff", 0.22);
  const coachName = pick(r.coach_first_name, ENV.coachName);
  const she = r.pronoun ? r.pronoun === "she" : ENV.she;
  const ownerSlug = (r.is_owner ?? true) ? (r.slug ?? OWNER_SLUG) : null;
  const site = r.custom_domain
    ? r.custom_domain
    : r.slug && !r.is_owner
      ? `${r.slug}.${PLATFORM_DOMAIN}`
      : isImpact && ownerSlug
        ? `${ownerSlug}.${PLATFORM_DOMAIN}`
        : ENV.site;
  return {
    COACH_ID: r.id ?? null,
    IS_IMPACT: isImpact,
    COACH_NAME: coachName,
    COACH_FULL_NAME: pick(r.coach_full_name, pick(ENV.coachFullName, isImpact ? "Adam Nugent" : coachName)),
    COACH_COUNTRY: pick(r.country, ENV.country),
    DATA_CITY: ENV.sydney ? "Sydney, Australia" : "London, UK",
    DATA_COUNTRY: ENV.sydney ? "Australia" : "the UK",
    HE: she ? "she" : "he",
    HIM: she ? "her" : "him",
    HIS: she ? "her" : "his",
    BRAND_NAME: brandName,
    BRAND_SHORT: brandShort,
    WORDMARK: pick(r.wordmark, pick(r.brand_name ? undefined : ENV.wordmark, brandShort)).toUpperCase(),
    ACCENT: accent,
    ACCENT_HI: accentHi,
    ACCENT_RGB: rgb(accent).join(", "),
    CURRENCY: currency(r.currency ?? ENV.currency),
    CONTACT_EMAIL: pick(r.contact_email, ENV.contact),
    SITE_DOMAIN: site,
    LOGO: r.logo_url?.trim() || (r.brand_name ? null : ENV.logo),
    ICON_DIR: pick(r.icon_dir, pick(ENV.iconDir, isImpact ? "/icons" : "/icons-plain")).replace(/\/+$/, ""),
  };
}

/** The build-settings brand. Only for code that runs outside a request (scripts, tests). */
export const DEFAULT_BRAND = makeBrand(null);

function hex(v: string | undefined | null, fallback: string) {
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

/** CSS that swaps the Impact pink in globals.css for this coach's accent, or null for Impact pink. */
export function accentCss(b: Brand) {
  return b.ACCENT === "#ff2e88" && b.ACCENT_HI === "#ff5ca3"
    ? null
    : `:root{--pink:${b.ACCENT};--pink-hi:${b.ACCENT_HI};--pink-lite:${mix(b.ACCENT, "#ffffff", 0.3)};--pink-deep:${mix(b.ACCENT, "#000000", 0.55)};--pink-rgb:${b.ACCENT_RGB}}`;
}

/** Work out which coach a web address belongs to: their own domain, or <slug>.<platform domain>. */
export function coachFromHost(host: string | null | undefined): { slug: string | null; domain: string | null } {
  const h = (host ?? "").toLowerCase().split(":")[0].replace(/^www\./, "");
  if (!h || h === PLATFORM_DOMAIN || h === "localhost" || h.endsWith(".vercel.app")) return { slug: null, domain: null };
  if (h.endsWith("." + PLATFORM_DOMAIN)) {
    const slug = h.slice(0, -(PLATFORM_DOMAIN.length + 1));
    return { slug: /^[a-z0-9-]{1,40}$/.test(slug) && slug !== "www" ? slug : null, domain: null };
  }
  return { slug: null, domain: h };
}

/** The bare platform address (impactcoachingapp.com or www.): the coach website, not any one coach's app. */
export function isPlatformHost(host: string | null | undefined) {
  return (host ?? "").toLowerCase().split(":")[0].replace(/^www\./, "") === PLATFORM_DOMAIN;
}

/** Shared lists (check-in questions, home cards, sign-up options) say "{coach}"; this puts the coach's name in. */
export const withCoach = (text: string, coachName: string) => text.replaceAll("{coach}", coachName);
