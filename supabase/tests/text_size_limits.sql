-- Text and lists that other users load have a size limit (docs/security.md, D20).
--
-- pgTAP. Assertions assume pristine seed data, so reset first:
--   supabase db reset && supabase test db

\set ON_ERROR_STOP on

\set patrick '11111111-1111-1111-1111-111111111111'
\set tour 'dddddddd-0000-0000-0000-000000000051'

begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

select is(
  (select count(*)::int from pg_constraint
    where conname in ('user_profile_text_size_check', 'contacts_text_size_check', 'tours_text_size_check',
      'tour_attachments_text_size_check', 'tour_suggestion_size_check',
      'user_availability_tour_types_size_check') and convalidated),
  6, '1 every limit is in place and holds for the rows that exist');

-- As the apps write: signed in, through the Data API's role.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);

select throws_ok(
  format($$update public.user_profile set first_name = repeat('x', 201) where id = %L$$, :'patrick'),
  '23514', null, '2 a first name others would download without end is refused');
select throws_ok(
  format($$update public.user_profile set last_name = repeat('x', 201) where id = %L$$, :'patrick'),
  '23514', null, '3 so is a last name, whatever the first one is');
select lives_ok(
  format($$update public.user_profile set first_name = repeat('x', 200), last_name = null where id = %L$$, :'patrick'),
  '4 a name at the limit is saved, and an empty one does not lift the rule for the other');

select throws_ok(
  $$select public.create_contact_full(p_id := gen_random_uuid(), p_first_name := repeat('x', 501),
      p_last_name := null, p_display_name := null, p_methods := '[]'::jsonb)$$,
  '23514', null, '5 a contact''s name, which a tour''s partners see, is limited');

select lives_ok(
  format($$select public.create_tour_full(p_id := %L, p_name := 'Silberen', p_goal := 'POINT(8.8653 46.9567)',
      p_description := repeat('ä', 50000), p_notes := repeat('n', 50000))$$, :'tour'),
  '6 a description and notes at the limit are saved');
select throws_ok(
  $$select public.create_tour_full(p_id := gen_random_uuid(), p_name := 'Silberen',
      p_goal := 'POINT(8.8653 46.9567)', p_description := repeat('x', 50001))$$,
  '23514', null, '7 a longer description is refused');
select throws_ok(
  $$select public.create_tour_full(p_id := gen_random_uuid(), p_name := 'Silberen',
      p_goal := 'POINT(8.8653 46.9567)', p_goal_name := repeat('x', 501))$$,
  '23514', null, '8 so is a longer place name');
reset role;

select throws_ok(
  format($$update public.tours set seasons = array_fill('winter'::text, array[21]) where id = %L$$, :'tour'),
  '23514', null, '9 one season repeated without end is refused');
select throws_ok(
  format($$update public.tours set gpx_filepath = %L || repeat('x', 1024) where id = %L$$, :'patrick' || '/', :'tour'),
  '23514', null, '10 a path longer than Storage takes is refused');
select throws_ok(
  format($$insert into public.tour_attachments (tour_id, user_id, original_filename, storage_path, mime_type, size_bytes)
    values (%L, %L, repeat('x', 501), %L, 'image/png', 1)$$, :'tour', :'patrick', :'patrick' || '/a.png'),
  '23514', null, '11 a longer file name is refused');

-- A suggestion can carry a whole description, at the most bytes a character takes.
select ok(pg_column_size(to_jsonb(repeat('🏔', 50000))) <= 262144,
  '12 a suggested description at the limit still fits');
select ok(pg_column_size(to_jsonb(repeat('x', 262144))) > 262144,
  '13 and the limit measures the whole value, not a compressed one');

select * from finish();
rollback;
