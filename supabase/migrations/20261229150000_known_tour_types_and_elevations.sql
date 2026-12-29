-- Only activities the apps know, and only elevations the map can have (docs/security.md, D21).
--
-- A tour's activities were checked since the baseline (`tours_tour_types_check`). The same list was
-- missing on a free day's preferences and on a suggested change, which the tour's owner sees before
-- they accept it; an elevation could be any number.
--
-- Elevations: 0 to 5,000 m, wide enough for everything on the map (owner, 2026-12-29). Unknown stays
-- NULL, and a NULL passes a CHECK. The apps' forms say the same range before they save.
--
-- NOT VALID adds each rule without reading the table under a lock; the block at the end checks the
-- rows that exist, without blocking writes, and warns instead of failing. A row that breaks a rule
-- stays readable, but every later change to it is refused, "done" included: look before pushing
-- (docs/go-live-risk-assessment.md, step 2, has the query; 0 rows expected).
--
-- A new activity in the apps (TOUR_TYPE_VALUES) needs all three lists: `tours_tour_types_check` and
-- the two below, in a migration that is live before the first app that offers it.

alter table public.user_availability
  add constraint user_availability_tour_types_check check (
    tour_types <@ array[
      'skiing', 'snowboarding', 'skitour', 'splitboarding', 'ski-mountaineering', 'paragliding',
      'hiking', 'mountaineering', 'climbing', 'mountain-biking', 'trailrunning'
    ]::text[]
  ) not valid;

alter table public.tours
  add constraint tours_elevation_check check (
    elevation between 0 and 5000
    and start_point_elevation between 0 and 5000
    and end_point_elevation between 0 and 5000
  ) not valid;

-- `value` as the apps send it: activities as a list, as one text (builds before October) or as
-- {types, ascent, descent}, whose ways may be null; a place as {lng, lat, name, elevation}.
alter table public.tour_suggestion
  add constraint tour_suggestion_value_check check (
    case
      when field = 'tour_type' then
        coalesce(value -> 'types', value)
          || coalesce(nullif(value -> 'ascent', 'null'), '[]')
          || coalesce(nullif(value -> 'descent', 'null'), '[]')
        <@ '["skiing", "snowboarding", "skitour", "splitboarding", "ski-mountaineering", "paragliding",
             "hiking", "mountaineering", "climbing", "mountain-biking", "trailrunning"]'::jsonb
      when field = 'elevation' then (value #>> '{}')::numeric between 0 and 5000
      when field in ('goal', 'start_point', 'end_point') then
        (value ->> 'elevation')::numeric between 0 and 5000
      else true
    end
  ) not valid;

do $$
declare
  v record;
begin
  for v in
    select * from (values
      ('user_availability', 'user_availability_tour_types_check'),
      ('tours', 'tours_elevation_check'),
      ('tour_suggestion', 'tour_suggestion_value_check')
    ) as c (tbl, name)
  loop
    begin
      execute format('alter table public.%I validate constraint %I', v.tbl, v.name);
    exception when check_violation then
      raise warning '% holds rows that break %: it stays NOT VALID (new rows are checked, changes '
        'to the old ones are refused)', v.tbl, v.name;
    end;
  end loop;
end;
$$;
