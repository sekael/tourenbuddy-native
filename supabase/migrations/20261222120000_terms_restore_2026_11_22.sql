-- Hotfix: 20261217120000 reached production before any app carrying the terms of 2026-12-17
-- shipped, so every released app asked for an update nobody could install. Back to the version the
-- released apps carry; the release that ships the new terms puts them in force in a new migration.

create or replace function public.terms_current_version()
returns text
  language sql
  stable
  set search_path = ''
as $$ select '2026-11-22' $$;

-- The version in force counts as accepted whenever a record of it exists, not only when it is the
-- latest one. Whoever accepted 2026-12-17 in a preview would otherwise be asked for 2026-11-22
-- again forever: accept_terms finds their record and adds no newer one.
create or replace function public.terms_status()
returns table (current_version text, accepted_version text)
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select public.terms_current_version(),
         (select a.version
            from public.terms_acceptances a
           where a.user_id = auth.uid()
           order by (a.version = public.terms_current_version()) desc, a.accepted_at desc
           limit 1)
   where auth.uid() is not null;
$$;
