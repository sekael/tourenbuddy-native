-- Push for the acceptance stage's apps (UAT, #130): `ch.tourenbuddy.app.uat` may register its token.
--
-- Only widens the list, so every existing row and app stays valid. The same schema runs on UAT and
-- production; production's Worker never meets such a token, as the UAT apps sign in to UAT only.

alter table public.device_push_tokens
  drop constraint device_push_tokens_app_id_check,
  add constraint device_push_tokens_app_id_check check (
    app_id in ('ch.tourenbuddy.app', 'ch.tourenbuddy.app.uat', 'ch.tourenbuddy.app.dev')
  );
