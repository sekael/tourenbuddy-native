-- Terms of use: each app asks for the text it carries (owner, 2026-12-22).
--
-- One version in force for all apps locked somebody out at every change. Raised: every app with the
-- older text asked for an update the stores didn't have yet (production, 2026-12-22). Not raised:
-- nobody new could accept anything in the app with the newer text. So terms_current_version() is
-- now the OLDEST version that still lets a user in, and an app records the version it shows, that
-- one or a newer one. New terms need no migration; raising the minimum does, and still locks out
-- every app with an older text (docs/publishing.md, "New terms of use").
--
-- Expand only: apps up to 1.7.0 keep calling terms_status() and accept_terms() as before.

comment on function public.terms_current_version() is
  'The oldest terms version that still lets a user in. Raising it locks out every app with an older text.';

-- Any version from the minimum up to today (a day of slack for time zones), so an app always
-- records exactly the text it shows.
create or replace function public.accept_terms(p_version text)
returns table (current_version text, accepted_version text)
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_version is null
     or p_version !~ '^\d{4}-\d{2}-\d{2}$'
     or p_version < public.terms_current_version()
     or p_version > to_char(now() + interval '1 day', 'YYYY-MM-DD') then
    raise exception 'terms_version_mismatch' using errcode = 'P0001';
  end if;
  insert into public.terms_acceptances (user_id, email, version)
  select v_uid, u.email, p_version
    from auth.users u
   where u.id = v_uid
     and not exists (
       select 1 from public.terms_acceptances a where a.user_id = v_uid and a.version = p_version
     );
  return query select public.terms_current_version(), p_version;
end;
$$;

-- For apps up to 1.7.0, which open only when the accepted version equals the one in force: a newer
-- acceptance (on another device) counts as that one.
create or replace function public.terms_status()
returns table (current_version text, accepted_version text)
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select public.terms_current_version(),
         (select case when max(a.version) >= public.terms_current_version()
                      then public.terms_current_version()
                      else max(a.version) end
            from public.terms_acceptances a
           where a.user_id = auth.uid())
   where auth.uid() is not null;
$$;

-- For later apps: the minimum and the newest version the caller accepted. Runs as the caller, whose
-- own records are all RLS shows.
create function public.terms_gate()
returns table (current_version text, accepted_version text)
  language sql
  stable
  set search_path = ''
as $$
  select public.terms_current_version(),
         (select max(a.version) from public.terms_acceptances a where a.user_id = auth.uid())
   where auth.uid() is not null;
$$;

grant execute on function public.terms_gate() to authenticated;

-- Enforcement (still off): the minimum or anything newer.
create or replace function public.terms_ok()
returns boolean
  language plpgsql
  stable
  security definer
  set search_path = ''
as $$
begin
  if not public.terms_enforced() or auth.uid() is null then
    return true;
  end if;
  if exists (
    select 1
      from public.terms_acceptances a
     where a.user_id = auth.uid()
       and a.version >= public.terms_current_version()
  ) then
    return true;
  end if;
  raise exception 'terms_not_accepted'
    using errcode = 'P0001', hint = 'Accept the current terms of use in the app.';
end;
$$;
