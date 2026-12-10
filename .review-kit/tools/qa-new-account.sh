#!/usr/bin/env bash
# (Re)creates a brand-new account for the onboarding check: qa.new@tourenbuddy.test, no name yet,
# the welcome sheet due at sign-in. Deleted and created again on every run, so it is always new.
# Local stack only. Prints the id.
set -euo pipefail
url=http://host.docker.internal:54321
service=$(grep '^service=' "$(dirname "$0")/../qa-accounts.sh" | cut -d= -f2)
anon=$(grep '^anon=' "$(dirname "$0")/../qa-accounts.sh" | cut -d= -f2)
email=qa.new@tourenbuddy.test; pw='Qa-Review-2026!'
admin() { curl -s -H "apikey: $service" -H "authorization: Bearer $service" -H 'content-type: application/json' "$@"; }
old=$(admin "$url/auth/v1/admin/users?per_page=1000" | jq -r --arg e "$email" '.users[] | select(.email == $e) | .id')
[ -n "$old" ] && admin -X DELETE "$url/auth/v1/admin/users/$old" >/dev/null
id=$(admin -X POST "$url/auth/v1/admin/users" -d "$(jq -nc --arg e "$email" --arg p "$pw" '{email: $e, password: $p, email_confirm: true}')" | jq -r .id)
# The password again: the backend drops one set on an account before it was confirmed.
admin -X PUT "$url/auth/v1/admin/users/$id" -d "$(jq -nc --arg p "$pw" '{password: $p}')" >/dev/null
admin -X POST "$url/rest/v1/user_profile" -H 'Prefer: resolution=merge-duplicates' \
  -d "$(jq -nc --arg id "$id" '{id: $id, first_name: null, last_name: null, onboarding_tour_show_at_sign_in: true}')" >/dev/null
ok=$(curl -s -X POST "$url/auth/v1/token?grant_type=password" -H "apikey: $anon" -H 'content-type: application/json' \
  -d "$(jq -nc --arg e "$email" --arg p "$pw" '{email: $e, password: $p}')" | jq -r '.access_token != null')
[ "$ok" = true ] || { echo "✖ $email cannot sign in" >&2; exit 1; }
echo "✔ $email ($id)"
