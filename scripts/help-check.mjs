// Keeps the coach help articles true to the app (src/lib/coach-help.ts).
//   npm run help:check
// Fails if an article points at a file that no longer exists (renamed or deleted).
// Lists articles whose files changed in git after the article's "checked" date: re-read
// those against the app, fix anything out of date, then set checked to today.
// Pass --strict to fail on those too.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { COACH_ARTICLES } from "../src/lib/coach-help.ts";

const strict = process.argv.includes("--strict");
const lastChange = (path) => execFileSync("git", ["log", "-1", "--format=%cs", "--", path], { encoding: "utf8" }).trim();

let missing = 0;
const stale = [];
const slugs = new Set();
for (const a of COACH_ARTICLES) {
  if (slugs.has(a.slug)) {
    console.error(`✗ Two articles use the slug "${a.slug}"`);
    missing++;
  }
  slugs.add(a.slug);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.checked)) {
    console.error(`✗ ${a.slug}: checked should be YYYY-MM-DD, not "${a.checked}"`);
    missing++;
  }
  if (!a.covers.length) {
    console.error(`✗ ${a.slug}: lists no files in covers`);
    missing++;
  }
  const changed = [];
  for (const f of a.covers) {
    if (!existsSync(f)) {
      console.error(`✗ ${a.slug}: ${f} doesn't exist any more`);
      missing++;
      continue;
    }
    const when = lastChange(f);
    if (when && when > a.checked) changed.push(`${f} (${when})`);
  }
  if (changed.length) stale.push({ a, changed });
}

for (const { a, changed } of stale) {
  console.log(`! ${a.slug} (checked ${a.checked}) may be out of date. Changed since: ${changed.join(", ")}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning file=src/lib/coach-help.ts::Help article "${a.title}" may be out of date`);
}
console.log(`${COACH_ARTICLES.length} coach articles, ${stale.length} to re-check, ${missing} broken.`);
if (missing || (strict && stale.length)) process.exit(1);
