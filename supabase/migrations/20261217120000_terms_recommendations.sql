-- Terms of use 2026-12-17 (#88): the tour recommendations are estimates, no guarantee.
--
-- The version in force moves on, so every user accepts the new terms once. Push this the day the
-- apps and the web app carrying TERMS_VERSION 2026-12-17 ship (add-terms-acceptance, Rollout 3):
-- an app with the older text then asks for an update, one with this text asks to accept it.

create or replace function public.terms_current_version()
returns text
  language sql
  stable
  set search_path = ''
as $$ select '2026-12-17' $$;
