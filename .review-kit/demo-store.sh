#!/usr/bin/env bash
# App Store screenshot data, on the LOCAL Supabase only: the account store.demo@tourenbuddy.test
# («Nina Ammann») with four friends, two contacts without an account, and winter tours around Davos
# whose tracks are real swisstopo ski routes (tourenbuddy-data). Dates count from today, so the
# calendar's current month is full. Safe to re-run: it replaces its own tours (same ids).
#   .review-kit/demo-store.sh                                         (from the container)
#   SUPABASE_URL=http://127.0.0.1:54321 .review-kit/demo-store.sh     (on the Mac)
# Then sign in on the simulator with store.demo@tourenbuddy.test / Qa-Review-2026!.
set -euo pipefail
url=${SUPABASE_URL:-http://host.docker.internal:54321}
case $url in
  http://127.0.0.1:* | http://localhost:* | http://host.docker.internal:*) ;;
  *) echo "Refusing non-local Supabase URL: $url" >&2; exit 1 ;;
esac
service=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
anon=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWJYOs4cRxDaj0-tk
pw='Qa-Review-2026!'
data=https://tourenbuddy-data.pages.dev/ski-routes/$(curl -sf https://tourenbuddy-data.pages.dev/ski-routes.json | jq -r .version)

admin() { curl -sf -H "apikey: $service" -H "authorization: Bearer $service" -H 'content-type: application/json' "$@"; }
token() {
  curl -sf -X POST "$url/auth/v1/token?grant_type=password" -H "apikey: $anon" -H 'content-type: application/json' \
    -d "$(jq -nc --arg e "$1" --arg p "$pw" '{email: $e, password: $p}')" | jq -r .access_token
}
as() { local t=$1; shift; curl -sf -H "apikey: $anon" -H "authorization: Bearer $t" -H 'content-type: application/json' "$@"; }
uuid() { node -p 'crypto.randomUUID()'; }
user_id() { admin "$url/auth/v1/admin/users?per_page=1000" | jq -r --arg e "$1" '.users[] | select(.email == $e) | .id'; }
day() { date -u -d "$1" +%F 2>/dev/null || date -u -v"$2" +%F; }

ensure_user() { # email phone first last → id (confirmed phone, profile name, terms accepted, no onboarding)
  local id t v
  id=$(user_id "$1")
  if [ -z "$id" ]; then
    id=$(admin -X POST "$url/auth/v1/admin/users" -d "$(jq -nc --arg e "$1" --arg p "$pw" --arg ph "$2" \
      '{email: $e, password: $p, email_confirm: true, phone: $ph, phone_confirm: true}')" | jq -r .id)
  fi
  [ -n "$(token "$1" || true)" ] ||
    admin -X PUT "$url/auth/v1/admin/users/$id" -d "$(jq -nc --arg p "$pw" '{password: $p}')" >/dev/null
  admin -X POST "$url/rest/v1/user_profile" -H 'prefer: resolution=merge-duplicates' \
    -d "$(jq -nc --arg id "$id" --arg f "$3" --arg l "$4" \
      '{id: $id, first_name: $f, last_name: $l, onboarding_tour_show_at_sign_in: false}')" >/dev/null
  t=$(token "$1")
  # The app asks for the terms it carries, so accept those, not the server's minimum.
  v=$(sed -n "s/^export const TERMS_VERSION = '\(.*\)';/\1/p" "$(dirname "$0")/../src/features/terms/domain/terms.ts")
  as "$t" -X POST "$url/rest/v1/rpc/accept_terms" -d "$(jq -nc --arg v "$v" '{p_version: $v}')" >/dev/null || true
  echo "$id"
}

ensure_contact() { # token first last phone → contact id
  local id
  id=$(as "$1" "$url/rest/v1/contact_methods?select=contact_id&value=eq.%2B$4" | jq -r '.[0].contact_id // empty')
  if [ -z "$id" ]; then
    id=$(uuid)
    as "$1" -X POST "$url/rest/v1/rpc/create_contact_full" -d "$(jq -nc --arg id "$id" --arg m "$(uuid)" \
      --arg f "$2" --arg l "$3" --arg ph "+$4" \
      '{p_id: $id, p_first_name: $f, p_last_name: $l, p_display_name: null,
        p_methods: [{id: $m, method_type: "phone", value: $ph, label: "Mobil", is_primary: true}]}')" >/dev/null
  fi
  echo "$id"
}

me=$(ensure_user store.demo@tourenbuddy.test 41790000501 Nina Ammann)
me_token=$(token store.demo@tourenbuddy.test)

declare -A id tok at_me
friends=("marco:Marco:Caflisch:41790000502" "sophie:Sophie:Wenger:41790000503"
  "lukas:Lukas:Zurbriggen:41790000504" "anja:Anja:Meier:41790000505")
for p in "${friends[@]}"; do
  IFS=: read -r key first last phone <<<"$p"
  id[$key]=$(ensure_user "store.$key@tourenbuddy.test" "$phone" "$first" "$last")
  tok[$key]=$(token "store.$key@tourenbuddy.test")
  at_me[$key]=$(ensure_contact "$me_token" "$first" "$last" "$phone")
  ensure_contact "${tok[$key]}" Nina Ammann 41790000501 >/dev/null
  admin -X DELETE "$url/rest/v1/friendships?or=(and(request_user_id.eq.$me,response_user_id.eq.${id[$key]}),and(response_user_id.eq.$me,request_user_id.eq.${id[$key]}))" >/dev/null
  admin -X DELETE "$url/rest/v1/friend_requests?or=(and(from_user_id.eq.$me,to_user_id.eq.${id[$key]}),and(to_user_id.eq.$me,from_user_id.eq.${id[$key]}))" >/dev/null
  req=$(as "$me_token" -X POST "$url/rest/v1/rpc/send_friend_request" -d "{\"p_to_user_id\":\"${id[$key]}\"}" | jq -r .id)
  as "${tok[$key]}" -X POST "$url/rest/v1/rpc/accept_friend_request" -d "{\"p_request_id\":\"$req\"}" >/dev/null
done
reto=$(ensure_contact "$me_token" Reto Schmid 41790000506)
ensure_contact "$me_token" Claudia Brunold 41790000507 >/dev/null
nina_at_marco=$(ensure_contact "${tok[marco]}" Nina Ammann 41790000501)

# Free days (days from today), shown in the calendar's day view.
free() { # user-id offsets…
  local u=$1; shift
  for o in "$@"; do
    admin -X POST "$url/rest/v1/user_availability" -H 'prefer: resolution=ignore-duplicates' \
      -d "{\"user_id\":\"$u\",\"date\":\"$(day "$o days" +"$o"d)\"}" >/dev/null
  done
}
free "$me" 6 7 13 14
free "${id[marco]}" 6 7 8
free "${id[sophie]}" 4 7 14
free "${id[lukas]}" 7 13 14 21
free "${id[anja]}" 7 11 14

# tour <owner-key> <key> <sac route id|-> <json overrides>: goal and start from the route's ends, its
# line uploaded as the tour's GPX track.
tour() {
  local owner=$1 key=$2 route=$3 t uid tid geo gpx=null extra='{}'
  if [ "$owner" = me ]; then t=$me_token uid=$me; else t=${tok[$owner]} uid=${id[$owner]}; fi
  tid=$(node -e "const c=require('crypto').createHash('md5').update('store-tour-'+process.argv[1]).digest('hex');console.log(c.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'\$1-\$2-\$3-\$4-\$5'))" "$key")
  if [ "$route" != - ]; then
    geo=$(curl -sf "$data/routes/$route.json")
    jq -r '"<?xml version=\"1.0\"?><gpx version=\"1.1\" creator=\"swisstopo\"><trk><name>\(.properties.target_name)</name><trkseg>"
      + ([.geometry.coordinates[][] | "<trkpt lat=\"\(.[1])\" lon=\"\(.[0])\"/>"] | join(""))
      + "</trkseg></trk></gpx>"' <<<"$geo" >"${TMPDIR:-/tmp}/store-$key.gpx"
    curl -sf -X POST "$url/storage/v1/object/tour-gpx/$uid/store-$key.gpx" -H "apikey: $service" \
      -H "authorization: Bearer $service" -H 'x-upsert: true' -H 'content-type: application/gpx+xml' \
      --data-binary @"${TMPDIR:-/tmp}/store-$key.gpx" >/dev/null && gpx="\"$uid/store-$key.gpx\""
    extra=$(jq -c --argjson g "$gpx" '.geometry.coordinates as $c | ($c[0][0]) as $s | ($c[-1][-1]) as $e | {
      p_goal: "POINT(\($e[0]) \($e[1]))", p_start_point: "POINT(\($s[0]) \($s[1]))",
      p_elevation: .properties.target_altitude, p_grade: .properties.difficulty_de, p_gpx_filepath: $g}' <<<"$geo")
  fi
  admin -X DELETE "$url/rest/v1/tours?id=eq.$tid" >/dev/null
  as "$t" -X POST "$url/rest/v1/rpc/create_tour_full" -d "$(jq -nc --arg id "$tid" --argjson x "$extra" --argjson o "$4" '{
    p_id: $id, p_planned_date: null, p_name: null, p_goal: null, p_partner_ids: [], p_tour_type: null,
    p_elevation: null, p_gpx_filepath: null, p_description: null, p_seasons: ["winter"], p_start_point: null,
    p_end_point: null, p_equipment: null, p_notes: null, p_start_point_name: null,
    p_start_point_elevation: null, p_end_point_name: null, p_end_point_elevation: null,
    p_visibility: "friends", p_completed: false, p_end_date: null, p_tour_types: ["skitour"], p_outing: null,
    p_grade: null, p_start_time: null, p_ascent_types: null, p_descent_types: null} + $x + $o')" >/dev/null
}

m=${at_me[marco]} s=${at_me[sophie]} l=${at_me[lukas]} a=${at_me[anja]}
tour me gfroren 2459 "$(jq -nc --arg d "$(day '7 days' +7d)" --arg m "$m" --arg s "$s" --arg r "$reto" '{
  p_name: "Gfroren Horn", p_planned_date: $d, p_partner_ids: [$m, $s, $r], p_start_time: "07:30",
  p_start_point_name: "Sertig Dörfli", p_start_point_elevation: 1861,
  p_end_point: "POINT(9.84812 46.725811)", p_end_point_name: "Sertig Dörfli", p_end_point_elevation: 1861,
  p_description: "Genusstour im Sertig, Abfahrt je nach Verhältnissen über die Aufstiegsroute.",
  p_equipment: "LVS, Schaufel, Sonde, Harscheisen", p_notes: "Treffpunkt 7:15 Postauto-Endstation Sertig Dörfli"}')"
tour me wisshorn 41567 "$(jq -nc --arg d "$(day '14 days' +14d)" --arg l "$l" --arg a "$a" '{
  p_name: "Flüela Wisshorn", p_planned_date: $d, p_partner_ids: [$l, $a], p_start_time: "07:00",
  p_start_point_name: "Tschuggen", p_start_point_elevation: 1938, p_equipment: "LVS, Schaufel, Sonde, Pickel"}')"
tour me jorihorn 5273 "$(jq -nc --arg d "$(day '4 days' +4d)" --arg s "$s" '{
  p_name: "Jörihorn", p_planned_date: $d, p_partner_ids: [$s], p_start_time: "09:00",
  p_start_point_name: "Tschuggen", p_start_point_elevation: 1938}')"
tour me chorbsch 2476 "$(jq -nc --arg d "$(day '21 days' +21d)" --arg m "$m" --arg l "$l" '{
  p_name: "Chörbsch Horn", p_planned_date: $d, p_partner_ids: [$m, $l],
  p_start_point_name: "Frauenkirch", p_start_point_elevation: 1505}')"
tour me schwarzhorn 40088 "$(jq -nc --arg d "$(day '28 days' +28d)" --arg a "$a" '{
  p_name: "Schwarzhorn", p_planned_date: $d, p_partner_ids: [$a], p_tour_types: ["skitour", "ski-mountaineering"],
  p_start_point_name: "Tschuggen", p_start_point_elevation: 1938}')"
tour me chuealphorn 32685 "$(jq -nc --arg d "$(day '18 days' +18d)" --arg m "$m" --arg s "$s" '{
  p_name: "Chüealphorn", p_planned_date: $d, p_partner_ids: [$m, $s],
  p_start_point_name: "Sand (Sertig)", p_start_point_elevation: 1880}')"
tour me buelenhorn 32691 "$(jq -nc --arg d "$(day '6 days ago' -6d)" --arg l "$l" '{
  p_name: "Büelenhorn", p_planned_date: $d, p_partner_ids: [$l], p_completed: true,
  p_start_point_name: "Duchli", p_start_point_elevation: 1640}')"
tour me chrachenhorn 6159 '{"p_name": "Chrachenhorn", "p_start_point_name": "Monstein"}'
tour me rinerhorn - "$(jq -nc --arg d "$(day '11 days' +11d)" --arg a "$a" '{
  p_name: "Schneeschuhtour Rinerhorn", p_planned_date: $d, p_partner_ids: [$a], p_tour_types: ["hiking"],
  p_goal: "POINT(9.8105 46.7442)", p_elevation: 2528}')"
tour marco sentisch 2464 "$(jq -nc --arg d "$(day '8 days' +8d)" --arg n "$nina_at_marco" '{
  p_name: "Sentisch Horn", p_planned_date: $d, p_partner_ids: [$n], p_start_point_name: "Tschuggen"}')"
tour sophie mederger 4661 "$(jq -nc --arg d "$(day '15 days' +15d)" '{
  p_name: "Mederger Flue", p_planned_date: $d, p_start_point_name: "Frauenkirch"}')"
tour lukas ducan 32430 "$(jq -nc --arg d "$(day '25 days' +25d)" '{
  p_name: "Ducan Gletscher", p_planned_date: $d, p_start_point_name: "Sand (Sertig)"}')"

admin -X DELETE "$url/rest/v1/notifications?recipient_id=eq.$me" >/dev/null
echo "✔ store.demo@tourenbuddy.test («Nina Ammann»): friends Marco, Sophie, Lukas, Anja; 9 tours near Davos"
