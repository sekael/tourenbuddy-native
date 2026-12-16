-- #34 Activity preferences on available days: on each day a user marks as free, the kinds of tour
-- they would like to do (any number of tour types, per day). Friends read them under the existing
-- friend-SELECT policy (available days only); no new policy.
--
-- Expand only (#32 B5): a new column with a default and a new RPC. Builds that predate it keep
-- calling apply_availability_diff (unchanged) and never select the column.

-- ---------------------------------------------------------------------------
-- 1. Column. Values are tour type keys (`hiking`, `skitour`, ...); clients ignore keys they don't
--    know, so a later type needs no migration here.
-- ---------------------------------------------------------------------------
alter table public.user_availability
  add column tour_types text[] not null default '{}';

-- ---------------------------------------------------------------------------
-- 2. save_availability: the days diff (apply_availability_diff, same rules) and the preferences
--    in one transaction. `preferences` maps a day (`YYYY-MM-DD`) to its tour types; days it doesn't
--    name keep theirs, and a day whose types don't change is not written. Changing a day's
--    preferences turns a day from the calendar feed into a manual one (the sync never touches it
--    again). A cleared day loses its preferences, so re-marking it later (from any build) starts
--    without them.
--
--    SECURITY INVOKER, like apply_availability_diff: the owner policies gate every write and every
--    statement names auth.uid(). Unchanged rows are not updated (no friend ping).
-- ---------------------------------------------------------------------------
create function public.save_availability(
  added       date[],
  removed     date[],
  preferences jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.apply_availability_diff(added, removed);

  update public.user_availability ua
  set tour_types = p.types, source = 'manual'
  from (
    select e.key::date as day,
           array(select jsonb_array_elements_text(e.value)) as types
    from jsonb_each(coalesce(preferences, '{}'::jsonb)) e
    where jsonb_typeof(e.value) = 'array'
  ) p
  where ua.user_id = auth.uid()
    and ua.date = p.day
    and ua.available
    and ua.tour_types is distinct from p.types;

  -- A tombstone (cleared with a feed connected) keeps no preferences.
  update public.user_availability
  set tour_types = '{}'
  where user_id = auth.uid()
    and date = any (coalesce(removed, '{}'::date[]))
    and not available
    and tour_types <> '{}';
end;
$$;

grant execute on function public.save_availability(date[], date[], jsonb) to authenticated;
