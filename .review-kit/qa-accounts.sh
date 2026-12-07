#!/usr/bin/env bash
# Creates the reviewer's two QA accounts on the LOCAL Supabase (or resets their password), then proves
# sign-in works. Uses the public local demo keys; refuses any non-local URL. Re-run after `supabase db reset`.
#   .review-kit/qa-accounts.sh                                         (from the container)
#   SUPABASE_URL=http://127.0.0.1:54321 .review-kit/qa-accounts.sh     (on the Mac)
set -euo pipefail
url=${SUPABASE_URL:-http://host.docker.internal:54321}
case $url in
  http://127.0.0.1:* | http://localhost:* | http://host.docker.internal:*) ;;
  *) echo "Refusing non-local Supabase URL: $url" >&2; exit 1 ;;
esac
service=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
anon=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWJYOs4cRxDaj0-tk
pw='Qa-Review-2026!'
admin() { curl -s -H "apikey: $service" -H "authorization: Bearer $service" -H 'content-type: application/json' "$@"; }

# Each account gets a confirmed phone: friends find each other by phone (find_user_by_phone needs a
# confirmed phone on both sides), and local Supabase can't text a code to a new number.
for pair in qa.reviewer@tourenbuddy.test:41790000101 qa.buddy@tourenbuddy.test:41790000102; do
  email=${pair%%:*}; phone=${pair#*:}
  id=$(admin -X POST "$url/auth/v1/admin/users" \
    -d "$(jq -nc --arg e "$email" --arg p "$pw" '{email: $e, password: $p, email_confirm: true}')" | jq -r '.id // empty')
  if [ -z "$id" ]; then # already exists
    id=$(admin "$url/auth/v1/admin/users?per_page=1000" | jq -r --arg e "$email" '.users[] | select(.email == $e) | .id')
  fi
  # Change only what is off: an admin password update ends the account's sessions, which signs
  # out a reviewer simulator mid-round. A create alone once left an account that rejected its
  # password, so a failing sign-in still gets the password set.
  signs_in() { curl -s -X POST "$url/auth/v1/token?grant_type=password" -H "apikey: $anon" -H 'content-type: application/json' \
    -d "$(jq -nc --arg e "$email" --arg p "$pw" '{email: $e, password: $p}')" | jq -r '.access_token != null'; }
  if [ "$(signs_in)" != true ]; then
    # Confirmed first: the backend drops the password of an unconfirmed account (one a code sign-up
    # created, after the account went missing).
    admin -X PUT "$url/auth/v1/admin/users/$id" -d '{"email_confirm": true}' >/dev/null
    admin -X PUT "$url/auth/v1/admin/users/$id" -d "$(jq -nc --arg p "$pw" '{password: $p}')" >/dev/null
  fi
  current=$(admin "$url/auth/v1/admin/users/$id" | jq -r 'if .phone_confirmed_at then .phone else "" end')
  if [ "$current" != "$phone" ]; then
    admin -X PUT "$url/auth/v1/admin/users/$id" -d "$(jq -nc --arg ph "$phone" '{phone: $ph, phone_confirm: true}')" >/dev/null
  fi
  [ "$(signs_in)" = true ] || { echo "✖ $email: sign-in still fails" >&2; exit 1; }
  echo "✔ $email ($id, +$phone)"
done
