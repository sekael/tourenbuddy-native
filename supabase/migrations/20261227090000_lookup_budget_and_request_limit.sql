-- Risk assessment (#100), the owner's review of 2026-12-27. Each item: docs/security.md.
--
-- Backward compatible: both functions keep their name, argument and result. An app built before
-- this migration sees "nobody found" above the lookup budget (as since D3) and its general "could
-- not send" message above the request limit.
--
--   D3  The phone lookup budget was far above any honest use (5,000 numbers a call, 200,000 a day).
--   D19 Friend requests to the same account had no limit: withdrawn and sent again without end.

-- ── D3: a lower budget for phone lookups ────────────────────────────────────────────────────────
-- 1,000 numbers a call and 5,000 a day (owner, 2026-12-27; was 5,000 and 200,000). What the apps
-- send: iOS and Android ask for one contact's numbers at a time and once for an import; the web app
-- asks for every number it has no account for, once per open contact list or calendar (it asked
-- again at every reload of the list until this change: use-phone-directory.web.ts). 5,000 a day is
-- 50 such rounds for 100 numbers. One Swiss mobile prefix has 10 million numbers: 2,000 days for
-- one account. Above the limit the lookups answer "nobody found", never an error, as before.
create or replace function public.fn_phone_lookup_allowance(p_requested integer)
returns integer
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  c_per_call constant integer := 1000;
  c_per_day constant integer := 5000;
  v_uid uuid := auth.uid();
  v_used integer;
  v_allowed integer;
begin
  if v_uid is null or coalesce(p_requested, 0) <= 0 then
    return 0;
  end if;

  -- The upsert also locks the row, so two calls at once can't both spend the same budget.
  insert into public.phone_lookup_usage as u (user_id, day, lookups)
  values (v_uid, current_date, 0)
  on conflict (user_id) do update
    set day = excluded.day,
        lookups = case when u.day = excluded.day then u.lookups else 0 end
  returning u.lookups into v_used;

  v_allowed := greatest(0, least(p_requested, c_per_call, c_per_day - v_used));
  if v_allowed > 0 then
    update public.phone_lookup_usage set lookups = lookups + v_allowed where user_id = v_uid;
  end if;
  return v_allowed;
end;
$$;

-- As before: a helper of the lookups, no client may call it.
revoke all on function public.fn_phone_lookup_allowance(integer) from public, anon, authenticated;

-- ── D19: at most three requests to the same account in seven days ───────────────────────────────
-- One request can be pending per pair (friend_requests_pending_pair_idx), but it could be withdrawn
-- and sent again without end, and sent again right after a decline: each one a push and possibly a
-- mail to the other side. Blocking stopped it (D7); now the sender runs out first. Every request
-- of the last seven days counts, whatever became of it. The refusal is about the caller's own
-- requests only, and it comes after the block checks, so it tells nothing new about the other side.
create index if not exists friend_requests_pair_created_idx
  on public.friend_requests (from_user_id, to_user_id, created_at);

create or replace function public.send_friend_request(p_to_user_id uuid)
returns public.friend_requests
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  c_max constant integer := 3;
  c_window constant interval := interval '7 days';
  v_me uuid := auth.uid();
  v_row public.friend_requests;
begin
  if v_me is null
     or not exists (select 1 from auth.users where id = v_me and phone_confirmed_at is not null)
     or not exists (select 1 from auth.users where id = p_to_user_id and phone_confirmed_at is not null)
  then
    raise exception 'new row violates row-level security policy for table "friend_requests"'
      using errcode = '42501';
  end if;

  -- Same lock key as block_user: serialises the pair
  perform pg_advisory_xact_lock(
    hashtext('block:' || least(v_me::text, p_to_user_id::text)
                      || ':' || greatest(v_me::text, p_to_user_id::text))
  );

  if exists (
    select 1 from public.user_blocks
    where blocker_user_id = p_to_user_id
      and blocked_user_id = v_me
      and unblocked_at is null
  ) then
    raise exception 'blocked_by_target' using errcode = 'P0001';
  end if;

  -- Nor to somebody the caller blocks (D12): accepted, the two would be friends across the
  -- block, and the blocked account would read the blocker's tours. No app offers this request.
  if exists (
    select 1 from public.user_blocks
    where blocker_user_id = v_me
      and blocked_user_id = p_to_user_id
      and unblocked_at is null
  ) then
    raise exception 'blocked_target' using errcode = 'P0001';
  end if;

  -- D19. The lock above serialises the pair, so two calls at once cannot both be the third.
  if (
    select count(*) from public.friend_requests
    where from_user_id = v_me
      and to_user_id = p_to_user_id
      and created_at > now() - c_window
  ) >= c_max then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;

  insert into public.friend_requests (from_user_id, to_user_id)
  values (v_me, p_to_user_id)
  returning * into v_row;

  return v_row;
end;
$$;
