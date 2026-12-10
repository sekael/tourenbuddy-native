#!/usr/bin/env bash
# Two qa.reviewer tours on one spot (Niederhorn), for the stack list and the «+N» chip. Re-runnable.
set -euo pipefail
url=http://host.docker.internal:54321
anon=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWJYOs4cRxDaj0-tk
tok=$(curl -sf -X POST "$url/auth/v1/token?grant_type=password" -H "apikey: $anon" -H 'content-type: application/json' \
  -d '{"email":"qa.reviewer@tourenbuddy.test","password":"Qa-Review-2026!"}' | jq -r .access_token)
as() { curl -sf -H "apikey: $anon" -H "authorization: Bearer $tok" -H 'content-type: application/json' "$@"; }
mk() { # id name type
  as -X DELETE "$url/rest/v1/tours?id=eq.$1" >/dev/null || true
  as -X POST "$url/rest/v1/rpc/create_tour_full" -d "$(jq -nc --arg id "$1" --arg n "$2" --arg t "$3" '{
    p_id: $id, p_planned_date: null, p_name: $n, p_goal: "POINT(7.7810 46.7110)", p_partner_ids: [],
    p_tour_type: null, p_elevation: 1950, p_gpx_filepath: null, p_description: null, p_seasons: null,
    p_start_point: null, p_end_point: null, p_equipment: null, p_notes: null, p_start_point_name: null,
    p_start_point_elevation: null, p_end_point_name: null, p_end_point_elevation: null,
    p_visibility: "friends", p_completed: false, p_end_date: null, p_tour_types: [$t], p_outing: null,
    p_grade: null, p_start_time: null, p_ascent_types: null, p_descent_types: null}')" >/dev/null
}
mk 5a5a0000-0000-4000-8000-000000000001 "QA Stapel Niederhorn Wanderung" hiking
mk 5a5a0000-0000-4000-8000-000000000002 "QA Stapel Niederhorn Trailrun" trailrunning
echo ok
