// Adding several clients at once (10 Dec 2026 NZ), for coaches moving over from another app.
// The coach pastes a list or adds a CSV export; this turns it into names and emails to check.

/** Most clients in one go. */
export const BULK_MAX = 50;

export type ListRow = { full_name: string; email: string; problem: string | null };

const EMAIL = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const tidy = (s: string) => s.replace(/["<>()]/g, " ").replace(/\s+/g, " ").trim();
const titleCase = (s: string) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());

/**
 * One client per line, in any order: "Jo Bloggs, jo@x.com", "Jo Bloggs <jo@x.com>", or a CSV row
 * (first name, last name, email, phone...). Lines with no email (headers, blanks) are skipped.
 * If a line has no name, the part of the email before the @ is used, for the coach to fix.
 */
export function parseClientList(text: string): ListRow[] {
  const rows: ListRow[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const m = EMAIL.exec(raw);
    if (!m) continue;
    const email = m[0].toLowerCase();
    const cells = raw
      .replace(m[0], "")
      .split(/[,;\t|]/)
      .map(tidy)
      // Names only: drop phone numbers, dates, ids, prices.
      .filter((c) => c && !/\d/.test(c) && c.length <= 60);
    // "Jo Bloggs" in one column, or first and last name in two.
    let full_name = (cells[0]?.includes(" ") ? cells[0] : cells.slice(0, 2).join(" ")).slice(0, 120);
    let problem: string | null = null;
    if (full_name.length < 2) {
      full_name = titleCase(email.split("@")[0].replace(/[._-]+/g, " ").replace(/\d+/g, "").trim());
      problem = "Check the name";
    }
    if (seen.has(email)) problem = "Already on this list";
    seen.add(email);
    rows.push({ full_name, email, problem });
  }
  return rows;
}
