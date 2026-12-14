-- Account avatars (#90): who sees a profile picture or emoji, and what the bucket lets through.
--
-- pgTAP. Assertions assume pristine seed data, so reset first:
--   supabase db reset && supabase test db
--
-- Seed identities (supabase/seed.sql): Patrick 1111 (friend of Jakob; Reni's pending request is
-- to him), Jakob 2222, Reni 3333 (connected to neither as a friend). All three have a confirmed
-- phone.

\set ON_ERROR_STOP on
\set patrick '11111111-1111-1111-1111-111111111111'
\set jakob '22222222-2222-2222-2222-222222222222'
\set reni '33333333-3333-3333-3333-333333333333'

begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into storage.objects (bucket_id, name) values
  ('avatars', :'jakob' || '/old.jpg'),
  ('avatars', :'jakob' || '/new.jpg'),
  ('avatars', :'reni' || '/r.jpg');
update public.user_profile set avatar_path = :'jakob' || '/new.jpg' where id = :'jakob';
update public.user_profile set avatar_emoji = '⛷️' where id = :'reni';

select throws_ok(
  format($$ update public.user_profile set avatar_path = '%s/x.jpg' where id = '%s' $$, :'patrick', :'jakob'),
  '23514', null, 'a profile never points at a picture under someone else''s prefix'
);

-- Patrick: Jakob's friend, and the recipient of Reni's pending request.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);

select results_eq(
  format($$ select user_id::text, avatar_path, avatar_emoji from public.get_user_avatars_by_ids(array['%s', '%s']::uuid[]) order by 1 $$, :'jakob', :'reni'),
  format($$ values ('%s', '%s/new.jpg', null::text), ('%s', null, '⛷️') $$, :'jakob', :'jakob', :'reni'),
  'a friend and the sender of a pending request show their avatars'
);
select results_eq(
  $$ select split_part(name, '/', 2) from storage.objects where bucket_id = 'avatars' order by 1 $$,
  $$ values ('new.jpg') $$,
  'a friend reads the current picture only: not an older one, not a stranger''s'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', '%s/mine.jpg') $$, :'jakob'),
  '42501', null, 'nobody uploads into someone else''s folder'
);
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', '%s/mine.jpg') $$, :'patrick'),
  'an owner uploads into their own folder'
);

-- Reni: not connected to Jakob (her request went to Patrick).
select set_config('request.jwt.claims', json_build_object('sub', :'reni', 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.get_user_avatars_by_ids(array[:'jakob']::uuid[])),
  0, 'a stranger gets no avatar'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars' and name like :'jakob' || '/%'),
  0, 'nor the picture'
);
select is(
  (select count(*)::int from public.get_user_avatars_by_ids(array[:'patrick']::uuid[])),
  0, 'the sender of a request does not see the recipient''s avatar before it is accepted'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars'),
  1, 'an owner reads their own pictures'
);
reset role;

-- A block either way hides it.
insert into public.user_blocks (blocker_user_id, blocked_user_id) values (:'jakob', :'patrick');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select is(
  (select count(*)::int from public.get_user_avatars_by_ids(array[:'jakob']::uuid[])),
  0, 'blocked by the friend: no avatar'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars' and name like :'jakob' || '/%'),
  0, 'and no picture'
);
reset role;

select results_eq(
  format($$ select name from public.account_storage_objects('%s') where bucket_id = 'avatars' $$, :'jakob'),
  format($$ values ('%s/new.jpg'), ('%s/old.jpg') $$, :'jakob', :'jakob'),
  'account deletion removes every picture'
);

select * from finish();
rollback;
