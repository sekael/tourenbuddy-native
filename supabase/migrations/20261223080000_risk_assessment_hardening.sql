-- Risk assessment (#100): what the audit found in the database (docs/security.md, findings D1 to D16).
--
-- Every change keeps each function's name, arguments and result columns, so the apps in the stores
-- and the web app keep working unchanged (expand then contract: nothing to contract here). What
-- changes is who gets an answer:
--   D1  list_blocked_users gave the name and number of any account the caller chose to block.
--   D2  find_phones_by_user_ids gave the number of anyone the caller sent a request to.
--   D3  The phone lookups took any amount of numbers: an account directory by brute force.
--   D4  create_contact_full / update_contact_full wrote into a foreign contact's method by its id.
--   D5  create_tour_full / update_tour_full linked a foreign contact as a tour partner.
--   D6  Repeating a report mailed the operator each time, without limit.
--   D7  A blocked account could still send its blocker a friend request.
--   D8  Declining a request told the sender the name of the account that declined.
--   D9  is_phone_verified answered about any account.
--   D10 A tour took any season value; one unknown value emptied its friends' tour lists.
--   D11 A friend who is no partner read a tour's whole row, date and track path included.
--   D12 An account could ask somebody it blocks; accepted, the two were friends across the block.
--   D13 Suggestions stayed readable, with the other's tour text, after the friendship ended.
--   D14 After a friendship ended, each inbox kept the entries naming the other.
--   D15 A withdrawn friend request stayed in the recipient's inbox, with the sender's name.
--   D16 Three functions answered a foreign id differently from an id nobody has.

-- ── D3: a daily budget for phone lookups ────────────────────────────────────────────────────────
-- Finding friends by number confirms that a number has an account: accepted, that is the feature
-- (owner, goal gate of #100). Unlimited, it also lets one account walk a whole number range. One
-- row per account: how many numbers it looked up today.
create table public.phone_lookup_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day date not null,
  lookups integer not null
);

-- Reached only through the definer functions below, like user_release_note_state.
revoke all on table public.phone_lookup_usage from anon, authenticated;
grant all on table public.phone_lookup_usage to service_role;
alter table public.phone_lookup_usage enable row level security;
-- No a_require_terms trigger, unlike every other table in public: the lookups are reads, and
-- counting them must not turn them into writes that fail for an account whose terms are out of
-- date (supabase/tests/terms_acceptance.sql names this table as the exception).

-- How many of `p_requested` numbers the caller may still look up, and books them. What the apps
-- send: iOS and Android ask for one contact's numbers at a time and once for an import; the web app
-- asks for every number it has no account for whenever the contact list loads or changes, from up
-- to two screens. 200,000 a day is 100 such rounds for an address book of 1,000 numbers. Above the
-- limit the lookups answer "nobody found", never an error (the apps show no "on TourenBuddy" hint
-- until the next day; friends and requests are not affected): apps built before the limit take
-- that as it is.
create function public.fn_phone_lookup_allowance(p_requested integer)
returns integer
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  c_per_call constant integer := 5000;
  c_per_day constant integer := 200000;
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

-- A helper of the lookups below: no client may call it (and so reset or read a budget).
revoke all on function public.fn_phone_lookup_allowance(integer) from public, anon, authenticated;

create or replace function public.find_user_by_phone(p_phone text)
returns uuid
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_normalized text := ltrim(p_phone, '+');
  v_result uuid;
begin
  if not exists (
    select 1 from auth.users
    where id = v_caller_id and phone_confirmed_at is not null
  ) then
    return null;
  end if;

  if public.fn_phone_lookup_allowance(1) = 0 then
    return null;
  end if;

  -- Nobody across a block, either way: as find_users_by_phones below.
  select u.id into v_result
  from auth.users u
  where u.phone = v_normalized
    and u.phone_confirmed_at is not null
    and u.id <> v_caller_id
    and not exists (
      select 1 from public.user_blocks ub
      where ub.unblocked_at is null
        and (
          (ub.blocker_user_id = u.id          and ub.blocked_user_id = v_caller_id)
          or
          (ub.blocker_user_id = v_caller_id   and ub.blocked_user_id = u.id)
        )
    )
  limit 1;

  return v_result;
end;
$$;

create or replace function public.find_users_by_phones(p_phones text[])
returns table (phone text, user_id uuid)
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_allowed integer;
  v_normalized text[];
begin
  if not exists (
    select 1 from auth.users
    where id = v_caller_id and phone_confirmed_at is not null
  ) then
    return;
  end if;

  v_allowed := public.fn_phone_lookup_allowance(coalesce(cardinality(p_phones), 0));
  if v_allowed = 0 then
    return;
  end if;

  -- Only the numbers within the budget are looked up; the rest count as not found.
  select array_agg(ltrim(p, '+'))
  into v_normalized
  from unnest(p_phones[1:v_allowed]) as p;

  return query
  select ('+' || u.phone)::text, u.id
  from auth.users u
  where u.phone = any(v_normalized)
    and u.phone_confirmed_at is not null
    and u.id <> v_caller_id
    and not exists (
      select 1 from public.user_blocks ub
      where ub.unblocked_at is null
        and (
          (ub.blocker_user_id = u.id          and ub.blocked_user_id = v_caller_id)
          or
          (ub.blocker_user_id = v_caller_id   and ub.blocked_user_id = u.id)
        )
    );
end;
$$;

-- Asked before a number is added to the caller's own account. Any signed-in account may ask, so
-- it draws on the same budget.
create or replace function public.is_phone_registered(p_phone text)
returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_normalized text := ltrim(p_phone, '+');
begin
  if v_caller_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- Over the budget: "not registered". Adding a taken number then fails at the code, as before.
  if public.fn_phone_lookup_allowance(1) = 0 then
    return false;
  end if;

  return exists (
    select 1
    from auth.users
    where phone = v_normalized
      and phone_confirmed_at is not null
      and id <> v_caller_id
  );
end;
$$;

-- ── D2: a request alone no longer reveals the recipient's number ────────────────────────────────
-- The number of someone the caller asked (request still pending) was returned to show the request
-- in the caller's list. An account's id is enough to send a request (the co-partners of a shared
-- tour show theirs), so that handed out numbers the caller never had. Now only a number the caller
-- already holds in their own contacts comes back for a request they sent. Friends, and whoever
-- sent the caller a request, are answered as before.
create or replace function public.find_phones_by_user_ids(p_user_ids uuid[])
returns table (user_id uuid, phone text)
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
begin
  if not exists (
    select 1 from auth.users where id = v_caller_id and phone_confirmed_at is not null
  ) then
    return;
  end if;

  return query
  select u.id, ('+' || u.phone)::text
  from auth.users u
  where u.id = any(p_user_ids)
    and u.phone_confirmed_at is not null
    and (
      exists (
        select 1 from public.friend_requests fr
        where fr.status = 'pending'
          and fr.from_user_id = u.id
          and fr.to_user_id = v_caller_id
      )
      or (
        exists (
          select 1 from public.friend_requests fr
          where fr.status = 'pending'
            and fr.from_user_id = v_caller_id
            and fr.to_user_id = u.id
        )
        and exists (
          select 1 from public.contact_methods cm
          where cm.user_id = v_caller_id
            and cm.method_type = 'phone'::public.contact_method_type
            and ltrim(cm.value, '+') = u.phone
        )
      )
      or exists (
        select 1 from public.friendships f
        where (f.request_user_id = v_caller_id and f.response_user_id = u.id)
           or (f.request_user_id = u.id and f.response_user_id = v_caller_id)
      )
    )
    and not exists (
      select 1 from public.user_blocks ub
      where ub.unblocked_at is null
        and (
          (ub.blocker_user_id = u.id          and ub.blocked_user_id = v_caller_id)
          or
          (ub.blocker_user_id = v_caller_id   and ub.blocked_user_id = u.id)
        )
    );
end;
$$;

-- ── D1: the blocked list names only whom the caller was allowed to know ─────────────────────────
-- block_user takes any account id (blocking must stay that easy), and this list then returned that
-- account's name and number: find_user_by_phone, block, list turned any number into a name. Now:
--   the name   only if the two were connected, or the blocked account once sent the caller a
--              request (both showed the caller that name before the block);
--   the number in those cases too, or when the caller holds it in their own contacts.
-- Same columns as before; what the caller may not know is null. The apps name a blocked account by
-- the caller's own contact first, then by this name, then by the number.
create or replace function public.list_blocked_users()
returns table (user_id uuid, phone text, first_name text, last_name text)
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  return query
  select
    u.id,
    case
      when not (k.knew_them or k.holds_number) then null
      when u.phone is null or u.phone = '' then null
      else ('+' || u.phone)
    end::text,
    case when k.knew_them then up.first_name end,
    case when k.knew_them then up.last_name end
  from public.user_blocks ub
  join auth.users u on u.id = ub.blocked_user_id
  left join public.user_profile up on up.id = ub.blocked_user_id
  cross join lateral (
    select
      exists (
        select 1 from public.friend_requests fr
        where (fr.from_user_id = ub.blocked_user_id and fr.to_user_id = ub.blocker_user_id)
           or (fr.from_user_id = ub.blocker_user_id and fr.to_user_id = ub.blocked_user_id
               and fr.status = 'accepted')
      ) as knew_them,
      exists (
        select 1 from public.contact_methods cm
        where cm.user_id = ub.blocker_user_id
          and cm.method_type = 'phone'::public.contact_method_type
          and ltrim(cm.value, '+') = u.phone
      ) as holds_number
  ) k
  where ub.blocker_user_id = auth.uid()
    and ub.unblocked_at is null;
end;
$$;

-- ── D4: contact methods are written only into the caller's own contacts ─────────────────────────
-- The upsert by method id updated whatever row had that id, also a method of somebody else's
-- contact (SECURITY DEFINER bypasses RLS; the owner gate above it checks the contact, not the
-- method). The ids are random, so this needed a leaked id, but then it rewrote a foreign contact's
-- number. Now a method that isn't the caller's is left untouched. The caller's own methods update
-- exactly as before.
create or replace function public.create_contact_full(
  p_id uuid, p_first_name text, p_last_name text, p_display_name text, p_methods jsonb
)
returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_method jsonb;
begin
  insert into public.contacts (id, user_id, first_name, last_name, display_name)
  values (p_id, auth.uid(), p_first_name, p_last_name, p_display_name)
  on conflict (id) do nothing;

  -- Owner gate: a client-UUID collision with a foreign contact must NOT let us
  -- reconcile (write) into someone else's methods (SECURITY DEFINER bypasses RLS).
  -- On our own row (fresh insert OR idempotent replay) this passes and reconciles.
  if not exists (select 1 from public.contacts where id = p_id and user_id = auth.uid()) then
    raise exception 'Contact not found or access denied';
  end if;

  -- Replace the whole method set (idempotent by client-minted method id).
  delete from public.contact_methods cm
  where cm.contact_id = p_id
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_methods, '[]'::jsonb)) m
      where (m ->> 'id')::uuid = cm.id
    );

  -- Clear primaries first so upserting the new primary can't collide with the old one
  -- on the one_primary_phone/email partial unique indexes mid-statement.
  update public.contact_methods set is_primary = false where contact_id = p_id;

  for v_method in select * from jsonb_array_elements(coalesce(p_methods, '[]'::jsonb))
  loop
    insert into public.contact_methods as cm (id, contact_id, method_type, value, label, is_primary)
    values (
      (v_method ->> 'id')::uuid,
      p_id,
      (v_method ->> 'method_type')::public.contact_method_type,
      v_method ->> 'value',
      v_method ->> 'label',
      coalesce((v_method ->> 'is_primary')::boolean, false)
    )
    on conflict (id) do update set
      method_type = excluded.method_type,
      value       = excluded.value,
      label       = excluded.label,
      is_primary  = excluded.is_primary
    -- The method-id gate: only a method of the caller's own contacts is updated.
    where cm.user_id = auth.uid();
  end loop;
end;
$$;

create or replace function public.update_contact_full(
  p_id uuid, p_first_name text, p_last_name text, p_display_name text, p_methods jsonb
)
returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_owner uuid;
  v_method jsonb;
begin
  select user_id into v_owner from public.contacts where id = p_id;

  -- gone: soft no-op. Never insert, so a replayed update can't resurrect a deleted contact.
  if not found then
    return false;
  end if;

  -- not the owner: nothing is written (SECURITY DEFINER bypasses RLS, this is the only gate), and
  -- the answer is the one for "gone": an error here told the caller that somebody else has a
  -- contact with this id (D16).
  if v_owner <> auth.uid() then
    return false;
  end if;

  update public.contacts set
    first_name   = p_first_name,
    last_name    = p_last_name,
    display_name = p_display_name
  where id = p_id;

  -- Same whole-set reconciliation as create_contact_full.
  delete from public.contact_methods cm
  where cm.contact_id = p_id
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_methods, '[]'::jsonb)) m
      where (m ->> 'id')::uuid = cm.id
    );

  update public.contact_methods set is_primary = false where contact_id = p_id;

  for v_method in select * from jsonb_array_elements(coalesce(p_methods, '[]'::jsonb))
  loop
    insert into public.contact_methods as cm (id, contact_id, method_type, value, label, is_primary)
    values (
      (v_method ->> 'id')::uuid,
      p_id,
      (v_method ->> 'method_type')::public.contact_method_type,
      v_method ->> 'value',
      v_method ->> 'label',
      coalesce((v_method ->> 'is_primary')::boolean, false)
    )
    on conflict (id) do update set
      method_type = excluded.method_type,
      value       = excluded.value,
      label       = excluded.label,
      is_primary  = excluded.is_primary
    -- The method-id gate, as in create_contact_full.
    where cm.user_id = auth.uid();
  end loop;

  return true;
end;
$$;

-- ── D5: a tour's partners are the tour owner's own contacts ─────────────────────────────────────
-- create_tour_full and update_tour_full insert the partner ids they are given, and only the tour
-- was owner-checked: a foreign contact's id made that contact (and the account behind its number)
-- a partner of the caller's tour. `user_id` on a partner row is the tour's owner (set by
-- trg_derive_tour_partner_user_id), so one more foreign key says it for every writer: the
-- contact's owner must be the tour's owner. NOT VALID adds it without reading the table under a
-- lock; new rows are checked from now on, and the validation below checks the existing ones
-- without blocking writes. Rows that fail it (none locally) keep the constraint unvalidated
-- rather than failing the migration.
alter table public.tour_partners
  add constraint tour_partners_contact_owner_fkey
  foreign key (contact_id, user_id) references public.contacts (id, user_id) on delete cascade
  not valid;

do $$
begin
  alter table public.tour_partners validate constraint tour_partners_contact_owner_fkey;
exception when foreign_key_violation then
  raise warning 'tour_partners holds partners that are not the tour owner''s contacts: '
    'tour_partners_contact_owner_fkey stays NOT VALID (new rows are checked). Look at them: '
    'select tp.* from tour_partners tp join contacts c on c.id = tp.contact_id where c.user_id <> tp.user_id';
end;
$$;

-- ── D6: a report mails the operator once, not on every repeat ───────────────────────────────────
-- report_user upserts, and each repeat sent another mail: a loop could fill the moderation inbox
-- and use up the mail quota that sign-in codes need too. A repeat within a day of the last mail
-- about that report, and anything beyond ten mails a day from one reporter, is still stored but
-- mails nobody. `alerted_at` is that last mail: report_user renews created_at on every repeat, so
-- measured from there, somebody repeating twice a day would never be heard again.
alter table public.abuse_reports add column alerted_at timestamptz;
comment on column public.abuse_reports.alerted_at is
  'When the operator was last mailed about this report (fn_dispatch_abuse_report).';

create or replace function public.fn_dispatch_abuse_report()
returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if new.alerted_at > now() - interval '1 day' then
    return null;
  end if;
  if (
    select count(*) from public.abuse_reports r
     where r.reporter_user_id = new.reporter_user_id
       and r.alerted_at > now() - interval '1 day'
  ) >= 10 then
    return null;
  end if;

  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'notify_hook_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'notify_webhook_secret';

  if coalesce(v_url, '') !~ '^https?://' or coalesce(v_secret, '') = '' then
    return null;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/moderation/report',
    body := jsonb_build_object(
      'id', new.id,
      'reporter_user_id', new.reporter_user_id,
      'reported_user_id', new.reported_user_id,
      'reason', new.reason,
      'created_at', new.created_at
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notify-secret', v_secret
    )
  );
  -- Not one of the trigger's columns (reason, created_at): this does not fire it again.
  update public.abuse_reports set alerted_at = now() where id = new.id;
  return null;
exception when others then
  raise warning 'fn_dispatch_abuse_report failed for %: %', new.id, sqlerrm;
  return null;
end;
$$;

-- ── D7 + D9: a request is sent through one function that checks for itself ──────────────────────
-- The block check here and the one in the insert rule both read user_blocks with the caller's
-- rights, and user_blocks shows a row to its blocker only: the blocked account never saw the block,
-- so both checks passed and the request went through. The function now runs with definer rights
-- and makes every check of the former rule itself: caller signed in and phone-verified, recipient
-- phone-verified, not blocked by the recipient, and not blocking the recipient (D12). Same name,
-- argument, result and errors ('blocked_by_target'; 42501 where the rule refused), so every app
-- keeps working.
create or replace function public.send_friend_request(p_to_user_id uuid)
returns public.friend_requests
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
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

  insert into public.friend_requests (from_user_id, to_user_id)
  values (v_me, p_to_user_id)
  returning * into v_row;

  return v_row;
end;
$$;

-- Requests are created by send_friend_request alone. Every app has sent them through it since the
-- function exists; the insert rule let a client skip it, had the same blind block check, and
-- needed is_phone_verified to answer about the recipient (D9).
drop policy friend_requests_insert on public.friend_requests;

-- D9: answers about the caller only. It told any signed-in account whether any other account has a
-- verified number. Its remaining callers (block_user) ask about auth.uid().
create or replace function public.is_phone_verified(p_user_id uuid)
returns boolean
  language sql
  security definer
  set search_path = ''
as $$
  select exists (
    select 1 from auth.users
    where id = p_user_id
      and id = (select auth.uid())
      and phone_confirmed_at is not null
  );
$$;

-- ── D8: a decline does not name who declined ────────────────────────────────────────────────────
-- A request can go to an account the sender knows by number or id only. Accepting makes the two
-- friends, who see each other's names. Declining must not: the "responded" notification carried
-- the decliner's profile name to the sender. It is now recorded without a name (the apps show
-- "Someone responded to your friend request").
create or replace function public.fn_notify_friend_request()
returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform public.fn_emit_notification(
        array[new.to_user_id], 'friend_requests', 'received',
        p_ref := jsonb_build_object('request_id', new.id)
      );
    end if;
  elsif old.status = 'pending' and new.status = 'accepted' then
    perform public.fn_emit_notification(
      array[new.from_user_id], 'friend_requests', 'responded',
      p_ref := jsonb_build_object('request_id', new.id)
    );
  elsif old.status = 'pending' and new.status = 'denied' then
    -- fn_emit_notification always records the actor's name: written here without it.
    begin
      insert into public.notifications (recipient_id, type, action, actor_id, actor_name, ref)
      values (new.from_user_id, 'friend_requests', 'responded', new.to_user_id, null,
              jsonb_build_object('request_id', new.id));
    exception when others then
      -- As in fn_emit_notification: never abort the user's write over a notification.
      raise warning 'fn_notify_friend_request(denied) failed: %', sqlerrm;
    end;
  end if;
  return null;
end;
$$;

-- Declines recorded before this migration: take the name off them too.
update public.notifications n
   set actor_name = null
  from public.friend_requests r
 where n.type = 'friend_requests'
   and n.action = 'responded'
   and n.actor_name is not null
   and r.id::text = n.ref ->> 'request_id'
   and r.status = 'denied';

-- ── D10: a tour keeps only the seasons the apps know ────────────────────────────────────────────
-- tour_types has had this check since the baseline; seasons took any text. A friend could save a
-- tour with a value no app knows, and every app that read it dropped its whole list of friends'
-- tours. Not validated: it holds for every write from now on and never fails this migration over
-- an old row.
alter table public.tours
  add constraint tours_seasons_check
  check (seasons is null or seasons <@ array['winter', 'spring', 'summer', 'autumn']::text[])
  not valid;

-- ── D11: only a partner reads a friend's tour row ───────────────────────────────────────────────
-- friend_tours_view has always hidden the date, the times, the track path and the partners from a
-- friend who is no partner of the tour. The table underneath did not: tours_select_friend gave any
-- friend the whole row, so `GET /rest/v1/tours?id=eq.<tour>` returned what the view withheld (and
-- tours_view, read with another user's id, did the same).
--
-- The row policy now needs the partnership. The view no longer depends on that policy: it reads
-- from a definer function that applies the old policy's test (friends-visible, a friend of the
-- owner) and hides the same columns as before. Same view, same columns in the same order, so
-- every app in the stores and the web app read it unchanged; none of them reads a friend's tour
-- from `tours` or `tours_view` (checked from 1.0.0 on). The policies on tour_attachments and on the
-- two storage buckets ask for the partnership already, so they keep finding the partner's row.
--
-- To add a column to the view later: a new function with the longer result, `create or replace
-- view` on it, then drop this one (a function's result cannot change in place).
create function public.fn_friend_tours()
returns table (
  id uuid,
  user_id uuid,
  planned_date date,
  name text,
  lon double precision,
  lat double precision,
  tour_type text,
  elevation numeric,
  gpx_filepath text,
  description text,
  seasons text[],
  start_lon double precision,
  start_lat double precision,
  end_lon double precision,
  end_lat double precision,
  start_point_name text,
  start_point_elevation integer,
  end_point_name text,
  end_point_elevation integer,
  equipment text,
  notes text,
  completed boolean,
  is_partner boolean,
  partner_names json,
  visibility text,
  unresolved_partner_count integer,
  end_date date,
  tour_types text[],
  outing_id uuid,
  outing_name text,
  outing_position integer,
  grade text,
  start_time text,
  ascent_types text[],
  descent_types text[],
  goal_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id,
    t.user_id,
    case when p.is_partner then t.planned_date else null::date end,
    t.name,
    extensions.st_x(t.goal::extensions.geometry),
    extensions.st_y(t.goal::extensions.geometry),
    t.tour_types[1],
    t.elevation,
    case when p.is_partner then t.gpx_filepath else null::text end,
    t.description,
    t.seasons,
    extensions.st_x(t.start_point::extensions.geometry),
    extensions.st_y(t.start_point::extensions.geometry),
    extensions.st_x(t.end_point::extensions.geometry),
    extensions.st_y(t.end_point::extensions.geometry),
    t.start_point_name,
    t.start_point_elevation,
    t.end_point_name,
    t.end_point_elevation,
    t.equipment,
    t.notes,
    t.completed,
    p.is_partner,
    case when p.is_partner then (
      select coalesce(json_agg(json_build_object(
        'userId', n.user_id, 'firstName', n.first_name, 'lastName', n.last_name
      )), '[]'::json)
      from public.tour_partner_names(t.id) n(user_id, first_name, last_name)
    ) else '[]'::json end,
    t.visibility,
    case when p.is_partner then public.tour_unresolved_partner_count(t.id) else 0 end,
    case when p.is_partner then t.end_date else null::date end,
    t.tour_types,
    t.outing_id,
    t.outing_name,
    t.outing_position,
    t.grade,
    case when p.is_partner then to_char(t.start_time, 'HH24:MI') else null::text end,
    t.ascent_types,
    t.descent_types,
    t.goal_name
  from public.tours t
  cross join lateral (select public.is_tour_partner(t.id) as is_partner) p
  where t.user_id <> (select auth.uid())
    and t.visibility = 'friends'
    and exists (
      select 1
      from public.friendships f
      where (f.request_user_id = (select auth.uid()) and f.response_user_id = t.user_id)
         or (f.request_user_id = t.user_id and f.response_user_id = (select auth.uid()))
    );
$$;

revoke all on function public.fn_friend_tours() from public, anon;
grant execute on function public.fn_friend_tours() to authenticated;

-- Replaced in place: the columns, their order, the grants and security_invoker stay.
create or replace view public.friend_tours_view with (security_invoker = true) as
select * from public.fn_friend_tours();

alter policy tours_select_friend on public.tours
  using (
    visibility = 'friends'
    and exists (
      select 1
      from public.friendships f
      where (f.request_user_id = (select auth.uid()) and f.response_user_id = tours.user_id)
         or (f.request_user_id = tours.user_id and f.response_user_id = (select auth.uid()))
    )
    and public.is_tour_partner(id)
  );

-- ── D12: no friendship across a block ───────────────────────────────────────────────────────────
-- send_friend_request above refuses a request in either direction while a block stands, and
-- block_user withdraws the pending ones it finds. What makes two accounts friends is the row in
-- friendships, so the rule also stands there, whatever writes the row.
create function public.fn_refuse_friendship_across_block()
returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if exists (
    select 1 from public.user_blocks b
    where b.unblocked_at is null
      and ((b.blocker_user_id = new.request_user_id and b.blocked_user_id = new.response_user_id)
        or (b.blocker_user_id = new.response_user_id and b.blocked_user_id = new.request_user_id))
  ) then
    raise exception 'blocked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function public.fn_refuse_friendship_across_block() from public, anon, authenticated;

create trigger b_refuse_across_block
  before insert on public.friendships
  for each row execute function public.fn_refuse_friendship_across_block();

-- Requests sent across a block before this migration (a blocked account could, D7; a blocker could
-- until now): withdrawn, as block_user withdraws those it finds. 'cancelled' writes no inbox entry.
update public.friend_requests r
   set status = 'cancelled', responded_at = now()
 where r.status = 'pending'
   and exists (
     select 1 from public.user_blocks b
     where b.unblocked_at is null
       and ((b.blocker_user_id = r.from_user_id and b.blocked_user_id = r.to_user_id)
         or (b.blocker_user_id = r.to_user_id and b.blocked_user_id = r.from_user_id))
   );

-- ── D13: a suggestion is read while the two may still exchange them ─────────────────────────────
-- A suggestion keeps what the suggester wrote (value) and what the tour said at the time
-- (base_value). Both sides read every row for good: the suggester still read the owner's tour text
-- after the friendship ended or after leaving the tour, the owner the former friend's. Now the
-- rule is the one for sending a suggestion (fn_assert_can_suggest): the two are friends, and the
-- suggester is a partner of the tour. The owner keeps reading a friend's suggestions after taking
-- that friend off the tour: they are about the owner's own tour. Read through the row and
-- tour_suggestion_view (security_invoker) alike; accepting, declining and withdrawing are definer
-- functions with their own checks. Nothing is deleted: friends again, the rows are back.
alter policy tour_suggestion_select_own on public.tour_suggestion
  using (
    exists (
      select 1
      from public.friendships f
      where (f.request_user_id = owner_id and f.response_user_id = suggester_id)
         or (f.request_user_id = suggester_id and f.response_user_id = owner_id)
    )
    and (
      owner_id = (select auth.uid())
      or (suggester_id = (select auth.uid()) and public.is_tour_partner(tour_id))
    )
  );

-- ── D14: when a friendship ends, each inbox loses what the other put there ──────────────────────
-- Until now only the entries about the other's tours went; entries about one's own tours (a
-- suggestion, a link, a request the former friend sent or answered) stayed, with the former
-- friend's name. Now every entry whose actor is the other goes, on both sides. The trigger is
-- re-created under a name that sorts last: removing a friendship also dissolves the two's tour
-- links (trg_evict_on_friendship_delete), which writes entries of its own, and those go too.
create or replace function public.fn_clear_notifications_on_unfriend()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  delete from public.notifications n
  using public.tours t
  where t.id = n.tour_id
    and n.action <> 'deleted'
    and (
      (n.recipient_id = old.request_user_id and t.user_id = old.response_user_id)
      or (n.recipient_id = old.response_user_id and t.user_id = old.request_user_id)
    );
  delete from public.notifications n
  where (n.recipient_id = old.request_user_id and n.actor_id = old.response_user_id)
     or (n.recipient_id = old.response_user_id and n.actor_id = old.request_user_id);
  return old;
exception when others then
  raise warning 'fn_clear_notifications_on_unfriend failed: %', sqlerrm;
  return old;
end;
$$;

drop trigger trg_clear_notifications_on_unfriend on public.friendships;
create trigger trg_z_clear_notifications_on_unfriend
  after delete on public.friendships
  for each row execute function public.fn_clear_notifications_on_unfriend();

-- ── D15: a withdrawn request leaves the recipient's inbox ───────────────────────────────────────
-- The sender withdrew, the two are strangers again, yet the recipient's inbox kept "<sender's
-- full name> sent you a friend request", shown as answered. The entry goes with the request.
-- Declined and accepted requests keep theirs: the recipient answered those itself.
create or replace function public.fn_clear_notification_on_request_withdrawn()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.recipient_id = new.to_user_id
    and n.type = 'friend_requests'
    and n.action = 'received'
    and n.ref ->> 'request_id' = new.id::text;
  return new;
exception when others then
  raise warning 'fn_clear_notification_on_request_withdrawn failed: %', sqlerrm;
  return new;
end;
$$;

create trigger trg_clear_notification_on_request_withdrawn
  after update of status on public.friend_requests
  for each row
  when (old.status = 'pending' and new.status = 'cancelled')
  execute function public.fn_clear_notification_on_request_withdrawn();

-- ── D14 and D15, continued: an open inbox learns that an entry is gone ─────────────────────────
-- The two rules above delete entries from another account's inbox. The apps follow this table
-- through Realtime with a filter on the recipient, and a delete reaches a filtered subscription
-- only when the old row carries the filtered column: the other live tables are set up for that
-- (20260605082719, "REPLICA IDENTITY FULL"), this one was not. The deleted entry stayed on an
-- open app's screen until the app was started again. Under RLS a subscriber still receives the
-- deleted row's id and nothing else.
alter table public.notifications replica identity full;

-- ── D16: a foreign id is answered like an id nobody has ─────────────────────────────────────────
-- update_tour_full and update_contact_full raised "not found or access denied" for somebody
-- else's record and returned false for a missing one; create_link_request raised its predicate
-- error for a stranger's tour and a foreign-key error for a missing one. The difference told a
-- caller that a record with a given id exists. Now each answers a foreign id as a missing one;
-- nothing was or is written in either case. The apps never send a foreign id, and "false" is the
-- answer they already handle for a record deleted meanwhile. (update_contact_full: above, D4.)
-- Both functions as they stood (20261215120000, 20261008073324), with that one branch changed.
CREATE OR REPLACE FUNCTION public.update_tour_full(p_id uuid, p_planned_date date DEFAULT NULL::date, p_name text DEFAULT NULL::text, p_goal text DEFAULT NULL::text, p_partner_ids uuid[] DEFAULT '{}'::uuid[], p_tour_type text DEFAULT NULL::text, p_elevation numeric DEFAULT NULL::numeric, p_gpx_filepath text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_seasons text[] DEFAULT NULL::text[], p_start_point text DEFAULT NULL::text, p_end_point text DEFAULT NULL::text, p_equipment text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_start_point_name text DEFAULT NULL::text, p_start_point_elevation integer DEFAULT NULL::integer, p_end_point_name text DEFAULT NULL::text, p_end_point_elevation integer DEFAULT NULL::integer, p_visibility text DEFAULT NULL::text, p_completed boolean DEFAULT NULL::boolean, p_end_date date DEFAULT NULL::date, p_tour_types text[] DEFAULT NULL::text[], p_outing jsonb DEFAULT NULL::jsonb, p_grade text DEFAULT NULL::text, p_start_time text DEFAULT NULL::text, p_ascent_types text[] DEFAULT NULL::text[], p_descent_types text[] DEFAULT NULL::text[], p_goal_name text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_old public.tours;
  v_old_partners uuid[];
  v_types text[];
  v_keep_legs boolean;
begin
  -- Update-only, owner-gated (design D3). Branch instead of a single
  -- WHERE id = p_id AND user_id = auth.uid() so we can tell "gone" (soft) from
  -- "not yours" (hard) — the latter is the SECURITY DEFINER auth gate.
  select * into v_old from public.tours where id = p_id;

  -- gone: soft no-op. Never insert, so a replayed update can't resurrect a deleted tour.
  if not found then
    return false;
  end if;

  -- not the owner: nothing is written (SECURITY DEFINER bypasses RLS, this is the only gate), and
  -- the answer is the one for "gone": an error here told the caller that somebody else has a
  -- tour with this id (#100, D16).
  if v_old.user_id <> auth.uid() then
    return false;
  end if;

  v_old_partners := public.tour_partner_user_ids(p_id);

  v_types := coalesce(
    p_tour_types,
    case when p_tour_type is not distinct from v_old.tour_types[1] then v_old.tour_types
         else array_remove(array[p_tour_type], null) end
  );
  -- A caller that knows no legs keeps them only while they still add up to its activities (D2).
  v_keep_legs := coalesce(
    v_types @> v_old.ascent_types and v_types @> v_old.descent_types
    and v_types <@ (v_old.ascent_types || v_old.descent_types),
    false
  );

  update public.tours set
    planned_date          = p_planned_date,
    name                  = p_name,
    goal                  = p_goal::geography,
    tour_types            = v_types,
    elevation             = p_elevation,
    gpx_filepath          = p_gpx_filepath,
    description           = p_description,
    seasons               = p_seasons,
    start_point           = case when p_start_point is not null then p_start_point::geography else null end,
    end_point             = case when p_end_point   is not null then p_end_point::geography   else null end,
    equipment             = p_equipment,
    notes                 = p_notes,
    start_point_name      = p_start_point_name,
    start_point_elevation = p_start_point_elevation,
    end_point_name        = p_end_point_name,
    end_point_elevation   = p_end_point_elevation,
    -- Full-row overwrite, like every other nullable field above: an omitted p_end_date
    -- CLEARS the span. Deliberate — a coalesce would make "make this single-day again"
    -- impossible to express (design: Risks).
    end_date              = p_end_date,
    -- omitted visibility / completed (null) leave the existing value untouched (design D1).
    visibility            = coalesce(p_visibility, visibility),
    completed             = coalesce(p_completed, completed),
    -- null = the caller predates outings (stale build, pre-#338 queued draft): keep (D12).
    outing_id             = case when p_outing is null then outing_id
                                 else (p_outing->>'id')::uuid end,
    outing_name           = case when p_outing is null then outing_name
                                 when p_outing->>'id' is not null then nullif(btrim(p_outing->>'name'), '') end,
    outing_position       = case when p_outing is null then outing_position
                                 when p_outing->>'id' is not null then (p_outing->>'position')::integer end,
    -- null = the caller predates grades and times: keep. '' = clear (D5).
    grade                 = case when p_grade is null then grade else nullif(btrim(p_grade), '') end,
    -- No date, no time — even for a stale caller that keeps the time (tours_start_time_check).
    start_time            = case when p_planned_date is null then null
                                 when p_start_time is null then start_time
                                 else nullif(p_start_time, '')::time end,
    ascent_types          = case when p_ascent_types is not null then nullif(p_ascent_types, '{}')
                                 when v_keep_legs then ascent_types end,
    descent_types         = case when p_descent_types is not null then nullif(p_descent_types, '{}')
                                 when v_keep_legs then descent_types end,
    -- '' = none. null = the caller predates goal names: keep the name while the goal stays,
    -- and a goal it moved is named by the tour, as that caller shows it.
    goal_name             = case when p_goal_name is not null then nullif(btrim(p_goal_name), '')
                                 when coalesce(extensions.st_equals(
                                   goal::extensions.geometry, p_goal::extensions.geography::extensions.geometry
                                 ), false) then goal_name
                                 else nullif(btrim(p_name), '') end
  where id = p_id;

  delete from public.tour_partners where tour_id = p_id;

  if p_partner_ids is not null and array_length(p_partner_ids, 1) > 0 then
    insert into public.tour_partners (tour_id, contact_id)
    select p_id, unnest(p_partner_ids);
  end if;

  perform public.fn_notify_tour_write(p_id, v_old, v_old_partners);

  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_link_request(p_initiator_tour_id uuid, p_target_tour_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_initiator_owner uuid;
  v_request_id uuid;
  v_target public.tours;
begin
  select user_id into v_initiator_owner from public.tours where id = p_initiator_tour_id;
  if v_initiator_owner is null or v_initiator_owner <> auth.uid() then
    raise exception 'tour_link.not_initiator_owner' using errcode = '42501';
  end if;

  -- `is not true`: for a target nobody has the predicate is null, the insert below then failed
  -- on the foreign key, and that error told a missing tour from a stranger's (#100, D16).
  if public.fn_collision_predicate(p_initiator_tour_id, p_target_tour_id) is not true then
    raise exception 'tour_link.predicate_failed' using errcode = 'P0001';
  end if;

  if public.fn_would_merge_groups(p_initiator_tour_id, p_target_tour_id) then
    raise exception 'tour_link.merge_forbidden' using errcode = 'P0001';
  end if;

  insert into public.tour_link_request (initiator_tour_id, target_tour_id)
  values (p_initiator_tour_id, p_target_tour_id)
  returning id into v_request_id;

  select * into v_target from public.tours where id = p_target_tour_id;
  perform public.fn_emit_notification(
    array[v_target.user_id], 'tour_interest', 'link_created', v_target.id, v_target.name,
    jsonb_build_object('request_id', v_request_id, 'initiator_tour_id', p_initiator_tour_id)
  );

  return v_request_id;
end;
$function$;

-- ── D12, continued: the table's refusal answers the functions only ──────────────────────────────
-- A before-insert trigger runs before the row-level rule. A direct insert by a third account got
-- 'blocked' for a pair with a block and the rule's refusal for every other pair: it could tell
-- that two accounts block each other (review round 5). No client writes this table, it has had
-- no insert rule since the baseline: without the right to insert, a direct insert is refused
-- before any trigger runs, with one answer for every pair. The functions (definer) are untouched.
revoke insert on table public.friendships from anon, authenticated;

-- ── D17: the attachment limit answered before the access rule ───────────────────────────────────
-- The same order of events on tour_attachments: the limit trigger told an account that holds a
-- foreign tour's id whether that tour has five attachments ('tour_attachment_limit_exceeded'
-- against the rule's refusal), and locked the foreign tour's row. Now only the tour's owner (and
-- the service role, which has no caller) gets as far as the limit; anybody else falls through to
-- the insert rule, which refuses a full tour as an empty one. Every function that adds an
-- attachment runs for the owner (accept_tour_suggestion and its batch check that first).
create or replace function public.check_tour_attachment_limit()
returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if auth.uid() is not null and not exists (
    select 1 from public.tours t where t.id = new.tour_id and t.user_id = auth.uid()
  ) then
    return new;
  end if;

  -- Lock parent tour row to serialize concurrent inserts
  perform 1 from public.tours where id = new.tour_id for update;

  if (select count(*) from public.tour_attachments where tour_id = new.tour_id) >= 5 then
    raise exception 'tour_attachment_limit_exceeded: a tour may have at most 5 attachments';
  end if;
  return new;
end;
$$;

-- ── D16, continued: every refusal answers a foreign id as an id nobody has ──────────────────────
-- Review round 6 found two more answers that told a stranger something: upsert_tour_suggestions
-- said whether a tour it cannot see is shared with friends or private ('not_friend' against
-- 'tour_not_shared', and 'tour_not_found' for none), and accept_link_request said whether
-- somebody else's link request is pending ('not_target_owner' against 'request_not_pending').
-- The same pattern, looked for in every function a client can call, was in six more: the three
-- that answer one suggestion and the one that accepts a batch, accept_friend_request and
-- list_backfill_pairs_for_friendship. Each now gives one answer for "not yours" and "does not
-- exist". Nothing could be read or written through any of them. The answers of a caller who is
-- allowed (the owner, the author, the recipient, a partner) are unchanged, and no app has ever
-- read the refusals' texts.
--
-- The bodies are the database's own (pg_get_functiondef) with only those lines changed; grants
-- stay as they are (create or replace keeps them).
CREATE OR REPLACE FUNCTION public.accept_link_request(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_req record;
  v_target_owner uuid;
  v_group_id uuid;
  v_added uuid[] := '{}';
begin
  select * into v_req from public.tour_link_request where id = p_request_id and status = 'pending';
  if v_req is null then
    raise exception 'tour_link.request_not_pending' using errcode = 'P0001';
  end if;

  select user_id into v_target_owner from public.tours where id = v_req.target_tour_id;
  -- Somebody else's request answers as one that is not pending (#100, D16).
  if v_target_owner is null or v_target_owner <> auth.uid() then
    raise exception 'tour_link.request_not_pending' using errcode = 'P0001';
  end if;

  if not public.fn_collision_predicate(v_req.initiator_tour_id, v_req.target_tour_id) then
    raise exception 'tour_link.predicate_failed' using errcode = 'P0001';
  end if;

  if public.fn_would_merge_groups(v_req.initiator_tour_id, v_req.target_tour_id) then
    raise exception 'tour_link.merge_forbidden' using errcode = 'P0001';
  end if;

  -- Resolve existing group (at most one side may be grouped — merge case already rejected).
  select group_id into v_group_id
  from public.tour_link_member
  where tour_id in (v_req.initiator_tour_id, v_req.target_tour_id)
  limit 1;

  if v_group_id is null then
    insert into public.tour_link_group default values returning id into v_group_id;
  end if;

  -- Attach both tours; existing member row (the grouped side) is a no-op.
  with ins as (
    insert into public.tour_link_member (group_id, tour_id)
    values (v_group_id, v_req.initiator_tour_id), (v_group_id, v_req.target_tour_id)
    on conflict (tour_id) do nothing
    returning tour_id
  )
  select coalesce(array_agg(tour_id), '{}') into v_added from ins;

  update public.tour_link_request
     set status = 'accepted', resolved_at = now()
   where id = p_request_id;

  perform public.fn_emit_to_group(v_group_id, 'group_joined');

  return jsonb_build_object('group_id', v_group_id, 'added_tour_ids', v_added);
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_assert_can_suggest(p_tour_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_owner uuid;
  v_visibility text;
begin
  select t.user_id, t.visibility into v_owner, v_visibility
  from public.tours t where t.id = p_tour_id;

  if v_owner = auth.uid() then
    raise exception 'tour_suggestion.owner_cannot_suggest' using errcode = 'P0001';
  end if;

  -- One answer for every tour the caller cannot see: none, a private one, a stranger's
  -- (#100, D16).
  if v_owner is null or v_visibility <> 'friends' or not exists (
    select 1 from public.friendships f
    where (f.request_user_id = auth.uid() and f.response_user_id = v_owner)
       or (f.request_user_id = v_owner and f.response_user_id = auth.uid())
  ) then
    raise exception 'tour_suggestion.tour_not_found' using errcode = 'P0001';
  end if;

  if not (auth.uid() = any(public.tour_partner_user_ids(p_tour_id))) then
    raise exception 'tour_suggestion.not_partner' using errcode = '42501';
  end if;

  return v_owner;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_tour_suggestion(p_id uuid, p_storage_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  s public.tour_suggestion;
  v_removed text;
  v_batches uuid[];
  v_resolved uuid[];
begin
  select * into s from public.tour_suggestion where id = p_id;

  -- A suggestion that does not exist answers as somebody else's (#100, D16).
  if s.id is null or s.owner_id <> auth.uid() then
    raise exception 'tour_suggestion.not_owner' using errcode = '42501';
  end if;
  if s.status <> 'pending' then
    raise exception 'tour_suggestion.already_resolved' using errcode = 'P0001';
  end if;
  if not (s.suggester_id = any(public.tour_partner_user_ids(s.tour_id))) then
    raise exception 'tour_suggestion.not_partner' using errcode = '42501';
  end if;

  v_removed := public.fn_apply_tour_suggestion(p_id, p_storage_path);

  update public.tour_suggestion
     set status = 'accepted', resolved_at = now()
   where id = p_id;

  -- D7 — same field, same target, any author.
  with declined as (
    update public.tour_suggestion o
       set status = 'declined', resolved_at = now()
     where o.tour_id = s.tour_id
       and o.field = s.field
       and o.target_id is not distinct from s.target_id
       and o.status = 'pending'
       and o.id <> p_id
    returning o.batch_id
  )
  select coalesce(array_agg(distinct batch_id), '{}'::uuid[]) into v_batches from declined;

  v_resolved := public.fn_resolved_batches(v_batches || s.batch_id);
  perform public.fn_emit_suggestions_resolved(v_resolved);
  perform public.fn_emit_suggestion_tour_update(s.tour_id, array[s.field], array[s.suggester_id]);

  return jsonb_build_object(
    'tour_id', s.tour_id,
    'field', s.field,
    'removed_storage_path', v_removed,
    'resolved_batches', v_resolved
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.decline_tour_suggestion(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.tour_suggestion;
  v_resolved uuid[];
begin
  select * into s from public.tour_suggestion where id = p_id;

  -- A suggestion that does not exist answers as somebody else's (#100, D16).
  if s.id is null or s.owner_id <> auth.uid() then
    raise exception 'tour_suggestion.not_owner' using errcode = '42501';
  end if;
  if s.status <> 'pending' then
    raise exception 'tour_suggestion.already_resolved' using errcode = 'P0001';
  end if;

  update public.tour_suggestion
     set status = 'declined', resolved_at = now()
   where id = p_id;

  v_resolved := public.fn_resolved_batches(array[s.batch_id]);
  perform public.fn_emit_suggestions_resolved(v_resolved);

  return jsonb_build_object('resolved_batches', v_resolved);
end;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_tour_suggestion(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.tour_suggestion;
begin
  select * into s from public.tour_suggestion where id = p_id;

  -- A suggestion that does not exist answers as somebody else's (#100, D16).
  if s.id is null or s.suggester_id <> auth.uid() then
    raise exception 'tour_suggestion.not_author' using errcode = '42501';
  end if;
  if s.status <> 'pending' then
    raise exception 'tour_suggestion.already_resolved' using errcode = 'P0001';
  end if;

  update public.tour_suggestion
     set status = 'withdrawn', resolved_at = now()
   where id = p_id;

  -- Withdraw notifies nobody (D16). The staged object is swept by the author's own store
  -- on next load — only they hold delete rights on their prefix (D9).
  return jsonb_build_object('staged_path', s.value->>'storagePath');
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_tour_suggestion_batch(p_batch_id uuid, p_storage_paths jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  r record;
  v_tour_id uuid;
  v_owner uuid;
  v_author uuid;
  v_removed text;
  v_removed_paths text[] := '{}';
  v_fields text[] := '{}';
  v_batches uuid[] := '{}';
  v_resolved uuid[];
begin
  select distinct tour_id, owner_id, suggester_id into v_tour_id, v_owner, v_author
  from public.tour_suggestion where batch_id = p_batch_id and status = 'pending';

  -- Somebody else's batch answers as one that has nothing pending (#100, D16).
  if v_tour_id is null or v_owner <> auth.uid() then
    raise exception 'tour_suggestion.already_resolved' using errcode = 'P0001';
  end if;

  for r in
    select id, field, target_id, batch_id, tour_id
    from public.tour_suggestion
    where batch_id = p_batch_id and status = 'pending'
    order by case field
      when 'attachment_remove' then 0
      when 'attachment_add' then 2
      else 1
    end, created_at
  loop
    v_removed := public.fn_apply_tour_suggestion(r.id, p_storage_paths->>(r.id::text));
    if v_removed is not null then
      v_removed_paths := v_removed_paths || v_removed;
    end if;
    v_fields := v_fields || r.field;

    update public.tour_suggestion set status = 'accepted', resolved_at = now() where id = r.id;

    with declined as (
      update public.tour_suggestion o
         set status = 'declined', resolved_at = now()
       where o.tour_id = r.tour_id
         and o.field = r.field
         and o.target_id is not distinct from r.target_id
         and o.status = 'pending'
         and o.id <> r.id
      returning o.batch_id
    )
    select v_batches || coalesce(array_agg(distinct batch_id), '{}'::uuid[]) into v_batches
    from declined;
  end loop;

  v_resolved := public.fn_resolved_batches(v_batches || p_batch_id);
  perform public.fn_emit_suggestions_resolved(v_resolved);
  perform public.fn_emit_suggestion_tour_update(v_tour_id, v_fields, array[v_author]);

  return jsonb_build_object(
    'tour_id', v_tour_id,
    'fields', to_jsonb(v_fields),
    'removed_storage_paths', to_jsonb(v_removed_paths),
    'resolved_batches', v_resolved
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_friend_request(p_request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_id uuid := auth.uid();
  v_from uuid;
  v_to uuid;
  v_status text;
  v_pairs int;
begin
  select from_user_id, to_user_id, status
  into v_from, v_to, v_status
  from public.friend_requests
  where id = p_request_id;

  -- A request addressed to somebody else answers as one that does not exist (#100, D16).
  if not found or v_caller_id is distinct from v_to then
    raise exception 'Friend request not found';
  end if;

  if v_status = 'accepted' then
    return; -- idempotent
  end if;

  if v_status <> 'pending' then
    raise exception 'Friend request is not pending';
  end if;

  update public.friend_requests
  set status = 'accepted', responded_at = now()
  where id = p_request_id;

  insert into public.friendships (request_user_id, response_user_id, request_id)
  values (v_from, v_to, p_request_id)
  on conflict (least(request_user_id, response_user_id), greatest(request_user_id, response_user_id))
  do nothing;

  -- Terminate any opposite-direction pending row for the same pair.
  update public.friend_requests
  set status = 'cancelled', responded_at = now()
  where from_user_id = v_to and to_user_id = v_from and status = 'pending';

  begin
    select count(*) into v_pairs from public.fn_scan_backfill_collisions(v_from, v_to);
    if v_pairs > 0 then
      perform public.fn_emit_notification(
        array[v_from], 'tour_interest', 'backfill',
        p_ref := jsonb_build_object('friendship_id', p_request_id, 'count', v_pairs)
      );
      perform public.fn_emit_notification(
        array[v_to], 'tour_interest', 'backfill',
        p_ref := jsonb_build_object('friendship_id', p_request_id, 'count', v_pairs),
        p_actor := v_from
      );
    end if;
  exception when others then
    raise warning 'backfill digest failed for %: %', p_request_id, sqlerrm;
  end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_backfill_pairs_for_friendship(p_friendship_id uuid)
 RETURNS TABLE(your_tour_id uuid, your_tour_name text, friend_tour_id uuid, friend_tour_name text, friend_user_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_user_a uuid;
  v_user_b uuid;
  v_me uuid := auth.uid();
  v_other uuid;
begin
  select fs.request_user_id, fs.response_user_id
    into v_user_a, v_user_b
  from public.friendships fs
  where fs.request_id = p_friendship_id
  limit 1;

  -- Somebody else's friendship answers as one that does not exist: nothing (#100, D16).
  if v_user_a is null or (v_me <> v_user_a and v_me <> v_user_b) then
    return;
  end if;

  v_other := case when v_me = v_user_a then v_user_b else v_user_a end;

  return query
    select
      my.id, my.name, fr.id, fr.name, fr.user_id
    from public.tours my
    join public.tours fr on fr.user_id = v_other
    where my.user_id = v_me
      and my.tour_types && fr.tour_types
      and my.visibility = 'friends' and fr.visibility = 'friends'
      and extensions.st_dwithin(my.goal, fr.goal, 200)
      and not exists (
        select 1
        from public.tour_link_member ma
        join public.tour_link_member mb on mb.group_id = ma.group_id
        where ma.tour_id = my.id and mb.tour_id = fr.id
      )
      and not exists (
        select 1 from public.tour_link_request r
        where r.status = 'pending'
          and ((r.initiator_tour_id = my.id and r.target_tour_id = fr.id)
            or (r.initiator_tour_id = fr.id and r.target_tour_id = my.id))
      );
end;
$function$;

-- ---------------------------------------------------------------------------------------------
-- D18: a deleted account's token no longer reads the kept terms record
-- ---------------------------------------------------------------------------------------------
-- The record of who accepted the terms stays for 10 years after the account is deleted (its email
-- address, the version, the time). The account's last access token runs up to an hour longer, and
-- it still read that row. `retain_until` is set the moment the account is deleted
-- (fn_terms_acceptances_retain) and never for a live account, so a live account reads as before.
alter policy terms_acceptances_select_own on public.terms_acceptances
  using (user_id = (select auth.uid()) and retain_until is null);

-- terms_gate() runs as the caller and follows the policy. terms_status() (apps up to 1.7.0) reads
-- as its owner, so it gets the same condition; nothing else about it changes.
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
           where a.user_id = auth.uid()
             and a.retain_until is null)
   where auth.uid() is not null;
$$;
