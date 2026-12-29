-- Text and lists that other users load have a size limit (docs/security.md, D20).
--
-- Only a tour's name had one. A profile name of 2 MB was stored, and sending a friend request put
-- it into the inbox of somebody the sender does not know: their app downloaded it again on every
-- load. A friend could do the same with a tour's texts, its partners' names or a suggestion.
--
-- The limits are far above what anybody types, so no app in the stores and no change waiting in an
-- offline queue is refused: 200 characters for a person's name (the apps' fields stop at 100), 500
-- for a contact's name, a place name or a file name, 50,000 for a description, notes or equipment,
-- 1,024 for a path in Storage (its own maximum), 20 entries for a list of types or seasons, 256 KB
-- for a suggested value (it can hold a whole description).
--
-- A NULL passes: greatest() skips NULLs, and a CHECK that yields NULL holds.
--
-- NOT VALID adds each rule without reading the table under a lock; the block at the end checks the
-- rows that exist, without blocking writes, and warns instead of failing. A row that breaks a rule
-- stays readable, but every later change to it is refused until it is shortened. To look first
-- (0 rows expected):
--   select id from public.user_profile where greatest(length(first_name), length(last_name)) > 200;
--   select id from public.contacts
--    where greatest(length(first_name), length(last_name), length(display_name)) > 500;
--   select id from public.tours where greatest(length(description), length(notes), length(equipment)) > 50000
--      or greatest(length(goal_name), length(start_point_name), length(end_point_name)) > 500;

alter table public.user_profile
  add constraint user_profile_text_size_check check (
    greatest(length(first_name), length(last_name)) <= 200
    and length(avatar_path) <= 1024
  ) not valid;

-- A tour's partners see each other's names as the owner saved them (friend_tours_view).
alter table public.contacts
  add constraint contacts_text_size_check check (
    greatest(length(first_name), length(last_name), length(display_name)) <= 500
  ) not valid;

alter table public.tours
  add constraint tours_text_size_check check (
    greatest(length(description), length(notes), length(equipment)) <= 50000
    and greatest(length(goal_name), length(start_point_name), length(end_point_name)) <= 500
    and length(gpx_filepath) <= 1024
    and greatest(
      cardinality(seasons), cardinality(tour_types), cardinality(ascent_types), cardinality(descent_types)
    ) <= 20
  ) not valid;

alter table public.tour_attachments
  add constraint tour_attachments_text_size_check check (
    length(original_filename) <= 500 and length(storage_path) <= 1024
  ) not valid;

alter table public.tour_suggestion
  add constraint tour_suggestion_size_check check (
    greatest(pg_column_size(value), pg_column_size(base_value)) <= 262144
  ) not valid;

alter table public.user_availability
  add constraint user_availability_tour_types_size_check check (cardinality(tour_types) <= 20) not valid;

do $$
declare
  v record;
begin
  for v in
    select * from (values
      ('user_profile', 'user_profile_text_size_check'),
      ('contacts', 'contacts_text_size_check'),
      ('tours', 'tours_text_size_check'),
      ('tour_attachments', 'tour_attachments_text_size_check'),
      ('tour_suggestion', 'tour_suggestion_size_check'),
      ('user_availability', 'user_availability_tour_types_size_check')
    ) as c (tbl, name)
  loop
    begin
      execute format('alter table public.%I validate constraint %I', v.tbl, v.name);
    exception when check_violation then
      raise warning '% holds rows above its size limit: % stays NOT VALID (new rows are checked, '
        'changes to the old ones are refused)', v.tbl, v.name;
    end;
  end loop;
end;
$$;
