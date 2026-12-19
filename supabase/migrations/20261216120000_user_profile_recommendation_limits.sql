-- The user's own thresholds for the tour recommendations (#88; owner, 2026-12-18).
--
-- An expert setting: per activity, only the factors the user changed from the app's defaults,
-- `{ "<activity>": { "<factor>": { "caution": <number|null>, "bad": <number|null> } } }`. Null: the
-- defaults. The app reads it leniently (anything it can't read counts as unset). Kept on the
-- profile, as the pace, so it follows the user to every device. Covered by the table's existing
-- grants and own-row policies.
--
-- Stale clients upsert the profile without this column, which leaves it as it is. Push it before
-- the apps that write it ship: they send it once the user changes a value.
alter table public.user_profile
  add column recommendation_limits jsonb
    constraint user_profile_recommendation_limits_check check (
      recommendation_limits is null
      or (
        jsonb_typeof(recommendation_limits) = 'object'
        and pg_column_size(recommendation_limits) <= 16384
      )
    );
