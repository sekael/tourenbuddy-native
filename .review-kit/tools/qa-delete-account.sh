#!/usr/bin/env bash
# (Re)creates the disposable account the reviewer deletes: qa.delete@tourenbuddy.test, signed-in-ready,
# with a profile named «QA Löschtest». Local stack only. Prints the id.
set -euo pipefail
url=http://host.docker.internal:54321
service=$(grep '^service=' "$(dirname "$0")/../qa-accounts.sh" | cut -d= -f2)
anon=$(grep '^anon=' "$(dirname "$0")/../qa-accounts.sh" | cut -d= -f2)
email=qa.delete@tourenbuddy.test; pw='Qa-Review-2026!'
admin() { curl -s -H "apikey: $service" -H "authorization: Bearer $service" -H 'content-type: application/json' "$@"; }
id=$(admin "$url/auth/v1/admin/users?per_page=1000" | jq -r --arg e "$email" '.users[] | select(.email == $e) | .id')
if [ -z "$id" ]; then
  id=$(admin -X POST "$url/auth/v1/admin/users" -d "$(jq -nc --arg e "$email" --arg p "$pw" '{email: $e, password: $p, email_confirm: true}')" | jq -r .id)
fi
admin -X PUT "$url/auth/v1/admin/users/$id" -d '{"email_confirm": true}' >/dev/null
admin -X PUT "$url/auth/v1/admin/users/$id" -d "$(jq -nc --arg p "$pw" '{password: $p}')" >/dev/null
admin -X POST "$url/rest/v1/user_profile" -H 'Prefer: resolution=merge-duplicates' \
  -d "$(jq -nc --arg id "$id" '{id: $id, first_name: "QA", last_name: "Löschtest", onboarding_tour_show_at_sign_in: false, calendar_tour_show_on_first_open: false}')" >/dev/null
ok=$(curl -s -X POST "$url/auth/v1/token?grant_type=password" -H "apikey: $anon" -H 'content-type: application/json' \
  -d "$(jq -nc --arg e "$email" --arg p "$pw" '{email: $e, password: $p}')" | jq -r '.access_token != null')
[ "$ok" = true ] || { echo "✖ $email cannot sign in" >&2; exit 1; }
echo "✔ $email ($id)"
