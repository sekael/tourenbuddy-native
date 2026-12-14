-- Account avatars (#90): a profile picture or an emoji, on the profile and wherever the account
-- appears to the people it is connected to.
--
-- The picture lives in the private 'avatars' bucket at `<uid>/<id>.jpg` (a new id per upload, so
-- a cached copy never goes stale); the profile points at it. Who may see it: the owner, and the
-- users get_user_names_by_ids names (friends, and the sender of a pending request to the caller),
-- unless either side blocks the other. Expand only: stale clients upsert the profile without the
-- new columns, which leaves them as they are.

alter table public.user_profile
  add column avatar_path text,
  add column avatar_emoji text,
  -- A picture only ever under the owner's own prefix.
  add constraint user_profile_avatar_path_owner
    check (avatar_path is null or split_part(avatar_path, '/', 1) = id::text),
  -- One emoji (a sequence of a few code points), never free text.
  add constraint user_profile_avatar_emoji_length
    check (avatar_emoji is null or char_length(avatar_emoji) between 1 and 16);

-- Whether the caller may see this user's profile picture and name: the rule of
-- get_user_names_by_ids, for one user. One bit about the caller's own relationship; storage
-- policies evaluate it as the caller, hence the grant.
create function public.can_see_user_profile(p_user_id uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select exists (
      select 1 from auth.users
       where id = (select auth.uid()) and phone_confirmed_at is not null
    )
    and (
      exists (
        select 1 from public.friendships f
         where (f.request_user_id = (select auth.uid()) and f.response_user_id = p_user_id)
            or (f.request_user_id = p_user_id and f.response_user_id = (select auth.uid()))
      )
      or exists (
        select 1 from public.friend_requests fr
         where fr.status = 'pending'
           and fr.from_user_id = p_user_id
           and fr.to_user_id = (select auth.uid())
      )
    )
    and not exists (
      select 1 from public.user_blocks ub
       where ub.unblocked_at is null
         and (
           (ub.blocker_user_id = p_user_id and ub.blocked_user_id = (select auth.uid()))
           or (ub.blocker_user_id = (select auth.uid()) and ub.blocked_user_id = p_user_id)
         )
    );
$$;

revoke execute on function public.can_see_user_profile(uuid) from public, anon;
grant execute on function public.can_see_user_profile(uuid) to authenticated;

-- The avatars of the given users the caller may see; users without one are left out.
create function public.get_user_avatars_by_ids(p_user_ids uuid[])
  returns table (user_id uuid, avatar_path text, avatar_emoji text)
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select up.id, up.avatar_path, up.avatar_emoji
    from public.user_profile up
   where up.id = any (p_user_ids)
     and (up.avatar_path is not null or up.avatar_emoji is not null)
     and public.can_see_user_profile(up.id);
$$;

revoke execute on function public.get_user_avatars_by_ids(uuid[]) from public, anon;
grant execute on function public.get_user_avatars_by_ids(uuid[]) to authenticated;

-- The bucket: private, small JPEGs only (the apps scale a picture to 256 px before upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 1048576, array['image/jpeg'])
  on conflict (id) do nothing;

create policy "avatars owner select"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

create policy "avatars owner insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

create policy "avatars owner update"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

create policy "avatars owner delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

-- Whether `p_name` is the picture a profile points at now, of a user the caller may see. Definer:
-- the caller cannot read that profile row. The path is pinned to its owner's prefix
-- (docs/supabase-rpc-authorization.md).
create function public.is_visible_avatar(p_name text)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select exists (
    select 1 from public.user_profile up
     where up.avatar_path = p_name
       and split_part(p_name, '/', 1) = up.id::text
       and public.can_see_user_profile(up.id)
  );
$$;

revoke execute on function public.is_visible_avatar(text) from public, anon;
grant execute on function public.is_visible_avatar(text) to authenticated;

-- A connected user reads the current picture, never an older one.
create policy "avatars connected select"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.is_visible_avatar(name));

-- Account deletion removes the pictures too (the Worker deletes what this lists, by bucket).
create or replace function public.account_storage_objects(p_user_id uuid)
returns table (bucket_id text, name text)
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select o.bucket_id, o.name
    from storage.objects o
   where o.bucket_id in ('tour-gpx', 'tour-attachments', 'avatars')
     and split_part(o.name, '/', 1) = p_user_id::text
   order by o.bucket_id, o.name;
$$;
