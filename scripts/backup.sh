#!/usr/bin/env bash
# Weekly off-site backup of one app (database + storage files), encrypted, to Cloudflare R2.
# Run by .github/workflows/backup.yml once for each app. See docs/backups.md.
#
#   APP              short name used as the folder in the bucket (main, trial)
#   DB_URL           Supabase session pooler connection string (port 5432), with the database password
#   STORAGE_KEY_ID   Supabase Storage S3 access key id
#   STORAGE_SECRET   Supabase Storage S3 secret key
#   R2_ACCOUNT_ID, R2_KEY_ID, R2_SECRET, R2_BUCKET   Cloudflare R2
#   BACKUP_PASSWORD  encrypts everything; without it the backups can't be read (keep it in a password manager)
set -euo pipefail

: "${APP:?}" "${DB_URL:?}" "${R2_ACCOUNT_ID:?}" "${R2_KEY_ID:?}" "${R2_SECRET:?}" "${R2_BUCKET:?}" "${BACKUP_PASSWORD:?}"
DAY=$(date -u +%F)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Project ref and region come from the pooler address:
#   postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
REF=$(sed -nE 's#^postgres(ql)?://postgres\.([a-z0-9]+):.*#\2#p' <<<"$DB_URL")
REGION=$(sed -nE 's#.*@aws-[0-9]+-([a-z0-9-]+)\.pooler\.supabase\.com.*#\1#p' <<<"$DB_URL")
if [[ -z "$REF" || -z "$REGION" ]]; then
  echo "::error::${APP}: the database secret should be the Session pooler connection string (it has postgres.<ref> and pooler.supabase.com in it)."
  exit 1
fi

# rclone remotes, all from environment variables (nothing written to disk).
export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET"
export RCLONE_CONFIG_R2_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
export RCLONE_CONFIG_SAFE_TYPE=crypt
export RCLONE_CONFIG_SAFE_REMOTE="r2:${R2_BUCKET}"
export RCLONE_CONFIG_SAFE_FILENAME_ENCRYPTION=standard
export RCLONE_CONFIG_SAFE_DIRECTORY_NAME_ENCRYPTION=true
RCLONE_CONFIG_SAFE_PASSWORD=$(rclone obscure "$BACKUP_PASSWORD")
export RCLONE_CONFIG_SAFE_PASSWORD
export RCLONE_CONFIG_SUPA_TYPE=s3
export RCLONE_CONFIG_SUPA_PROVIDER=Other
export RCLONE_CONFIG_SUPA_ACCESS_KEY_ID="${STORAGE_KEY_ID:-}"
export RCLONE_CONFIG_SUPA_SECRET_ACCESS_KEY="${STORAGE_SECRET:-}"
export RCLONE_CONFIG_SUPA_ENDPOINT="https://${REF}.storage.supabase.co/storage/v1/s3"
export RCLONE_CONFIG_SUPA_REGION="$REGION"
export RCLONE_CONFIG_SUPA_FORCE_PATH_STYLE=true

# 1. Database: app data (public), sign-in accounts (auth) and the storage file list (storage).
echo "== ${APP}: database"
DUMP="$WORK/${APP}-${DAY}.dump"
if ! pg_dump "$DB_URL" -Fc --no-owner --no-privileges -n public -n auth -n storage -f "$DUMP"; then
  echo "::warning::${APP}: full dump failed, trying app data only (public schema)."
  pg_dump "$DB_URL" -Fc --no-owner --no-privileges -n public -f "$DUMP"
fi
ls -lh "$DUMP"
rclone copyto "$DUMP" "safe:${APP}/db/${APP}-${DAY}.dump"

# 2. Storage files (photos, videos, check-in media, vault): mirror each bucket. Anything changed or
#    deleted since last week is kept in storage-removed/<date> for 8 weeks, then cleared.
if [[ -n "${STORAGE_KEY_ID:-}" && -n "${STORAGE_SECRET:-}" ]]; then
  echo "== ${APP}: storage files"
  BUCKETS=$(rclone lsf --dirs-only supa: | sed 's#/$##')
  for b in $BUCKETS; do
    echo "-- bucket $b"
    rclone sync "supa:$b" "safe:${APP}/storage/$b" --backup-dir "safe:${APP}/storage-removed/${DAY}/$b" \
      --transfers 8 --checkers 16 --timeout 30m --stats-one-line --stats 60s
  done
else
  echo "::warning::${APP}: no storage keys set, so photos and videos were not backed up."
fi

# 3. Keep 12 weekly database copies and 8 weeks of removed files.
echo "== ${APP}: tidy old copies"
rclone delete "safe:${APP}/db" --min-age 85d || true
rclone delete "safe:${APP}/storage-removed" --min-age 56d --rmdirs || true

echo "== ${APP}: done"
rclone size "safe:${APP}" || true
