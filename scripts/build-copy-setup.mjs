// Builds the database setup for a separate copy of the app (e.g. a trial for another coach).
// Joins every file in supabase/migrations into a few numbered parts to paste into a NEW Supabase
// project's SQL Editor, in order. Never run these on Adam's own database.
//
//   node scripts/build-copy-setup.mjs [out-folder]     (default: copy-setup/)
//
// What's different from Adam's database:
// - Adam's templates library is left out (programmes and nutrition plans are his own work).
//   The exercise library, how-to guides, warm-ups and everything else come across.
// - 0057_youtube_demos.sql is skipped (Adam removed those demo links again).
// - "Adam" in database messages that clients can see becomes "your coach".
// Parts break after any file that adds a value to a type, because Postgres can't use a new value
// in the same run that adds it.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dir = join(root, "supabase/migrations");
const out = process.argv[2] ?? join(root, "copy-setup");
const SKIP = new Set(["0057_youtube_demos.sql"]);
const MAX = 280_000; // characters per part, so the SQL Editor copes

const files = readdirSync(dir).filter((f) => f.endsWith(".sql") && !SKIP.has(f)).sort();

const tidy = (sql) =>
  sql
    .replace(/Only Adam can do this/g, "Only your coach can do this")
    .replace(/a new plan needs Adam\./g, "a new plan needs your coach.");

const parts = [];
let cur = [];
let size = 0;
for (const f of files) {
  const sql = tidy(readFileSync(join(dir, f), "utf8"));
  if (cur.length && size + sql.length > MAX) {
    parts.push(cur);
    cur = [];
    size = 0;
  }
  cur.push([f, sql]);
  size += sql.length;
  if (/alter type [^;]+ add value/i.test(sql)) {
    parts.push(cur);
    cur = [];
    size = 0;
  }
}
if (cur.length) parts.push(cur);

mkdirSync(out, { recursive: true });
const n = parts.length;
parts.forEach((p, i) => {
  const last = i === n - 1;
  const head = `-- Setup for a NEW copy of the app: part ${i + 1} of ${n}. Paste the whole file into the SQL Editor and press Run.\n-- Never run this on Adam's own database.\n-- Contains: ${p.map(([f]) => f).join(", ")}\n\n`;
  const body = p.map(([f, sql]) => `-- ===================== ${f} =====================\n${sql.trimEnd()}\n`).join("\n");
  const tail = last
    ? `\n-- ===================== copy only =====================\n-- Adam's templates stay his own: clear the few that the migrations above add.\ndelete from public.templates;\n\nselect 'All ${n} parts done. Next: sign up at /join, then make yourself the coach (see the setup guide).' as result;\n`
    : `\nselect 'Part ${i + 1} of ${n} done. Now run part ${i + 2}.' as result;\n`;
  writeFileSync(join(out, `part-${String(i + 1).padStart(2, "0")}-of-${String(n).padStart(2, "0")}.sql`), head + body + tail);
});
console.log(`${files.length} migrations in ${n} parts -> ${out}`);
