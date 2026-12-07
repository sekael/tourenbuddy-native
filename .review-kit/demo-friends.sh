#!/usr/bin/env bash
# Demo friend-request data for manual testing, on the LOCAL Supabase only: nine demo accounts around
# qa.reviewer, one for each friend-request state the app shows. Safe to re-run: it first clears what
# lies between qa.reviewer and the demo accounts (requests, friendships, blocks, their notifications),
# then sets it all up again. Needs the QA accounts (.review-kit/qa-accounts.sh).
#   .review-kit/demo-friends.sh                                         (from the container)
#   SUPABASE_URL=http://127.0.0.1:54321 .review-kit/demo-friends.sh     (on the Mac)
#
# What qa.reviewer then sees (Kontakte → «Freundschaftsanfragen», contacts, Profil → «Posteingang»):
#   Mia Muster    +41 79 000 02 11  asks to be friends; not in your contacts (her own name shows)
#   Noah Bergmann +41 79 000 02 12  asks to be friends; in your contacts (his page offers «Annehmen»)
#   Lea Gerber    +41 79 000 02 13  you asked her, still pending («Deine Anfragen»)
#   Tim Huber     +41 79 000 02 14  you asked, he accepted: a friend, and a notification saying so
#   Sara Imhof    +41 79 000 02 15  in your contacts, on TourenBuddy, nothing sent («Anfrage senden»)
#   Jonas Keller  +41 79 000 02 16  you blocked him today: blocked icon, unblock in 48 hours
#   Eva Roth      +41 79 000 02 17  you blocked her three days ago: «Entsperren» possible
#   Ben Frei      +41 79 000 02 18  blocks you: his contact page offers neither request nor block
#   Luca Brunner  +41 79 000 02 19  only in .review-kit/demo-friends.vcf, for the import's offer
# Bea Buddy (qa.buddy) stays as it is; `.review/…/buddy.sh` plays her.
set -euo pipefail
url=${SUPABASE_URL:-http://host.docker.internal:54321}
case $url in
  http://127.0.0.1:* | http://localhost:* | http://host.docker.internal:*) ;;
  *) echo "Refusing non-local Supabase URL: $url" >&2; exit 1 ;;
esac
service=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
anon=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWJYOs4cRxDaj0-tk
pw='Qa-Review-2026!'

admin() { curl -sf -H "apikey: $service" -H "authorization: Bearer $service" -H 'content-type: application/json' "$@"; }
token() {
  curl -sf -X POST "$url/auth/v1/token?grant_type=password" -H "apikey: $anon" -H 'content-type: application/json' \
    -d "$(jq -nc --arg e "$1" --arg p "$pw" '{email: $e, password: $p}')" | jq -r .access_token
}
as() { local t=$1; shift; curl -sf -H "apikey: $anon" -H "authorization: Bearer $t" -H 'content-type: application/json' "$@"; }
uuid() { node -p 'crypto.randomUUID()'; }

user_id() {
  admin "$url/auth/v1/admin/users?per_page=1000" | jq -r --arg e "$1" '.users[] | select(.email == $e) | .id'
}

# A demo account with a confirmed phone and its profile name.
ensure_user() { # email phone first last
  local id
  id=$(user_id "$1")
  if [ -z "$id" ]; then
    id=$(admin -X POST "$url/auth/v1/admin/users" -d "$(jq -nc --arg e "$1" --arg p "$pw" --arg ph "$2" \
      '{email: $e, password: $p, email_confirm: true, phone: $ph, phone_confirm: true}')" | jq -r .id)
  fi
  # A create with a phone leaves the password unset: set it once sign-in fails.
  if [ -z "$(token "$1" || true)" ]; then
    admin -X PUT "$url/auth/v1/admin/users/$id" -d "$(jq -nc --arg p "$pw" '{password: $p}')" >/dev/null
  fi
  admin -X POST "$url/rest/v1/user_profile" -H 'prefer: resolution=merge-duplicates' \
    -d "$(jq -nc --arg id "$id" --arg f "$3" --arg l "$4" '{id: $id, first_name: $f, last_name: $l}')" >/dev/null
  echo "$id"
}

# A contact of the token's owner, unless one already has that number.
ensure_contact() { # token first last phone
  local has
  has=$(as "$1" "$url/rest/v1/contact_methods?select=id&value=eq.%2B$4" | jq length)
  [ "$has" != 0 ] && return
  as "$1" -X POST "$url/rest/v1/rpc/create_contact_full" -d "$(jq -nc --arg id "$(uuid)" --arg m "$(uuid)" \
    --arg f "$2" --arg l "$3" --arg ph "+$4" \
    '{p_id: $id, p_first_name: $f, p_last_name: $l, p_display_name: null,
      p_methods: [{id: $m, method_type: "phone", value: $ph, label: "Mobil", is_primary: true}]}')" >/dev/null
}

me=$(user_id qa.reviewer@tourenbuddy.test)
[ -n "$me" ] || { echo "✖ qa.reviewer missing: run .review-kit/qa-accounts.sh first" >&2; exit 1; }
me_token=$(token qa.reviewer@tourenbuddy.test)

declare -A id tok
people=(
  "mia:Mia:Muster:41790000211" "noah:Noah:Bergmann:41790000212" "lea:Lea:Gerber:41790000213"
  "tim:Tim:Huber:41790000214" "sara:Sara:Imhof:41790000215" "jonas:Jonas:Keller:41790000216"
  "eva:Eva:Roth:41790000217" "ben:Ben:Frei:41790000218" "luca:Luca:Brunner:41790000219"
)
for p in "${people[@]}"; do
  IFS=: read -r key first last phone <<<"$p"
  id[$key]=$(ensure_user "demo.$key@tourenbuddy.test" "$phone" "$first" "$last")
  tok[$key]=$(token "demo.$key@tourenbuddy.test")
done
ids=$(IFS=,; echo "${id[*]}")

# Start over: nothing between qa.reviewer and the demo accounts.
admin -X DELETE "$url/rest/v1/friendships?or=(and(request_user_id.eq.$me,response_user_id.in.($ids)),and(response_user_id.eq.$me,request_user_id.in.($ids)))" >/dev/null
admin -X DELETE "$url/rest/v1/friend_requests?or=(and(from_user_id.eq.$me,to_user_id.in.($ids)),and(to_user_id.eq.$me,from_user_id.in.($ids)))" >/dev/null
admin -X DELETE "$url/rest/v1/user_blocks?or=(and(blocker_user_id.eq.$me,blocked_user_id.in.($ids)),and(blocked_user_id.eq.$me,blocker_user_id.in.($ids)))" >/dev/null
admin -X DELETE "$url/rest/v1/notifications?recipient_id=eq.$me&actor_id=in.($ids)" >/dev/null

# Your contacts: everyone but Mia, Eva and Luca. Theirs: you, for those who know you.
for p in "${people[@]}"; do
  IFS=: read -r key first last phone <<<"$p"
  case $key in mia | eva | luca) ;; *) ensure_contact "$me_token" "$first" "$last" "$phone" ;; esac
  case $key in mia | noah | tim | lea) ensure_contact "${tok[$key]}" Quinn Reviewer 41790000101 ;; esac
done

send() { as "$1" -X POST "$url/rest/v1/rpc/send_friend_request" -d "{\"p_to_user_id\":\"$2\"}" | jq -r .id; }
block() { as "$1" -X POST "$url/rest/v1/rpc/block_user" -d "{\"target\":\"$2\"}" >/dev/null; }

send "${tok[mia]}" "$me" >/dev/null
send "${tok[noah]}" "$me" >/dev/null
send "$me_token" "${id[lea]}" >/dev/null
request=$(send "$me_token" "${id[tim]}")
as "${tok[tim]}" -X POST "$url/rest/v1/rpc/accept_friend_request" -d "{\"p_request_id\":\"$request\"}" >/dev/null
block "$me_token" "${id[jonas]}"
block "$me_token" "${id[eva]}"
past=$(date -u -d '3 days ago' +%FT%TZ 2>/dev/null || date -u -v-3d +%FT%TZ)
admin -X PATCH "$url/rest/v1/user_blocks?blocker_user_id=eq.$me&blocked_user_id=eq.${id[eva]}" \
  -d "{\"first_blocked_at\":\"$past\",\"last_blocked_at\":\"$past\"}" >/dev/null
block "${tok[ben]}" "$me"

# ── Friends' tours ──────────────────────────────────────────────────────────────────────────────
# Tim's tours as qa.reviewer sees them on the map, in the calendar and in «Meine Touren» → Freunde:
#   «Tim · Niesen Skitour»       you are a partner: marker, calendar entry in 9 days, start, end, a GPX
#                                track, grade, start time, notes; partners: you, Noah, and one without
#                                an account («+1 weitere»)
#   «Tim · Gantrisch Wanderung»  you are a partner, done (completed) last month
#   «Tim · Stockhorn Klettersteig» not a partner: in the Friends list only, no marker, no date
#   «Tim · Gemmi Durchquerung»   a two-day outing, you are a partner on both stages: a chain on the map
# Bea Buddy's (qa.buddy) «Bea · Brienzer Rothorn Trailrun», you a partner, in 5 days.
# Re-running replaces them (same ids).
tour_id() { node -e "const c=require('crypto').createHash('md5').update('demo-tour-'+process.argv[1]).digest('hex');console.log(c.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'\$1-\$2-\$3-\$4-\$5'))" "$1"; }
contact_of() { # token phone → that owner's contact id for the number
  as "$1" "$url/rest/v1/contact_methods?select=contact_id&value=eq.%2B$2" | jq -r '.[0].contact_id'
}
day() { date -u -d "$1" +%F 2>/dev/null || date -u -v"$2" +%F; }

buddy=$(user_id qa.buddy@tourenbuddy.test)
buddy_token=$(token qa.buddy@tourenbuddy.test)
ensure_contact "${tok[tim]}" Sepp Gfeller 41780000999   # no account: Tim's partner nobody can see
ensure_contact "${tok[tim]}" Noah Bergmann 41790000212
quinn_at_tim=$(contact_of "${tok[tim]}" 41790000101)
noah_at_tim=$(contact_of "${tok[tim]}" 41790000212)
sepp_at_tim=$(contact_of "${tok[tim]}" 41780000999)
quinn_at_bea=$(contact_of "$buddy_token" 41790000101)

# Tim's track: Mülenen up the north ridge to the Niesen and back, under Tim's folder.
gpx="${id[tim]}/demo-niesen.gpx"
pts="7.6630,46.6300 7.6600,46.6330 7.6570,46.6360 7.6555,46.6390 7.6540,46.6420 7.6513,46.6457"
trk=$(for p in $pts; do echo "<trkpt lat=\"${p#*,}\" lon=\"${p%,*}\"/>"; done)
back=$(for p in $(echo $pts | tr ' ' '\n' | tac); do echo "<trkpt lat=\"${p#*,}\" lon=\"${p%,*}\"/>"; done)
printf '<?xml version="1.0"?><gpx version="1.1" creator="demo"><trk><name>Niesen</name><trkseg>%s%s</trkseg></trk></gpx>' \
  "$trk" "$back" >/tmp/demo-track.gpx
curl -sf -X POST "$url/storage/v1/object/tour-gpx/$gpx" -H "apikey: $service" -H "authorization: Bearer $service" \
  -H 'x-upsert: true' -H 'content-type: application/gpx+xml' --data-binary @/tmp/demo-track.gpx >/dev/null || gpx=""

tour() { # token key json-overrides
  local t=$1 tid
  tid=$(tour_id "$2")
  admin -X DELETE "$url/rest/v1/tours?id=eq.$tid" >/dev/null
  as "$t" -X POST "$url/rest/v1/rpc/create_tour_full" -d "$(jq -nc --arg id "$tid" --argjson o "$3" '{
    p_id: $id, p_planned_date: null, p_name: null, p_goal: null, p_partner_ids: [], p_tour_type: null,
    p_elevation: null, p_gpx_filepath: null, p_description: null, p_seasons: null, p_start_point: null,
    p_end_point: null, p_equipment: null, p_notes: null, p_start_point_name: null,
    p_start_point_elevation: null, p_end_point_name: null, p_end_point_elevation: null,
    p_visibility: "friends", p_completed: false, p_end_date: null, p_tour_types: [], p_outing: null,
    p_grade: null, p_start_time: null, p_ascent_types: null, p_descent_types: null} + $o')" >/dev/null
}

tour "${tok[tim]}" niesen "$(jq -nc --arg d "$(day '9 days' +9d)" --arg q "$quinn_at_tim" --arg n "$noah_at_tim" \
  --arg s "$sepp_at_tim" --arg g "$gpx" '{p_name: "Tim · Niesen Skitour", p_goal: "POINT(7.6513 46.6457)",
  p_planned_date: $d, p_tour_types: ["skitour"], p_elevation: 2362, p_partner_ids: [$q, $n, $s],
  p_start_point: "POINT(7.6630 46.6300)", p_start_point_name: "Mülenen", p_start_point_elevation: 693,
  p_end_point: "POINT(7.6630 46.6300)", p_end_point_name: "Mülenen", p_end_point_elevation: 693,
  p_gpx_filepath: (if $g == "" then null else $g end), p_grade: "WS", p_start_time: "07:30",
  p_seasons: ["winter", "spring"], p_description: "Klassiker über den Nordgrat, Abfahrt durchs Tal.",
  p_equipment: "LVS, Schaufel, Sonde", p_notes: "Treffpunkt Bahnhof Mülenen"}')"
tour "${tok[tim]}" gantrisch "$(jq -nc --arg d "$(day '20 days ago' -20d)" --arg q "$quinn_at_tim" '{
  p_name: "Tim · Gantrisch Wanderung", p_goal: "POINT(7.4446 46.7084)", p_planned_date: $d,
  p_tour_types: ["hiking"], p_elevation: 2175, p_partner_ids: [$q], p_completed: true,
  p_seasons: ["summer", "autumn"]}')"
tour "${tok[tim]}" stockhorn "$(jq -nc '{p_name: "Tim · Stockhorn Klettersteig", p_goal: "POINT(7.5378 46.6939)",
  p_tour_types: ["climbing"], p_elevation: 2190, p_seasons: ["summer"]}')"
outing=$(tour_id gemmi-outing)
tour "${tok[tim]}" gemmi1 "$(jq -nc --arg d "$(day '16 days' +16d)" --arg q "$quinn_at_tim" --arg o "$outing" '{
  p_name: "Tim · Gemmi Durchquerung", p_goal: "POINT(7.6140 46.3990)", p_planned_date: $d,
  p_tour_types: ["hiking"], p_elevation: 2322, p_partner_ids: [$q],
  p_start_point: "POINT(7.6730 46.4960)", p_start_point_name: "Kandersteg",
  p_outing: {id: $o, name: "Tim · Gemmi Durchquerung", position: 1}}')"
tour "${tok[tim]}" gemmi2 "$(jq -nc --arg d "$(day '17 days' +17d)" --arg q "$quinn_at_tim" --arg o "$outing" '{
  p_name: "Tim · Torrenthorn", p_goal: "POINT(7.6820 46.3720)", p_planned_date: $d,
  p_tour_types: ["hiking"], p_elevation: 2998, p_partner_ids: [$q],
  p_end_point: "POINT(7.6080 46.3790)", p_end_point_name: "Leukerbad",
  p_outing: {id: $o, name: "Tim · Gemmi Durchquerung", position: 2}}')"
if [ -n "$buddy" ] && [ "$quinn_at_bea" != null ]; then
  tour "$buddy_token" rothorn "$(jq -nc --arg d "$(day '5 days' +5d)" --arg q "$quinn_at_bea" '{
    p_name: "Bea · Brienzer Rothorn Trailrun", p_goal: "POINT(8.0470 46.7870)", p_planned_date: $d,
    p_tour_types: ["trailrunning"], p_elevation: 2350, p_partner_ids: [$q], p_seasons: ["summer", "autumn"]}')"
fi

echo "✔ demo friend requests for qa.reviewer: 2 to you (Mia, Noah), 1 from you (Lea), friend Tim,"
echo "  Sara to ask, Jonas and Eva blocked by you, Ben blocking you; import .review-kit/demo-friends.vcf for Luca"
echo "✔ friends' tours: Tim's Niesen (partner, track), Gantrisch (done), Stockhorn (not a partner),"
echo "  Gemmi outing (2 stages); Bea's Brienzer Rothorn"
