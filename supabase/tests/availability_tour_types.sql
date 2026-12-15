-- Activity preferences on available days (#34): save_availability, per-day types, friend reads.
--
-- Same mechanism as calendar_availability_rls.sql: impersonate seed users via the `authenticated`
-- role + request.jwt.claims sub, wrapped in a transaction and rolled back.
--
-- pgTAP. Assertions assume pristine seed data, so reset first:
--   supabase db reset && supabase test db
--
-- Seed identities: Patrick 1111 (owner), Jakob 2222 (friend), Reni 3333 (NOT a friend).
-- Dates in 2031 so seed availability never collides.

\set ON_ERROR_STOP on

\set owner '11111111-1111-1111-1111-111111111111'
\set friend '22222222-2222-2222-2222-222222222222'
\set stranger '33333333-3333-3333-3333-333333333333'

begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.types_on(day date) returns text[] language sql as $$
  select tour_types from public.user_availability
  where user_id = '11111111-1111-1111-1111-111111111111' and date = day
$$;
grant execute on function pg_temp.types_on(date) to authenticated;

-- 1 — A new day and its types in one call; several types on one day.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true);
select public.save_availability('{2031-01-01,2031-01-02}', '{}',
  '{"2031-01-01": ["skitour", "hiking"], "2031-01-02": ["climbing"]}');
select is(pg_temp.types_on('2031-01-01'), '{skitour,hiking}', '1 several types on one day');

-- 2 — Per day: changing one day leaves the other as it was; a day not named keeps its types.
select public.save_availability('{}', '{}', '{"2031-01-01": ["paragliding"]}');
select is(pg_temp.types_on('2031-01-01'), '{paragliding}', '2a the named day changes');
select is(pg_temp.types_on('2031-01-02'), '{climbing}', '2b the other day keeps its types');

-- 3 — An empty list clears a day's preferences; the day stays available.
select public.save_availability('{}', '{}', '{"2031-01-02": []}');
select ok(
  (select available and tour_types = '{}' from public.user_availability
   where user_id = :'owner' and date = '2031-01-02'),
  '3 empty list clears the types, the day stays');

-- 4 — Not an array: ignored, nothing fails.
select lives_ok(
  $$select public.save_availability('{}', '{}', '{"2031-01-01": "skitour"}')$$,
  '4a a malformed entry does not fail the save');
select is(pg_temp.types_on('2031-01-01'), '{paragliding}', '4b and changes nothing');

-- 5 — With a feed: clearing tombstones the day and drops its types; a calendar day whose types
--     change becomes manual, one whose types don't stays the feed's.
reset role;
insert into public.user_calendar_feeds (user_id, url) values (:'owner', 'https://cal.example/a.ics');
select public.apply_calendar_availability(:'owner', '2031-01-01', '2031-01-10', '{2031-01-05,2031-01-06}');
set local role authenticated;
select public.save_availability('{}', '{2031-01-01}',
  '{"2031-01-05": ["hiking"], "2031-01-06": []}');
select ok(
  (select not available and tour_types = '{}' from public.user_availability
   where user_id = :'owner' and date = '2031-01-01'),
  '5a a cleared day keeps no types');
select is(
  (select array_agg(date || ':' || source order by date) from public.user_availability
   where user_id = :'owner' and date in ('2031-01-05', '2031-01-06')),
  '{2031-01-05:manual,2031-01-06:calendar}',
  '5b only a calendar day with changed types turns manual');

-- 6 — A friend reads the types; a stranger reads nothing.
select set_config('request.jwt.claims', json_build_object('sub', :'friend', 'role', 'authenticated')::text, true);
select is(
  (select tour_types from public.user_availability where user_id = :'owner' and date = '2031-01-05'),
  '{hiking}',
  '6a a friend sees the types');
select set_config('request.jwt.claims', json_build_object('sub', :'stranger', 'role', 'authenticated')::text, true);
select ok(
  not exists (select 1 from public.user_availability where user_id = :'owner' and date >= '2031-01-01'),
  '6b a stranger sees nothing');

-- 7 — Nobody writes another user's types: the stranger's call touches only their own rows.
select public.save_availability('{}', '{}', '{"2031-01-05": ["skiing"]}');
reset role;
select is(pg_temp.types_on('2031-01-05'), '{hiking}', '7 another user cannot change the types');

select * from finish();
rollback;
