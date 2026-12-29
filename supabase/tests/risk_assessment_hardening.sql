-- Regression checks for 20261223080000_risk_assessment_hardening.sql,
-- 20261227090000_lookup_budget_and_request_limit.sql and 20261228090000_backup_log.sql (#100,
-- docs/security.md D1 to D5, D7 to D19 and O2; D6 is in abuse_report_alert.sql): each assertion is a hole that was open before, or what must
-- keep working for the apps. Impersonation as in the other suites (authenticated role +
-- request.jwt.claims sub).
--
-- pgTAP. Its own accounts, made here and rolled back, so it needs no particular seed:
--   supabase db reset && supabase test db

\set ON_ERROR_STOP on

\set attacker 'aaaaaaaa-0000-4000-8000-00000000000a'
\set victim 'aaaaaaaa-0000-4000-8000-00000000000b'
\set asker 'aaaaaaaa-0000-4000-8000-00000000000c'
\set other 'aaaaaaaa-0000-4000-8000-00000000000d'

begin;
create extension if not exists pgtap with schema extensions;
select plan(111);

-- Four accounts with a confirmed number. Nobody is connected to anybody yet.
create function pg_temp.add_user(p_id uuid, p_first text, p_phone text) returns void language sql as $$
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    phone, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    p_first || '@risk.test', '', now(), p_phone, now(), '{"provider":"email","providers":["email"]}',
    '{}', now(), now(), '', '', '', '');
  insert into public.user_profile (id, first_name, last_name) values (p_id, p_first, 'Risk')
  on conflict (id) do update set first_name = excluded.first_name, last_name = excluded.last_name;
$$;
select pg_temp.add_user(:'attacker', 'attacker', '41799990001');
select pg_temp.add_user(:'victim', 'victim', '41799990002');
select pg_temp.add_user(:'asker', 'asker', '41799990003');
select pg_temp.add_user(:'other', 'other', '41799990004');

create function pg_temp.act_as(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- `other` keeps a contact with a number: its method is what the attacker tries to rewrite (D4)
-- and its contact is what the attacker tries to take as a tour partner (D5).
select pg_temp.act_as(:'other');
set local role authenticated;
select public.create_contact_full(
  'bbbbbbbb-0000-4000-8000-000000000001', 'Their', 'Contact', null,
  '[{"id":"bbbbbbbb-0000-4000-8000-0000000000aa","method_type":"phone","value":"+41799990077","label":"mobile","is_primary":true}]');
reset role;
-- `asker` asks the attacker: the one way a stranger's name and number become the attacker's to see.
select pg_temp.act_as(:'asker');
set local role authenticated;
select public.send_friend_request(:'attacker'::uuid);
reset role;

-- ── D3: the lookups stop at the budget ──────────────────────────────────────────────────────────
select pg_temp.act_as(:'attacker');
set local role authenticated;
select is(public.find_user_by_phone('+41799990002'), :'victim'::uuid, 'D3a a single lookup still finds the account');
select throws_ok($$select public.fn_phone_lookup_allowance(1)$$, '42501', null, 'D3b the budget helper is not callable');
select throws_ok($$select * from public.phone_lookup_usage$$, '42501', null, 'D3c the budget table is not readable');
-- 1001 numbers, the registered one last: only the first 1000 are looked up.
select is(
  (select count(*)::int from public.find_users_by_phones(
     (select array_agg('+4170' || lpad(g::text, 7, '0')) from generate_series(1, 1000) g) || '+41799990002'::text)),
  0, 'D3d a call looks up 1000 numbers at most');
reset role;
select is(
  (select lookups from public.phone_lookup_usage where user_id = :'attacker'), 1001,
  'D3e every looked-up number is booked, and no more than the 1000 of that call');
-- The day's budget is 5000: the 5000th lookup is answered, the next is not.
update public.phone_lookup_usage set lookups = 4999 where user_id = :'attacker';
set local role authenticated;
select is(public.find_user_by_phone('+41799990002'), :'victim'::uuid, 'D3f the last lookup of the daily budget is answered');
select is(public.find_user_by_phone('+41799990002'), null, 'D3f2 over the daily budget a lookup finds nobody');
select is(
  (select count(*)::int from public.find_users_by_phones(array['+41799990002'])), 0,
  'D3g … and neither does a list');
select is(public.is_phone_registered('+41799990002'), false, 'D3h … nor the "is it taken" check');
reset role;
-- A new day starts a new budget.
update public.phone_lookup_usage set day = current_date - 1 where user_id = :'attacker';
set local role authenticated;
select is(public.find_user_by_phone('+41799990002'), :'victim'::uuid, 'D3i the budget is per day');
-- Across a block nobody is found, as in the list lookup: `other` blocks the attacker.
reset role;
select pg_temp.act_as(:'other');
set local role authenticated;
select public.block_user(:'attacker'::uuid);
reset role;
select pg_temp.act_as(:'attacker');
set local role authenticated;
select is(public.find_user_by_phone('+41799990004'), null, 'D3j whoever blocked the caller is not found');

-- ── D2: a request the attacker sent reveals no number ───────────────────────────────────────────
select public.send_friend_request(:'victim'::uuid);
select is(
  (select count(*)::int from public.find_phones_by_user_ids(array[:'victim'::uuid])), 0,
  'D2a asking somebody does not give their number');
select is(
  (select phone from public.find_phones_by_user_ids(array[:'asker'::uuid])), '+41799990003',
  'D2b whoever asked the caller shows their number, as before');
-- The caller's own contact holds the number: nothing new is told, and the request can be labelled.
select public.create_contact_full(
  'cccccccc-0000-4000-8000-000000000001', 'My', 'Contact', null,
  '[{"id":"cccccccc-0000-4000-8000-0000000000aa","method_type":"phone","value":"+41799990002","label":"mobile","is_primary":true}]');
select is(
  (select phone from public.find_phones_by_user_ids(array[:'victim'::uuid])), '+41799990002',
  'D2c a number the caller already holds is returned for their own request');
select public.update_contact_full('cccccccc-0000-4000-8000-000000000001', 'My', 'Contact', null, '[]');

-- ── D1: blocking somebody does not name them ────────────────────────────────────────────────────
select public.block_user(:'victim'::uuid);
select public.block_user(:'asker'::uuid);
select results_eq(
  $$select phone, first_name, last_name from public.list_blocked_users() where user_id = 'aaaaaaaa-0000-4000-8000-00000000000b'$$,
  $$values (null::text, null::text, null::text)$$,
  'D1a a blocked stranger has neither name nor number');
select results_eq(
  $$select phone, first_name, last_name from public.list_blocked_users() where user_id = 'aaaaaaaa-0000-4000-8000-00000000000c'$$,
  $$values ('+41799990003'::text, 'asker'::text, 'Risk'::text)$$,
  'D1b somebody who asked the caller keeps name and number');
select public.create_contact_full(
  'cccccccc-0000-4000-8000-000000000002', 'My', 'Blocked', null,
  '[{"id":"cccccccc-0000-4000-8000-0000000000bb","method_type":"phone","value":"+41799990002","label":"mobile","is_primary":true}]');
select results_eq(
  $$select phone, first_name, last_name from public.list_blocked_users() where user_id = 'aaaaaaaa-0000-4000-8000-00000000000b'$$,
  $$values ('+41799990002'::text, null::text, null::text)$$,
  'D1c a number in the caller''s contacts is returned, the account''s name still is not');

-- ── D4: a foreign contact method cannot be rewritten by its id ──────────────────────────────────
select lives_ok(
  $$select public.create_contact_full(
      'cccccccc-0000-4000-8000-000000000003', 'Evil', 'Create', null,
      '[{"id":"bbbbbbbb-0000-4000-8000-0000000000aa","method_type":"phone","value":"+41799990001","label":"taken","is_primary":true}]')$$,
  'D4a create with a foreign method id does not fail the caller''s own contact');
select lives_ok(
  $$select public.update_contact_full(
      'cccccccc-0000-4000-8000-000000000002', 'My', 'Blocked', null,
      '[{"id":"cccccccc-0000-4000-8000-0000000000bb","method_type":"phone","value":"+41799990002","label":"renamed","is_primary":true},
        {"id":"bbbbbbbb-0000-4000-8000-0000000000aa","method_type":"phone","value":"+41799990001","label":"taken","is_primary":false}]')$$,
  'D4b update with a foreign method id among its own');
reset role;
select results_eq(
  $$select contact_id, value, label from public.contact_methods where id = 'bbbbbbbb-0000-4000-8000-0000000000aa'$$,
  $$values ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, '+41799990077'::text, 'mobile'::text)$$,
  'D4c the foreign method is unchanged');
select is(
  (select label from public.contact_methods where id = 'cccccccc-0000-4000-8000-0000000000bb'), 'renamed',
  'D4d the caller''s own method still updates by id');

-- ── D5: a foreign contact cannot become a tour partner ──────────────────────────────────────────
set local role authenticated;
select throws_ok(
  $$select public.create_tour_full('dddddddd-0000-4000-8000-000000000001', p_name := 'theirs', p_goal := 'POINT(7.9 46.5)',
      p_partner_ids := array['bbbbbbbb-0000-4000-8000-000000000001']::uuid[], p_tour_type := 'hiking')$$,
  '23503', null, 'D5a a tour cannot be created with somebody else''s contact as partner');
select lives_ok(
  $$select public.create_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
      p_partner_ids := array['cccccccc-0000-4000-8000-000000000002']::uuid[], p_tour_type := 'hiking')$$,
  'D5b the caller''s own contact still becomes a partner');
select throws_ok(
  $$select public.update_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
      p_partner_ids := array['bbbbbbbb-0000-4000-8000-000000000001']::uuid[], p_tour_type := 'hiking')$$,
  '23503', null, 'D5c … nor added by an update');
reset role;

-- ── D7: a blocked account cannot ask its blocker ────────────────────────────────────────────────
-- `other` blocked the attacker above (D3j). Two more accounts: one will decline, one will accept.
select pg_temp.add_user('aaaaaaaa-0000-4000-8000-00000000000e', 'quiet', '41799990005');
select pg_temp.add_user('aaaaaaaa-0000-4000-8000-00000000000f', 'keen', '41799990006');
select pg_temp.add_user('aaaaaaaa-0000-4000-8000-000000000010', 'nophone', '41799990007');
update auth.users set phone_confirmed_at = null where id = 'aaaaaaaa-0000-4000-8000-000000000010';

select pg_temp.act_as(:'attacker');
set local role authenticated;
select throws_ok(
  $$select public.send_friend_request('aaaaaaaa-0000-4000-8000-00000000000d')$$,
  'P0001', 'blocked_by_target', 'D7a a blocked account cannot send its blocker a request');
select throws_ok(
  $$insert into public.friend_requests (from_user_id, to_user_id)
    values ('aaaaaaaa-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000d')$$,
  '42501', null, 'D7b … nor write the request around the function');
select throws_ok(
  $$select public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000010')$$,
  '42501', null, 'D7c an account without a verified number still cannot be asked');
select is(
  (select status from public.send_friend_request('aaaaaaaa-0000-4000-8000-00000000000e')), 'pending',
  'D7d a request to somebody who did not block the caller still goes out');
select public.send_friend_request('aaaaaaaa-0000-4000-8000-00000000000f');
reset role;
select is(
  (select count(*)::int from public.friend_requests
    where from_user_id = :'attacker' and to_user_id = :'other'), 0,
  'D7e the blocker has no request from the blocked account');
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000010');
set local role authenticated;
select throws_ok(
  $$select public.send_friend_request('aaaaaaaa-0000-4000-8000-00000000000e')$$,
  '42501', null, 'D7f a caller without a verified number still cannot ask');
reset role;

-- ── D8: declining does not name the account that declined ───────────────────────────────────────
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000e');
set local role authenticated;
update public.friend_requests set status = 'denied', responded_at = now()
 where from_user_id = :'attacker' and to_user_id = 'aaaaaaaa-0000-4000-8000-00000000000e';
reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000f');
set local role authenticated;
select public.accept_friend_request(
  (select id from public.friend_requests
    where from_user_id = :'attacker' and to_user_id = 'aaaaaaaa-0000-4000-8000-00000000000f'));
reset role;
select results_eq(
  $$select actor_name from public.notifications
     where recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000a' and action = 'responded'
       and actor_id = 'aaaaaaaa-0000-4000-8000-00000000000e'$$,
  $$values (null::text)$$,
  'D8a the sender hears of a decline without the name of who declined');
select results_eq(
  $$select actor_name from public.notifications
     where recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000a' and action = 'responded'
       and actor_id = 'aaaaaaaa-0000-4000-8000-00000000000f'$$,
  $$values ('keen Risk'::text)$$,
  'D8b an accepted request still names the new friend');

-- ── D9: is_phone_verified answers about the caller only ─────────────────────────────────────────
select pg_temp.act_as(:'attacker');
set local role authenticated;
select is(public.is_phone_verified(:'victim'::uuid), false, 'D9a no answer about another account');
select is(public.is_phone_verified(:'attacker'::uuid), true, 'D9b the caller''s own state is still answered');

-- ── D10: a tour takes only the seasons the apps know ────────────────────────────────────────────
select throws_ok(
  $$select public.update_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
      p_partner_ids := array['cccccccc-0000-4000-8000-000000000002']::uuid[], p_tour_type := 'hiking',
      p_seasons := array['winter', 'monsoon'])$$,
  '23514', null, 'D10a an unknown season is refused');
select lives_ok(
  $$select public.update_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
      p_partner_ids := array['cccccccc-0000-4000-8000-000000000002']::uuid[], p_tour_type := 'hiking',
      p_seasons := array['winter', 'spring'])$$,
  'D10b the four seasons are still saved');
reset role;

-- ── D11: only a partner reads a friend's tour row ───────────────────────────────────────────────
-- The attacker's account owns the tour here. `keen` became its friend in D8 and is no partner.
select pg_temp.act_as(:'attacker');
set local role authenticated;
select public.update_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
  p_partner_ids := array['cccccccc-0000-4000-8000-000000000002']::uuid[], p_tour_type := 'hiking',
  p_visibility := 'friends', p_planned_date := '2027-02-01', p_start_time := '06:30',
  p_gpx_filepath := 'aaaaaaaa-0000-4000-8000-00000000000a/track.gpx');
reset role;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000f');
set local role authenticated;
select is((select count(*)::int from public.tours where id = 'dddddddd-0000-4000-8000-000000000002'), 0,
  'D11a a friend who is no partner reads no row of the tour');
select is((select count(*)::int from public.tours_view where id = 'dddddddd-0000-4000-8000-000000000002'), 0,
  'D11b … nor through the owner''s view');
select results_eq(
  $$select name, planned_date, start_time, gpx_filepath, is_partner
      from public.friend_tours_view where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  $$values ('mine'::text, null::date, null::text, null::text, false)$$,
  'D11c the friends'' view still lists the tour, without date, time and track');
reset role;

select pg_temp.act_as(:'victim');
set local role authenticated;
select is((select count(*)::int from public.fn_friend_tours() where id = 'dddddddd-0000-4000-8000-000000000002'), 0,
  'D11d somebody who is no friend gets nothing from the view''s source');
reset role;

-- The owner makes `keen` a partner: a contact with keen's number, linked to the tour.
select pg_temp.act_as(:'attacker');
set local role authenticated;
select public.create_contact_full(
  'cccccccc-0000-4000-8000-000000000003', 'Keen', 'Partner', null,
  '[{"id":"cccccccc-0000-4000-8000-0000000000b3","method_type":"phone","value":"+41799990006","label":"mobile","is_primary":true}]');
select public.update_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
  p_partner_ids := array['cccccccc-0000-4000-8000-000000000003']::uuid[], p_tour_type := 'hiking',
  p_visibility := 'friends', p_planned_date := '2027-02-01', p_start_time := '06:30',
  p_gpx_filepath := 'aaaaaaaa-0000-4000-8000-00000000000a/track.gpx');
reset role;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000f');
set local role authenticated;
select results_eq(
  $$select planned_date, start_time, gpx_filepath, is_partner
      from public.friend_tours_view where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  $$values ('2027-02-01'::date, '06:30'::text, 'aaaaaaaa-0000-4000-8000-00000000000a/track.gpx'::text, true)$$,
  'D11e a partner still gets date, time and track');
select is((select count(*)::int from public.tours where id = 'dddddddd-0000-4000-8000-000000000002'), 1,
  'D11f … and reads the row that the attachment and storage policies look up');
reset role;

set local role anon;
select throws_ok($$select * from public.fn_friend_tours()$$, '42501', null,
  'D11g signed out, the view''s source is not callable');
reset role;

-- ── D13: a suggestion is read while the two may still exchange them ─────────────────────────────
-- `keen` is the attacker's friend and a partner of its tour: it suggests another name.
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000f');
set local role authenticated;
select public.upsert_tour_suggestions('dddddddd-0000-4000-8000-000000000002',
  'eeeeeeee-0000-4000-8000-000000000001', '[{"field":"name","value":"theirs"}]');
select results_eq(
  $$select base_value #>> '{}' from public.tour_suggestion_view
     where tour_id = 'dddddddd-0000-4000-8000-000000000002'$$,
  $$values ('mine'::text)$$,
  'D13a friend and partner: the suggester reads its suggestion');
reset role;
select pg_temp.act_as(:'attacker');
set local role authenticated;
select is((select count(*)::int from public.tour_suggestion
            where tour_id = 'dddddddd-0000-4000-8000-000000000002'), 1,
  'D13b … and so does the tour''s owner');
-- The owner takes `keen` off the tour: still friends, no longer a partner.
select public.update_tour_full('dddddddd-0000-4000-8000-000000000002', p_name := 'mine', p_goal := 'POINT(7.9 46.5)',
  p_partner_ids := array['cccccccc-0000-4000-8000-000000000002']::uuid[], p_tour_type := 'hiking',
  p_visibility := 'friends', p_planned_date := '2027-02-01', p_start_time := '06:30',
  p_gpx_filepath := 'aaaaaaaa-0000-4000-8000-00000000000a/track.gpx');
select is((select count(*)::int from public.tour_suggestion
            where tour_id = 'dddddddd-0000-4000-8000-000000000002'), 1,
  'D13c the owner keeps reading a friend''s suggestion about its own tour');
reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000f');
set local role authenticated;
select is((select count(*)::int from public.tour_suggestion
            where tour_id = 'dddddddd-0000-4000-8000-000000000002'), 0,
  'D13d off the tour, the suggester no longer reads what the tour said');
select is((select count(*)::int from public.tour_suggestion_view
            where tour_id = 'dddddddd-0000-4000-8000-000000000002'), 0,
  'D13e … nor through the view');
reset role;

-- ── D14: when a friendship ends, each inbox loses what the other put there ──────────────────────
select cmp_ok(
  (select count(*)::int from public.notifications
    where (recipient_id = :'attacker' and actor_id = 'aaaaaaaa-0000-4000-8000-00000000000f')
       or (recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000f' and actor_id = :'attacker')), '>=', 2,
  'D14a while friends, the inboxes hold entries from each other');
select pg_temp.act_as(:'attacker');
set local role authenticated;
select public.remove_friendship('aaaaaaaa-0000-4000-8000-00000000000f');
reset role;
select is(
  (select count(*)::int from public.notifications
    where (recipient_id = :'attacker' and actor_id = 'aaaaaaaa-0000-4000-8000-00000000000f')
       or (recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000f' and actor_id = :'attacker')), 0,
  'D14b after the removal neither inbox holds an entry from the other');
select is(
  (select count(*)::int from public.notifications
    where recipient_id = :'attacker' and actor_id = 'aaaaaaaa-0000-4000-8000-00000000000e'), 1,
  'D14c an entry from somebody else stays');

-- A delete reaches the apps' filtered Realtime subscription only with the full old row.
select is(
  (select relreplident::text from pg_class where oid = 'public.notifications'::regclass),
  'f',
  'D14d a deleted entry is reported to an open app (replica identity full)');

-- D13, after the friendship: neither side reads the suggestion any more.
select pg_temp.act_as(:'attacker');
set local role authenticated;
select is((select count(*)::int from public.tour_suggestion
            where tour_id = 'dddddddd-0000-4000-8000-000000000002'), 0,
  'D13f after the friendship ended the owner no longer reads the former friend''s text');
reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-00000000000f');
set local role authenticated;
select is((select count(*)::int from public.tour_suggestion_view), 0,
  'D13g … and the former friend reads nothing of the tour');
reset role;

-- ── D12: no request and no friendship across a block ────────────────────────────────────────────
-- The attacker blocked the victim (D1), then asks it: accepted, the two would be friends across
-- the block.
select pg_temp.act_as(:'attacker');
set local role authenticated;
select throws_ok(
  $$select public.send_friend_request('aaaaaaaa-0000-4000-8000-00000000000b')$$,
  'P0001', 'blocked_target', 'D12a a blocker cannot ask the account it blocks');
reset role;
select is(
  (select count(*)::int from public.friend_requests
    where from_user_id = :'attacker' and to_user_id = :'victim' and status = 'pending'), 0,
  'D12b … and no request is left for the blocked account to accept');
select throws_ok(
  $$insert into public.friendships (request_user_id, response_user_id)
    values ('aaaaaaaa-0000-4000-8000-00000000000b', 'aaaaaaaa-0000-4000-8000-00000000000a')$$,
  'P0001', 'blocked', 'D12c whatever writes it, a friendship across a block is refused');
-- A third account writes the pair's friendship itself: one answer with a block (attacker and
-- victim) and without one (victim and other), given before the table's block check runs.
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$insert into public.friendships (request_user_id, response_user_id)
    values ('aaaaaaaa-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000b')$$,
  '42501', 'permission denied for table friendships',
  'D12d a third account is not told that two others block each other');
select throws_ok(
  $$insert into public.friendships (request_user_id, response_user_id)
    values ('aaaaaaaa-0000-4000-8000-00000000000b', 'aaaaaaaa-0000-4000-8000-00000000000d')$$,
  '42501', 'permission denied for table friendships',
  'D12e … a pair without a block gets the same answer');
reset role;

-- ── D15: a withdrawn request leaves the recipient's inbox ───────────────────────────────────────
-- The asker asks the quiet account twice: one request it withdraws, one the quiet account declines.
insert into public.friend_requests (id, from_user_id, to_user_id, status) values
  ('eeeeeeee-0000-4000-8000-000000000001', :'asker', 'aaaaaaaa-0000-4000-8000-00000000000e', 'pending');
select is(
  (select count(*)::int from public.notifications
    where recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000e' and type = 'friend_requests'
      and ref ->> 'request_id' = 'eeeeeeee-0000-4000-8000-000000000001'), 1,
  'D15a a request puts an entry into the recipient''s inbox');
select pg_temp.act_as(:'asker');
set local role authenticated;
update public.friend_requests set status = 'cancelled'
  where id = 'eeeeeeee-0000-4000-8000-000000000001';
reset role;
select is(
  (select count(*)::int from public.notifications
    where recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000e'
      and ref ->> 'request_id' = 'eeeeeeee-0000-4000-8000-000000000001'), 0,
  'D15b withdrawn by its sender, the entry with the sender''s name is gone');
insert into public.friend_requests (id, from_user_id, to_user_id, status) values
  ('eeeeeeee-0000-4000-8000-000000000002', :'asker', 'aaaaaaaa-0000-4000-8000-00000000000e', 'pending');
update public.friend_requests set status = 'denied'
  where id = 'eeeeeeee-0000-4000-8000-000000000002';
select is(
  (select count(*)::int from public.notifications
    where recipient_id = 'aaaaaaaa-0000-4000-8000-00000000000e' and action = 'received'
      and ref ->> 'request_id' = 'eeeeeeee-0000-4000-8000-000000000002'), 1,
  'D15c a request the recipient declined keeps its entry');

-- ── D16: a foreign id is answered like an id nobody has ─────────────────────────────────────────
select pg_temp.act_as(:'other');
set local role authenticated;
select public.create_tour_full('dddddddd-0000-4000-8000-0000000000d6', p_name := 'theirs',
  p_goal := 'POINT(7.9 46.5)', p_tour_type := 'hiking');
select public.create_contact_full('cccccccc-0000-4000-8000-0000000000d6', 'Their', 'Contact', null, '[]');
reset role;
select pg_temp.act_as(:'asker');
set local role authenticated;
select public.create_tour_full('dddddddd-0000-4000-8000-0000000000d7', p_name := 'mine',
  p_goal := 'POINT(7.9 46.5)', p_tour_type := 'hiking');
select is(
  public.update_tour_full('dddddddd-0000-4000-8000-0000000000d6', p_name := 'taken',
    p_goal := 'POINT(7.9 46.5)', p_tour_type := 'hiking'), false,
  'D16a update_tour_full answers somebody else''s tour as a tour nobody has: false, no error');
select is(
  public.update_contact_full('cccccccc-0000-4000-8000-0000000000d6', 'Taken', 'Contact', null, '[]'), false,
  'D16b update_contact_full answers somebody else''s contact the same way');
select throws_ok(
  $$select public.create_link_request('dddddddd-0000-4000-8000-0000000000d7', 'dddddddd-0000-4000-8000-0000000000d6')$$,
  'P0001', 'tour_link.predicate_failed', 'D16c a stranger''s tour cannot be asked for a link');
select throws_ok(
  $$select public.create_link_request('dddddddd-0000-4000-8000-0000000000d7', 'dddddddd-0000-4000-8000-0000000000ff')$$,
  'P0001', 'tour_link.predicate_failed', 'D16d … and a tour nobody has gets the same answer');
reset role;
select is((select name from public.tours where id = 'dddddddd-0000-4000-8000-0000000000d6'), 'theirs',
  'D16e the foreign tour is unchanged');
select is((select first_name from public.contacts where id = 'cccccccc-0000-4000-8000-0000000000d6'), 'Their',
  'D16f the foreign contact is unchanged');

-- D16, continued (review round 6): the refusals that still told a stranger something. `ann` and
-- `ben` have a request, tours, a link request and a suggestion between them; `asker` is a stranger
-- to both and holds every id.
select pg_temp.add_user('aaaaaaaa-0000-4000-8000-000000000011', 'ann', '41799990011');
select pg_temp.add_user('aaaaaaaa-0000-4000-8000-000000000012', 'ben', '41799990012');
insert into public.friend_requests (id, from_user_id, to_user_id, status) values
  ('eeeeeeee-0000-4000-8000-000000000016', 'aaaaaaaa-0000-4000-8000-000000000011',
   'aaaaaaaa-0000-4000-8000-000000000012', 'pending');
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$select public.accept_friend_request('eeeeeeee-0000-4000-8000-000000000016')$$,
  'P0001', 'Friend request not found', 'D16g a request to somebody else is answered as none');
select throws_ok(
  $$select public.accept_friend_request('eeeeeeee-0000-4000-8000-0000000000ff')$$,
  'P0001', 'Friend request not found', 'D16h … as is an id nobody has');
reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000012');
set local role authenticated;
select lives_ok(
  $$select public.accept_friend_request('eeeeeeee-0000-4000-8000-000000000016')$$,
  'D16i the recipient still accepts');
reset role;
select pg_temp.act_as(:'asker');
set local role authenticated;
select is(
  (select count(*)::int
     from public.list_backfill_pairs_for_friendship('eeeeeeee-0000-4000-8000-000000000016')),
  0, 'D16j somebody else''s friendship lists nothing, without an error');
reset role;

-- ann's tour is private, then shared with friends: a stranger gets one answer either way.
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000011');
set local role authenticated;
select public.create_tour_full('dddddddd-0000-4000-8000-0000000000a1', p_name := 'anns',
  p_goal := 'POINT(7.9 46.5)', p_tour_type := 'hiking', p_visibility := 'private');
reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000012');
set local role authenticated;
select public.create_tour_full('dddddddd-0000-4000-8000-0000000000b1', p_name := 'bens',
  p_goal := 'POINT(7.9 46.5)', p_tour_type := 'hiking');
reset role;
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$select public.upsert_tour_suggestions('dddddddd-0000-4000-8000-0000000000a1', gen_random_uuid(), '[]')$$,
  'P0001', 'tour_suggestion.tour_not_found', 'D16k a stranger''s private tour takes no suggestion');
reset role;
update public.tours set visibility = 'friends' where id = 'dddddddd-0000-4000-8000-0000000000a1';
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$select public.upsert_tour_suggestions('dddddddd-0000-4000-8000-0000000000a1', gen_random_uuid(), '[]')$$,
  'P0001', 'tour_suggestion.tour_not_found', 'D16l … with the same answer once it is shared with friends');
select throws_ok(
  $$select public.upsert_tour_suggestions('dddddddd-0000-4000-8000-0000000000ff', gen_random_uuid(), '[]')$$,
  'P0001', 'tour_suggestion.tour_not_found', 'D16m … and for a tour nobody has');
reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000012');
set local role authenticated;
select throws_ok(
  $$select public.upsert_tour_suggestions('dddddddd-0000-4000-8000-0000000000a1', gen_random_uuid(), '[]')$$,
  '42501', 'tour_suggestion.not_partner', 'D16n a friend who is no partner is still told so');
reset role;

-- ben asks to link his tour with ann's; the stranger tries to accept it.
insert into public.tour_link_request (id, initiator_tour_id, target_tour_id, status) values
  ('ffffffff-0000-4000-8000-000000000016', 'dddddddd-0000-4000-8000-0000000000b1',
   'dddddddd-0000-4000-8000-0000000000a1', 'pending');
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$select public.accept_link_request('ffffffff-0000-4000-8000-000000000016')$$,
  'P0001', 'tour_link.request_not_pending', 'D16o somebody else''s link request is answered as none pending');
select throws_ok(
  $$select public.accept_link_request('ffffffff-0000-4000-8000-0000000000ff')$$,
  'P0001', 'tour_link.request_not_pending', 'D16p … as is an id nobody has');
reset role;
select is((select status from public.tour_link_request where id = 'ffffffff-0000-4000-8000-000000000016'),
  'pending', 'D16q the request is still pending');

-- ben suggests a name for ann's tour; the stranger tries every answer to it.
insert into public.tour_suggestion (id, tour_id, owner_id, suggester_id, batch_id, field, value) values
  ('99999999-0000-4000-8000-000000000016', 'dddddddd-0000-4000-8000-0000000000a1',
   'aaaaaaaa-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000012',
   'bbbbbbbb-0000-4000-8000-000000000016', 'name', '"theirs"');
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$select public.accept_tour_suggestion('99999999-0000-4000-8000-000000000016')$$,
  '42501', 'tour_suggestion.not_owner', 'D16r somebody else''s suggestion cannot be accepted');
select throws_ok(
  $$select public.accept_tour_suggestion('99999999-0000-4000-8000-0000000000ff')$$,
  '42501', 'tour_suggestion.not_owner', 'D16s … and an id nobody has gets the same answer');
select throws_ok(
  $$select public.decline_tour_suggestion('99999999-0000-4000-8000-000000000016')$$,
  '42501', 'tour_suggestion.not_owner', 'D16t nor declined');
select throws_ok(
  $$select public.decline_tour_suggestion('99999999-0000-4000-8000-0000000000ff')$$,
  '42501', 'tour_suggestion.not_owner', 'D16u … with the same answer for an id nobody has');
select throws_ok(
  $$select public.withdraw_tour_suggestion('99999999-0000-4000-8000-000000000016')$$,
  '42501', 'tour_suggestion.not_author', 'D16v nor withdrawn');
select throws_ok(
  $$select public.withdraw_tour_suggestion('99999999-0000-4000-8000-0000000000ff')$$,
  '42501', 'tour_suggestion.not_author', 'D16w … with the same answer for an id nobody has');
select throws_ok(
  $$select public.accept_tour_suggestion_batch('bbbbbbbb-0000-4000-8000-000000000016', '{}')$$,
  'P0001', 'tour_suggestion.already_resolved', 'D16x somebody else''s batch is answered as one with nothing pending');
select throws_ok(
  $$select public.accept_tour_suggestion_batch('bbbbbbbb-0000-4000-8000-0000000000ff', '{}')$$,
  'P0001', 'tour_suggestion.already_resolved', 'D16y … as is a batch nobody has');
reset role;
select is((select status from public.tour_suggestion where id = '99999999-0000-4000-8000-000000000016'),
  'pending', 'D16z the suggestion is still pending');

-- ── D17: the attachment limit does not answer for a foreign tour ────────────────────────────────
-- `other`'s tour is full (five attachments). The asker, a stranger, adds a sixth.
insert into public.tour_attachments (tour_id, user_id, storage_path, mime_type, size_bytes, original_filename)
select 'dddddddd-0000-4000-8000-0000000000d6', :'other', :'other' || '/d17-' || n || '.pdf',
       'application/pdf', 10, 'd17-' || n || '.pdf'
  from generate_series(1, 5) n;
select pg_temp.act_as(:'asker');
set local role authenticated;
select throws_ok(
  $$insert into public.tour_attachments (tour_id, user_id, storage_path, mime_type, size_bytes, original_filename)
    values ('dddddddd-0000-4000-8000-0000000000d6', 'aaaaaaaa-0000-4000-8000-00000000000c',
            'aaaaaaaa-0000-4000-8000-00000000000c/x.pdf', 'application/pdf', 10, 'x.pdf')$$,
  '42501', 'new row violates row-level security policy for table "tour_attachments"',
  'D17a a stranger is not told that a foreign tour is full');
select throws_ok(
  $$insert into public.tour_attachments (tour_id, user_id, storage_path, mime_type, size_bytes, original_filename)
    values ('dddddddd-0000-4000-8000-0000000000ff', 'aaaaaaaa-0000-4000-8000-00000000000c',
            'aaaaaaaa-0000-4000-8000-00000000000c/x.pdf', 'application/pdf', 10, 'x.pdf')$$,
  '42501', 'new row violates row-level security policy for table "tour_attachments"',
  'D17b … a tour nobody has gets the same answer');
reset role;
select pg_temp.act_as(:'other');
set local role authenticated;
select throws_ok(
  $$insert into public.tour_attachments (tour_id, user_id, storage_path, mime_type, size_bytes, original_filename)
    values ('dddddddd-0000-4000-8000-0000000000d6', 'aaaaaaaa-0000-4000-8000-00000000000d',
            'aaaaaaaa-0000-4000-8000-00000000000d/sixth.pdf', 'application/pdf', 10, 'sixth.pdf')$$,
  'P0001', 'tour_attachment_limit_exceeded: a tour may have at most 5 attachments',
  'D17c the owner is still held to five');
reset role;

-- ── D18: a deleted account's token does not read the kept terms record ──────────────────────────
-- `gone` accepts the terms, reads its record, then deletes its account. Its token runs on.
\set gone 'aaaaaaaa-0000-4000-8000-000000000018'
select pg_temp.add_user(:'gone', 'gone', '41799990018');
insert into public.terms_acceptances (user_id, email, version)
values (:'gone', 'gone@risk.test', public.terms_current_version());
select pg_temp.act_as(:'gone');
set local role authenticated;
select is((select count(*)::int from public.terms_acceptances), 1,
  'D18a a live account reads its own terms record');
select is((select accepted_version from public.terms_gate()), public.terms_current_version(),
  'D18b … and terms_gate() names the version it accepted');
select is((select accepted_version from public.terms_status()), public.terms_current_version(),
  'D18c … as does terms_status() (apps up to 1.7.0)');
reset role;
delete from auth.users where id = :'gone';
select pg_temp.act_as(:'gone');
set local role authenticated;
select is((select count(*)::int from public.terms_acceptances), 0,
  'D18d the deleted account''s token reads no terms record');
select is((select accepted_version from public.terms_gate()), null,
  'D18e … terms_gate() names no version');
select is((select accepted_version from public.terms_status()), null,
  'D18f … nor does terms_status()');
reset role;
select is(
  (select count(*)::int from public.terms_acceptances
    where user_id = :'gone' and email = 'gone@risk.test' and retain_until > now() + interval '9 years'),
  1, 'D18g the record itself is kept for ten years');

-- ── D19: at most three requests to the same account in seven days ───────────────────────────────
-- Two fresh accounts, so nothing above counts. `pest` sends, withdraws and sends again.
\set pest 'aaaaaaaa-0000-4000-8000-000000000019'
\set target 'aaaaaaaa-0000-4000-8000-00000000001a'
select pg_temp.add_user(:'pest', 'pest', '41799990019');
select pg_temp.add_user(:'target', 'target', '41799990020');
create function pg_temp.send_and_withdraw(p_from uuid, p_to uuid) returns text language plpgsql as $$
begin
  perform pg_temp.act_as(p_from);
  set local role authenticated;
  perform public.send_friend_request(p_to);
  update public.friend_requests set status = 'cancelled', responded_at = now()
   where from_user_id = p_from and to_user_id = p_to and status = 'pending';
  reset role;
  return 'sent';
end;
$$;
select pg_temp.send_and_withdraw(:'pest', :'target');
select pg_temp.send_and_withdraw(:'pest', :'target');
select is(pg_temp.send_and_withdraw(:'pest', :'target'), 'sent', 'D19a three requests in a row are sent');
select pg_temp.act_as(:'pest');
set local role authenticated;
select throws_ok(
  format('select public.send_friend_request(%L)', :'target'),
  'P0001', 'too_many_requests', 'D19b the fourth within seven days is refused');
select is(
  (select status from public.send_friend_request(:'victim'::uuid)), 'pending',
  'D19c … a request to another account is still sent');
reset role;
select is(
  (select count(*)::int from public.notifications
    where recipient_id = :'target' and actor_id = :'pest' and action = 'received'), 0,
  'D19d … and the refused one wrote nothing into the inbox (the three withdrawn ones are gone, D15)');
-- The window moves: one of the three is now older than seven days.
update public.friend_requests set created_at = now() - interval '8 days'
 where id = (select id from public.friend_requests
              where from_user_id = :'pest' and to_user_id = :'target' order by created_at limit 1);
select pg_temp.act_as(:'pest');
set local role authenticated;
select is(
  (select status from public.send_friend_request(:'target'::uuid)), 'pending',
  'D19e seven days after the first, the next request is sent');
reset role;
-- A block still answers first: the limit tells a blocked sender nothing new.
update public.friend_requests set status = 'cancelled', responded_at = now()
 where from_user_id = :'pest' and to_user_id = :'target' and status = 'pending';
select pg_temp.act_as(:'target');
set local role authenticated;
select public.block_user(:'pest'::uuid);
reset role;
select pg_temp.act_as(:'pest');
set local role authenticated;
select throws_ok(
  format('select public.send_friend_request(%L)', :'target'),
  'P0001', 'blocked_by_target', 'D19f over the limit and blocked, the answer is the block''s, as before');
reset role;

-- ── O2: the backup's record is nobody's but the backup's and the Worker's ───────────────────────
-- (20261228090000_backup_log.sql.) An account that never backed anything up, and a signed-out
-- visitor, get no row and write none; the Worker's key reads and writes nothing.
select pg_temp.act_as(:'pest');
set local role authenticated;
select throws_ok(
  'select * from public.backup_log', '42501', null,
  'O2a a signed-in account cannot read the backup record');
select throws_ok(
  $$insert into public.backup_log (file, bytes) values ('forged.age', 1)$$, '42501', null,
  'O2b … nor write a backup that never happened');
reset role;
set local role anon;
select throws_ok(
  'select * from public.backup_log', '42501', null,
  'O2c a signed-out visitor cannot read it');
reset role;
insert into public.backup_log (file, bytes) values ('tourenbuddy-test.sql.gz.age', 1234);
set local role service_role;
select is(
  (select file from public.backup_log order by finished_at desc limit 1),
  'tourenbuddy-test.sql.gz.age',
  'O2d the Worker''s key reads the newest backup');
select throws_ok(
  $$insert into public.backup_log (file, bytes) values ('forged.age', 1)$$, '42501', null,
  'O2e … and cannot write one');
select throws_ok(
  'delete from public.backup_log', '42501', null,
  'O2f … nor delete the record');
reset role;
select throws_ok(
  $$insert into public.backup_log (file, bytes) values ('empty.age', 0)$$, '23514', null,
  'O2g an empty file is no backup');

select * from finish();
rollback;
