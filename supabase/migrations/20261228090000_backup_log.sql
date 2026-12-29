-- #100, owner decision of 2026-12-28: the nightly backup is made on the owner's Mac and kept in
-- Switzerland (scripts/db-backup/backup.sh; docs/security.md, "Backups and alerts"). A Mac can
-- stay off, so each finished backup leaves one row here, and the daily "Backup check" workflow
-- asks the Worker (GET /health) how old the newest one is. A new table: nothing an app in the
-- stores uses changes.

create table public.backup_log (
  finished_at timestamptz primary key default now(),
  -- The stored file's name and size: what to look for in the bucket.
  file text not null,
  bytes bigint not null check (bytes > 0)
);

comment on table public.backup_log is
  'One row per finished database backup. Written by the backup script (role postgres), read by the Worker (service_role). No app reads it.';

-- No policy: the rules let nobody in. The backup writes as postgres, the Worker reads as
-- service_role, and both pass the rules by.
alter table public.backup_log enable row level security;

-- No a_require_terms trigger, unlike the tables an account writes: no account can write this one
-- (supabase/tests/terms_acceptance.sql names it as an exception).
--
-- Unlike the other tables in public, this one is no app's business: the Data API serves it to the
-- Worker's key only, and only to read. Supabase's defaults give that key every right on a new
-- table: taken back first.
revoke all on table public.backup_log from public, anon, authenticated, service_role;
grant select on table public.backup_log to service_role;
