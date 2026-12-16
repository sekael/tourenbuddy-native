-- The goal's own name (owner, 2026-12-15).
--
-- Pins that the tour's name and its goal's name are apart, the stale-writer rule (no
-- `p_goal_name`: a create names the goal by the tour, an update keeps it while the goal stays),
-- '' clears, the friend view, the `goal` suggestion value and apply, and that a renamed goal is
-- a meaningful change. Patrick and Jakob are accepted friends in the seed.
--
-- pgTAP. Assertions assume pristine seed data, so reset first:
--   supabase db reset && supabase test db

\set ON_ERROR_STOP on

\set patrick '11111111-1111-1111-1111-111111111111'
\set jakob '22222222-2222-2222-2222-222222222222'
\set tour 'dddddddd-0000-0000-0000-000000000041'
\set stale 'dddddddd-0000-0000-0000-000000000042'

begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select public.create_tour_full(
  p_id := :'tour', p_name := 'Herbstwanderung', p_goal := 'POINT(8.8653 46.9567)',
  p_goal_name := ' Silberen '
);
select public.create_tour_full(p_id := :'stale', p_name := 'Silberen', p_goal := 'POINT(8.8653 46.9567)');
reset role;
select is((select array[name, goal_name] from public.tours where id = :'tour'),
  array['Herbstwanderung', 'Silberen'], '1 a create stores the tour''s name and the goal''s apart');
select is((select goal_name from public.tours where id = :'stale'), 'Silberen',
  '2 a create without a goal name names the goal by the tour, as that build showed it');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select public.update_tour_full(
  p_id := :'tour', p_name := 'Silberen Wanderung', p_goal := 'POINT(8.8653 46.9567)',
  p_goal_name := 'Silberen'
);
select public.update_tour_full(p_id := :'stale', p_name := 'Herbsttour', p_goal := 'POINT(8.8653 46.9567)');
reset role;
select is((select goal_name from public.tours where id = :'tour'), 'Silberen',
  '3 renaming the tour leaves the goal''s name');
select is((select goal_name from public.tours where id = :'stale'), 'Silberen',
  '4 a stale update keeps the goal''s name while the goal stays');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select public.update_tour_full(p_id := :'stale', p_name := 'Glärnisch', p_goal := 'POINT(8.9978 46.9988)');
select public.update_tour_full(
  p_id := :'tour', p_name := 'Silberen Wanderung', p_goal := 'POINT(8.8653 46.9567)', p_goal_name := ''
);
reset role;
select is((select goal_name from public.tours where id = :'stale'), 'Glärnisch',
  '5 a goal a stale update moved is named by the tour');
select is((select goal_name from public.tours where id = :'tour'), null,
  '6 an empty goal name clears it');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select public.update_tour_full(
  p_id := :'tour', p_name := 'Silberen Wanderung', p_goal := 'POINT(8.8653 46.9567)',
  p_goal_name := 'Silberen', p_visibility := 'friends'
);
select is(public.tour_field_value(:'tour', 'goal')->>'name', 'Silberen',
  '7 the goal value carries the goal''s name');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'jakob', 'role', 'authenticated')::text, true);
select is((select goal_name from public.friend_tours_view where id = :'tour'), 'Silberen',
  '8 a friend sees the goal''s name');
reset role;

select ok(
  (select public.fn_is_meaningful_tour_change(t, jsonb_populate_record(t, '{"goal_name": "Gipfel"}'), false)
     from public.tours t where t.id = :'tour'),
  '9 a renamed goal is meaningful');

-- Suggestions: a goal carries its name; one from a build without goal names is a place without one.
insert into public.tour_suggestion (id, tour_id, owner_id, suggester_id, batch_id, field, value)
values ('eeeeeeee-0000-0000-0000-000000000041', :'tour', :'patrick', :'jakob', gen_random_uuid(), 'goal',
  '{"lng": 8.9978, "lat": 46.9988, "elevation": 2914, "name": "Bächistock"}');
select public.fn_apply_tour_suggestion('eeeeeeee-0000-0000-0000-000000000041', null);
select is((select array[name, goal_name] from public.tours where id = :'tour'),
  array['Silberen Wanderung', 'Bächistock'], '10 an accepted goal names the goal, not the tour');
delete from public.tour_suggestion where tour_id = :'tour';
insert into public.tour_suggestion (id, tour_id, owner_id, suggester_id, batch_id, field, value)
values ('eeeeeeee-0000-0000-0000-000000000042', :'tour', :'patrick', :'jakob', gen_random_uuid(), 'goal',
  '{"lng": 8.8653, "lat": 46.9567, "elevation": 2319}');
select public.fn_apply_tour_suggestion('eeeeeeee-0000-0000-0000-000000000042', null);
select is((select goal_name from public.tours where id = :'tour'), null,
  '11 an accepted goal without a name leaves the goal unnamed');

select * from finish();
rollback;
