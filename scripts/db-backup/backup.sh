#!/bin/bash
# The nightly backup of the production database (docs/security.md, "Backups and alerts").
#
# Runs on the owner's Mac, once a day through launchd (`backup.sh install`): dumps every row with
# pg_dump, encrypts the dump with age for a key whose private half is in no file this script can
# read, stores the encrypted file in a private bucket in Switzerland (Infomaniak), deletes the
# files older than 30 days and writes one row into `public.backup_log`, which the daily "Backup
# check" workflow reads through the Worker. The readable dump never leaves this Mac, and the
# database password is in the Keychain only. GitHub sees neither.
#
# Setup: docs/publishing.md, "Database backup". Restore: docs/incident-response.md, "Restore the
# database". Not in the dump: the schema (the migrations have it), the files in Storage, the Vault
# secrets.
#
#   backup.sh            make one backup now
#   backup.sh install    copy this script to ~/.tourenbuddy-backup and run it daily at 12:30
#   backup.sh uninstall  stop the daily run (the folder and the Keychain items stay)
#
# macOS ships bash 3.2: nothing newer is used here.
set -euo pipefail
umask 077

DIR="${TOURENBUDDY_BACKUP_DIR:-$HOME/.tourenbuddy-backup}"
LABEL=ch.tourenbuddy.db-backup
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
KEEP_DAYS=30

say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

install() {
  mkdir -p "$DIR" "$(dirname "$PLIST")"
  cp "$0" "$DIR/backup.sh"
  chmod 700 "$DIR" "$DIR/backup.sh"
  if [ ! -f "$DIR/config" ]; then
    cat > "$DIR/config" <<'EOF'
# Where the backup reads and writes. No secret belongs in this file: the database password and the
# storage keys are in the Keychain (docs/publishing.md, "Database backup").

# Supabase dashboard → Connect → Session pooler: host, port, user and database of that string.
PGHOST=
PGPORT=5432
PGUSER=
PGDATABASE=postgres

# The public key that `age-keygen` printed (age1…).
BACKUP_AGE_RECIPIENT=

BACKUP_S3_ENDPOINT=https://s3.gva2.infomaniak.cloud
BACKUP_S3_REGION=gva2
BACKUP_S3_BUCKET=
EOF
    chmod 600 "$DIR/config"
    echo "Fill in $DIR/config, then run this again."
    exit 0
  fi
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$DIR/backup.sh</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>30</integer></dict>
  <key>StandardOutPath</key><string>$DIR/backup.log</string>
  <key>StandardErrorPath</key><string>$DIR/backup.log</string>
</dict>
</plist>
EOF
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "Installed: daily at 12:30, or at the next wake after it. Log: $DIR/backup.log"
  echo "Try it now: $DIR/backup.sh"
}

uninstall() {
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "The daily run is off. $DIR and the Keychain items are untouched."
}

case "${1:-run}" in
  install) install; exit 0 ;;
  uninstall) uninstall; exit 0 ;;
  run) ;;
  *) echo "usage: backup.sh [install|uninstall]" >&2; exit 2 ;;
esac

# launchd starts with a bare PATH. pg_dump must be the server's major version: a newer one writes
# settings the server does not know at a restore, an older one refuses to dump.
export PATH="/opt/homebrew/opt/postgresql@17/bin:/usr/local/opt/postgresql@17/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

# Whatever stops the script ends here: the readable dump is deleted, and a failure is said once,
# in the log and on the screen. To stderr: the dump step has stdout pointed at the dump file.
work=''
result='No backup was made.'
finish() {
  status=$?
  [ -z "$work" ] || rm -rf "$work"
  [ "$status" = 0 ] && return
  say "FAILED (the lines above say where). $result" >&2
  osascript -e 'display notification "See ~/.tourenbuddy-backup/backup.log" with title "TourenBuddy backup failed"' \
    2>/dev/null || true
}
trap finish EXIT

work=$(mktemp -d)

# shellcheck source=/dev/null
. "$DIR/config"
for name in PGHOST PGPORT PGUSER PGDATABASE BACKUP_AGE_RECIPIENT BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET; do
  if [ -z "${!name:-}" ]; then
    say "$name is empty in $DIR/config" >&2
    exit 1
  fi
done
for tool in pg_dump psql age aws gzip; do
  command -v "$tool" >/dev/null || { say "$tool is not installed (docs/publishing.md, \"Database backup\")" >&2; exit 1; }
done

# The Keychain item, by the name the setup gave it. Never echoed, never an argument of a command.
secret() { security find-generic-password -a "$USER" -s "tourenbuddy-backup-$1" -w; }

export PGHOST PGPORT PGUSER PGDATABASE PGSSLMODE="${PGSSLMODE:-require}"
PGPASSWORD=$(secret db-password)
export PGPASSWORD

say "Dumping $PGDATABASE at $PGHOST"
# The flags of `supabase db dump --data-only --use-copy` (CLI 3.7.0, `--dry-run` prints them): every
# schema but Supabase's internal ones, written so that a restore loads the rows exactly as they are,
# triggers off. Left out besides: two tables of Supabase's own that the restoring role may not
# write (both empty), and the scheduled jobs with their run history (the migrations create them).
{
  echo 'SET session_replication_role = replica;'
  echo
  pg_dump \
    --data-only \
    --quote-all-identifier \
    --role "postgres" \
    --exclude-schema "information_schema|pg_*|graphql|graphql_public|pgsodium|pgsodium_masks|pgtle|repack|tiger|tiger_data|timescaledb_*|_timescaledb_*|topology|vault|etl|extensions|pgbouncer|realtime|supabase_migrations|_analytics|_realtime|_supavisor" \
    --exclude-table "auth.schema_migrations" \
    --exclude-table "storage.migrations" \
    --exclude-table "supabase_functions.migrations" \
    --exclude-table "storage.buckets_vectors" \
    --exclude-table "storage.vector_indexes" \
    --exclude-table "cron.job" \
    --exclude-table "cron.job_run_details" \
    --schema "*" |
    sed -E 's/^\\(un)?restrict .*$/-- &/'
  echo
  echo 'RESET ALL;'
} > "$work/data.sql"

# An empty or cut-off dump must not pass for a backup.
if ! grep -Eq '^COPY "auth"\."users" ' "$work/data.sql" ||
  ! grep -Eq '^COPY "public"\."tours" ' "$work/data.sql" ||
  [ "$(tail -n 1 "$work/data.sql")" != 'RESET ALL;' ]; then
  say "The dump is incomplete: the accounts, the tours or its last line are missing." >&2
  exit 1
fi

file="tourenbuddy-$(date -u +%Y-%m-%dT%H%MZ).sql.gz.age"
gzip -c "$work/data.sql" | age -r "$BACKUP_AGE_RECIPIENT" -o "$work/$file"
rm "$work/data.sql"
bytes=$(wc -c < "$work/$file" | tr -d ' ')

AWS_ACCESS_KEY_ID=$(secret s3-access-key)
AWS_SECRET_ACCESS_KEY=$(secret s3-secret-key)
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION="$BACKUP_S3_REGION"
# Checksums only where S3 asks for them: not every S3-compatible store takes the ones newer
# command line versions add to each upload.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
s3() { aws --endpoint-url "$BACKUP_S3_ENDPOINT" "$@"; }

say "Storing $file ($bytes bytes) in $BACKUP_S3_BUCKET"
s3 s3 cp "$work/$file" "s3://$BACKUP_S3_BUCKET/$file" --only-show-errors
# What is stored must be what was made.
stored=$(s3 s3api head-object --bucket "$BACKUP_S3_BUCKET" --key "$file" --query ContentLength --output text)
if [ "$stored" != "$bytes" ]; then
  say "Stored $stored bytes of $bytes." >&2
  exit 1
fi

# The record the "Backup check" workflow reads: only now is the backup made and stored.
result="$file is stored, but could not be recorded: \"Backup check\" will not count it."
psql --no-psqlrc --quiet -v ON_ERROR_STOP=1 -v file="$file" -v bytes="$bytes" <<'SQL'
insert into public.backup_log (file, bytes) values (:'file', :bytes);
SQL
result="$file is stored and recorded, but the files older than $KEEP_DAYS days could not be deleted."

# Older than 30 days: gone, as the privacy policy says. The bucket's own lifecycle rule does the
# same when this Mac stays off (docs/publishing.md); here it happens with every run.
cutoff=$(date -u -v-"$KEEP_DAYS"d +%Y-%m-%d 2>/dev/null || date -u -d "$KEEP_DAYS days ago" +%Y-%m-%d)
s3 s3api list-objects-v2 --bucket "$BACKUP_S3_BUCKET" --prefix tourenbuddy- --query 'Contents[].Key' --output text |
  tr '\t' '\n' |
  while read -r key; do
    day=${key#tourenbuddy-}
    day=${day%%T*}
    case "$day" in
      [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
      *) continue ;;
    esac
    if [[ "$day" < "$cutoff" ]]; then
      say "Deleting $key (older than $KEEP_DAYS days)"
      s3 s3 rm "s3://$BACKUP_S3_BUCKET/$key" --only-show-errors
    fi
  done

say "Done: $file"
