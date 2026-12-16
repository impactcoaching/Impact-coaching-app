// Feature tours a coach can send in a message (Adam, 16 Dec 2026 NZ). The link opens the client's app
// on the right page and plays a short pop-up tour. Steps live in src/components/Tour.tsx.
// To add one: a TourDef with onDemand in Tour.tsx, and an entry here with the same id.

export const FEATURE_TOURS = [{ id: "daily", label: "Daily check-in", path: "/app" }] as const;
export type FeatureTourId = (typeof FEATURE_TOURS)[number]["id"];

/** The link to put in a message. Full address, so it works in email copies too. */
export function tourLink(id: FeatureTourId, origin: string) {
  const t = FEATURE_TOURS.find((x) => x.id === id)!;
  return `${origin.replace(/\/+$/, "")}${t.path}?tour=${t.id}`;
}

/** What's inserted into a message: the link on its own line (shown to the client as a "View the tour" button). */
export const tourText = (id: FeatureTourId, origin: string) => tourLink(id, origin);

// Any web address (or bare /app path) that carries ?tour=<id>.
const LINK = /(?:https?:\/\/[^\s/]+)?\/app[^\s?]*\?(?:[^\s]*&)?tour=([a-z0-9-]+)[^\s]*/gi;

export type TextPart = { text: string } | { tour: (typeof FEATURE_TOURS)[number] };

/** Split a message into plain text and known tour links. */
export function splitTourLinks(body: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of body.matchAll(LINK)) {
    const t = FEATURE_TOURS.find((x) => x.id === m[1].toLowerCase());
    if (!t) continue;
    if (m.index! > last) out.push({ text: body.slice(last, m.index) });
    out.push({ tour: t });
    last = m.index! + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last) });
  return out;
}
