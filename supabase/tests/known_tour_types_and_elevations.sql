-- Only activities the apps know and elevations from 0 to 5,000 m (docs/security.md, D21).
--
-- pgTAP. Assertions assume pristine seed data, so reset first:
--   supabase db reset && supabase test db
--
-- Seed: Patrick 1111 owns tour ...02, Jakob 2222 is his friend and its partner.

\set ON_ERROR_STOP on

\set owner '11111111-1111-1111-1111-111111111111'
\set partner '22222222-2222-2222-2222-222222222222'

begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.suggest(items text) returns text language sql as $$
  select format('select public.upsert_tour_suggestions(%L, %L, %L)',
    'cccccccc-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000021', items)
$$;
create function pg_temp.tour(args text) returns text language sql as $$
  select format('select public.create_tour_full(p_id := gen_random_uuid(), p_name := %L, p_goal := %L, %s)',
    'Silberen', 'POINT(8.8653 46.9567)', args)
$$;
grant execute on all functions in schema pg_temp to authenticated;

select is(
  (select count(*)::int from pg_constraint where convalidated and conname in
    ('user_availability_tour_types_check', 'tours_elevation_check', 'tour_suggestion_value_check')),
  3, '1 every rule is in place and holds for the rows that exist');
-- One list in three places: a new activity must reach all of them.
select is(
  (select count(distinct types)::int from (
    select (select array_agg(m[1] order by m[1]) from regexp_matches(pg_get_constraintdef(oid), '[''"]([a-z]+(?:-[a-z]+)*)[''"]', 'g') m
             where m[1] not in ('types', 'ascent', 'descent', 'null', 'tour', 'elevation', 'goal')) as types
      from pg_constraint where conname in ('tours_tour_types_check', 'user_availability_tour_types_check', 'tour_suggestion_value_check')) l),
  1, '2 tours, free days and suggestions know the same activities');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true);

-- Tours
select lives_ok(pg_temp.tour('p_elevation := 0, p_start_point_elevation := 5000, p_end_point_elevation := null'),
  '3 both ends of the range and an unknown elevation are saved');
select throws_ok(pg_temp.tour('p_elevation := -5'), '23514', null, '4 an elevation below 0 is refused');
select throws_ok(pg_temp.tour('p_elevation := 99999'), '23514', null, '5 so is one above 5,000 m');
select throws_ok(pg_temp.tour($$p_elevation := 'NaN'$$), '23514', null, '6 and one that is no number');
select throws_ok(pg_temp.tour('p_start_point_elevation := 5001'), '23514', null, '7 the start point has the same range');
select throws_ok(pg_temp.tour('p_elevation := null, p_end_point_elevation := -1'), '23514', null,
  '8 so has the end point, an unknown goal elevation does not lift it');
select throws_ok(pg_temp.tour($$p_tour_types := '{hiking,base-jumping}'$$), '23514', null,
  '9 a tour takes no activity the apps do not know');

-- Free days
select lives_ok($$select public.save_availability('{2031-01-01}', '{}', '{"2031-01-01": ["paragliding", "trailrunning"]}')$$,
  '10 known activities are saved on a free day');
select throws_ok($$select public.save_availability('{2031-01-02}', '{}', '{"2031-01-02": ["base-jumping"]}')$$,
  '23514', null, '11 an unknown one is refused');

-- Suggestions: what the owner sees before accepting
select set_config('request.jwt.claims', json_build_object('sub', :'partner', 'role', 'authenticated')::text, true);
select lives_ok(pg_temp.suggest('[{"field":"tour_type","value":["hiking","paragliding"]},{"field":"elevation","value":2413.5},
    {"field":"goal","value":{"lng":9.9,"lat":46.7,"elevation":null,"name":"Piz"}},{"field":"start_point","value":null},
    {"field":"end_point","value":{"lng":9.9,"lat":46.7,"elevation":1700}},{"field":"name","value":"Any text"}]'),
  '12 every shape the apps send is saved');
select lives_ok(pg_temp.suggest('[{"field":"tour_type","value":{"types":["hiking","paragliding"],"ascent":["hiking"],"descent":["paragliding"]}}]'),
  '13 activities with their ways too');
select lives_ok(pg_temp.suggest('[{"field":"tour_type","value":{"types":["hiking"],"ascent":null,"descent":null}}]'),
  '14 and without ways');
select lives_ok(pg_temp.suggest('[{"field":"tour_type","value":"skitour"}]'), '15 and an old build''s single activity');
select throws_ok(pg_temp.suggest('[{"field":"tour_type","value":["hiking","base-jumping"]}]'), '23514', null,
  '16 an unknown activity never reaches the owner');
select throws_ok(pg_temp.suggest('[{"field":"tour_type","value":{"types":["hiking"],"ascent":["base-jumping"],"descent":["hiking"]}}]'),
  '23514', null, '17 nor one hidden in a way');
select throws_ok(pg_temp.suggest('[{"field":"tour_type","value":{"kind":"hiking"}}]'), '23514', null, '18 nor another shape');
select throws_ok(pg_temp.suggest('[{"field":"elevation","value":99999}]'), '23514', null, '19 nor an elevation off the map');
select throws_ok(pg_temp.suggest('[{"field":"end_point","value":{"lng":9.9,"lat":46.7,"elevation":-5}}]'), '23514', null,
  '20 a suggested place has the same range');

select * from finish();
rollback;
