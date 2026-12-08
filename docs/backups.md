# Off-site backups

Supabase Pro already keeps 7 days of daily database backups, inside Supabase. This adds a weekly copy
somewhere else (Cloudflare R2), so a problem with the Supabase account or project can't take everything.

- **What:** each app's database (app data, sign-in accounts, the storage file list) and every storage
  file (progress photos, set videos, check-in media, vault files).
- **When:** Sundays 14:00 UTC (Monday about 3am NZ), from `.github/workflows/backup.yml`. Run it any time
  from GitHub > Actions > Weekly backup > Run workflow. A failed run emails the repo owner.
- **Kept:** 12 weekly database copies. Files are mirrored; anything changed or deleted is kept for 8 more
  weeks under `storage-removed/<date>`, then cleared (so set videos that auto-delete at 8 weeks are gone
  from backups by about week 16).
- **Encrypted:** everything, file names too, with rclone crypt (XSalsa20-Poly1305) using `BACKUP_PASSWORD`
  before it leaves GitHub. Cloudflare only ever holds scrambled files. **Lose the password and the backups
  can't be opened.** Keep it in a password manager, not only in GitHub.
- **Health data:** backups hold client health information, so treat the R2 keys, the database secrets and
  the backup password like the database itself. R2 bucket location: Western Europe.

## Secrets (GitHub > Settings > Secrets and variables > Actions)

| Secret | What |
| --- | --- |
| `MAIN_DB_URL` | Main app: Supabase > Connect > Session pooler connection string, password filled in |
| `MAIN_STORAGE_KEY_ID` / `MAIN_STORAGE_SECRET` | Main app: Supabase > Storage > S3 > Access keys |
| `TRIAL_DB_URL`, `TRIAL_STORAGE_KEY_ID`, `TRIAL_STORAGE_SECRET` | Same for the coach-trial project (skipped if not set) |
| `R2_ACCOUNT_ID`, `R2_KEY_ID`, `R2_SECRET` | Cloudflare R2 account id and an API token's S3 keys (Object Read & Write, this bucket only) |
| `BACKUP_PASSWORD` | Long random password that encrypts the backups |

Optional variable `R2_BUCKET` (default `impact-backups`).

## Restore (needs a computer)

1. Install rclone and PostgreSQL 17 client tools.
2. Set up the same remotes `scripts/backup.sh` builds, with the same R2 keys and `BACKUP_PASSWORD`
   (`rclone config`, or copy the `RCLONE_CONFIG_*` lines from the script into your shell).
3. See what's there: `rclone ls safe:main/db` (decrypted names).
4. Database: `rclone copy safe:main/db/main-YYYY-MM-DD.dump .` then into a **new, empty** Supabase project
   (never over the live one first): `pg_restore --no-owner --no-privileges --clean --if-exists -d "<new
   project's session pooler URL>" -n public main-YYYY-MM-DD.dump`. Add `-n auth` to bring back sign-in
   accounts (same passwords) and `-n storage` for the file list. Some Supabase-managed objects may report
   harmless "already exists" errors.
5. Files: `rclone copy safe:main/storage/<bucket> supa:<bucket>` with `supa` pointing at the new project's
   Storage S3 keys. Make the buckets in the new project first, with the same names and settings.
6. Point Vercel at the new project (URL + keys), redeploy, sign in and check a client's photos.

One table or one client's data: restore the dump into a spare project and copy the rows across in the
SQL editor, rather than restoring over live data.
