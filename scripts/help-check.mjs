// Keeps the help articles true to the app.
//   npm run help:check
// Coach articles: src/lib/coach-help.ts. Client articles: src/lib/help.ts, with their files in src/lib/help-covers.ts.
// Fails if an article points at a file that no longer exists (renamed or deleted), or a client
// article has no entry in help-covers.ts. Lists articles whose files changed in git after the
// article's "checked" date: re-read those against the app, fix anything out of date, then set
// checked to today. Pass --strict to fail on those too.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { COACH_ARTICLES } from "../src/lib/coach-help.ts";
import { CLIENT_HELP_COVERS } from "../src/lib/help-covers.ts";

const strict = process.argv.includes("--strict");
const lastChange = (path) => execFileSync("git", ["log", "-1", "--format=%cs", "--", path], { encoding: "utf8" }).trim();

let broken = 0;
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  broken++;
};

/** Checks one set of articles; returns how many to re-check. */
function check(label, file, list) {
  const stale = [];
  const slugs = new Set();
  for (const a of list) {
    if (slugs.has(a.slug)) fail(`${label}: two articles use the slug "${a.slug}"`);
    slugs.add(a.slug);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.checked)) fail(`${label} ${a.slug}: checked should be YYYY-MM-DD, not "${a.checked}"`);
    if (!a.covers.length) fail(`${label} ${a.slug}: lists no files in covers`);
    const changed = [];
    for (const f of a.covers) {
      if (!existsSync(f)) {
        fail(`${label} ${a.slug}: ${f} doesn't exist any more`);
        continue;
      }
      const when = lastChange(f);
      if (when && when > a.checked) changed.push(`${f} (${when})`);
    }
    if (changed.length) stale.push({ a, changed });
  }
  for (const { a, changed } of stale) {
    console.log(`! ${label} ${a.slug} (checked ${a.checked}) may be out of date. Changed since: ${changed.join(", ")}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning file=${file}::${label} help article "${a.slug}" may be out of date`);
  }
  return stale.length;
}

const coachStale = check("coach", "src/lib/coach-help.ts", COACH_ARTICLES);

// Client articles: slugs read from help.ts as text (it imports app code, so it can't be loaded here).
const clientSlugs = [...readFileSync("src/lib/help.ts", "utf8").matchAll(/^\s*slug: "([a-z0-9-]+)",/gm)].map((m) => m[1]);
for (const s of clientSlugs) if (!CLIENT_HELP_COVERS[s]) fail(`client ${s}: add it to src/lib/help-covers.ts`);
for (const s of Object.keys(CLIENT_HELP_COVERS)) if (!clientSlugs.includes(s)) fail(`client ${s}: in help-covers.ts but not in help.ts`);
const clientStale = check(
  "client",
  "src/lib/help.ts",
  clientSlugs.filter((s) => CLIENT_HELP_COVERS[s]).map((slug) => ({ slug, ...CLIENT_HELP_COVERS[slug] })),
);

console.log(`${COACH_ARTICLES.length} coach and ${clientSlugs.length} client articles, ${coachStale + clientStale} to re-check, ${broken} broken.`);
if (broken || (strict && coachStale + clientStale)) process.exit(1);
