#!/usr/bin/env bash
# One command per session on the Mac: the reviewer's device, Worker, Metro, dev build, Appium and the bridge.
#   .review-kit/review-up.sh                      iOS: "TB Reviewer" simulator, bridge :4780 (bridge.env)
#   .review-kit/review-up.sh --build              iOS, and rebuild the dev build (after native changes)
#   .review-kit/review-up.sh --android [--build]  Android: "TB_Reviewer" emulator, bridge :4790 (bridge-android.env)
# Reuses a Worker, Metro or Appium that is already running, so iOS and Android can run side by side
# from two terminals. Ctrl-C stops only what this script started: stop the terminal that started
# Metro and Appium last. An emulator this script booted shuts down with it.
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd)
repo=$(dirname "$kit")
platform=ios
build=
for a in "$@"; do
  case $a in
    --android) platform=android ;;
    --build) build=1 ;;
    *) echo "usage: $0 [--android] [--build]" >&2; exit 64 ;;
  esac
done
if [ "$platform" = ios ]; then env_file=$kit/bridge.env setup=setup-mac.sh; else env_file=$kit/bridge-android.env setup=setup-android.sh; fi
[ -f "$env_file" ] || { echo "✖ no $env_file: run .review-kit/$setup first" >&2; exit 1; }
val() { grep "^$1=" "$env_file" | cut -d= -f2- || true; }

started=()
trap 'for p in "${started[@]}"; do kill "$p" 2>/dev/null || true; done' EXIT
# wait_for <url> <seconds> <log>: poll until the URL answers.
wait_for() {
  for _ in $(seq "$2"); do
    curl -s "$1" | grep -q . && return
    sleep 1
  done
  echo "✖ $1 not up after $2 s; see $3" >&2
  exit 1
}

if [ "$platform" = ios ]; then
  UDID=$(val UDID)
  BUNDLE_ID=$(val BUNDLE_ID)
  echo '› Simulator "TB Reviewer"'
  xcrun simctl bootstatus "$UDID" -b >/dev/null
else
  SERIAL=$(val SERIAL)
  AVD=$(val AVD)
  PACKAGE=$(val PACKAGE)
  # Appium's Android driver needs both, so the Appium this script may start inherits them from here.
  [ -n "${ANDROID_HOME:-}" ] && [ -x "${JAVA_HOME:-}/bin/java" ] ||
    { echo '✖ ANDROID_HOME and JAVA_HOME must be set in this shell: README, "One-time setup: Android"' >&2; exit 1; }
  echo "› Emulator \"$AVD\" ($SERIAL)"
  if [ "$(adb -s "$SERIAL" get-state 2>/dev/null)" = device ]; then
    echo '  already running, reusing it'
  else
    emulator -avd "$AVD" -port "${SERIAL#emulator-}" -no-boot-anim </dev/null >"$kit/emulator.log" 2>&1 &
    started+=($!)
  fi
  booted() { [ "$(adb -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; }
  for _ in $(seq 180); do booted && break; sleep 1; done
  booted || { echo "✖ $SERIAL not booted after 180 s; see $kit/emulator.log" >&2; exit 1; }
  # The emulator's localhost is the emulator: forward Metro, Supabase and the Worker to the Mac.
  # Lost whenever the emulator restarts, so on every run.
  for port in 8081 54321 8787; do adb -s "$SERIAL" reverse "tcp:$port" "tcp:$port" >/dev/null; done
fi

# The Worker (this repo's services/email-hook, since move-backend) for account deletion and
# calendar sync, on the LOCAL stack only: its own env file (the local demo service key, public as
# in qa-accounts.sh) stands in for .dev.vars, which wrangler then doesn't read (it would win over
# --var). Email, push and moderation stay off, their secrets unset. Its own npm package: a fresh
# checkout or worktree installs it here, on the Mac.
echo '› Worker'
worker=http://127.0.0.1:8787
worker_dir="$repo/services/email-hook"
if [ "$(curl -s -o /dev/null -w '%{http_code}' "$worker")" != 000 ]; then
  echo '  already running, reusing it'
elif [ -f "$worker_dir/wrangler.toml" ]; then
  if [ ! -d "$worker_dir/node_modules" ]; then
    echo '  installing its dependencies (once per checkout)'
    (cd "$worker_dir" && npm ci --no-audit --no-fund >"$kit/worker.log" 2>&1) ||
      { echo "✖ npm ci for the Worker failed; see $kit/worker.log" >&2; exit 1; }
  fi
  printf 'SUPABASE_URL=http://127.0.0.1:54321\nSUPABASE_SERVICE_ROLE_KEY=%s\n' \
    "$(grep '^service=' "$kit/qa-accounts.sh" | cut -d= -f2)" >"$kit/worker.env"
  # wrangler's own entry, not node_modules/.bin (copies there once looked in the wrong folder).
  (cd "$worker_dir" && exec node node_modules/wrangler/bin/wrangler.js dev --ip 127.0.0.1 --port 8787 \
    --env-file "$kit/worker.env" </dev/null >"$kit/worker.log" 2>&1) &
  started+=($!)
  for _ in $(seq 90); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$worker")" != 000 ] && break
    sleep 1
  done
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$worker")" != 000 ] || { echo "✖ Worker not up; see $kit/worker.log" >&2; exit 1; }
else
  echo "  no $worker_dir: account deletion and calendar sync stay unavailable"
  worker= # Metro then keeps .env.local's hook URL instead of pointing at a Worker that isn't there
fi

echo '› Metro'
if curl -s localhost:8081/status | grep -q running; then
  echo '  already running, reusing it (stop it first if it was started without the Worker)'
else
  # .env.local may leave the Worker out; a variable set here wins over the file, so only with one.
  (cd "$repo" && { [ -z "$worker" ] || export EXPO_PUBLIC_NOTIFY_HOOK_URL=${EXPO_PUBLIC_NOTIFY_HOOK_URL:-$worker}; } &&
    exec node_modules/.bin/expo start </dev/null >"$kit/metro.log" 2>&1) &
  started+=($!)
  wait_for localhost:8081/status 120 "$kit/metro.log"
fi

if [ "$platform" = ios ]; then
  if [ -n "$build" ] || ! xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" >/dev/null 2>&1; then
    echo '› Dev build (a few minutes)'
    (cd "$repo" && npx expo run:ios --device "$UDID" --no-bundler)
  fi
elif [ -n "$build" ] || ! adb -s "$SERIAL" shell pm path "$PACKAGE" 2>/dev/null | grep -q package:; then
  echo '› Dev build (a few minutes; the first one generates android/)'
  (cd "$repo" && npx expo run:android --device "$AVD" --no-bundler)
fi

echo '› Appium'
if curl -s 127.0.0.1:4723/status | grep -q .; then
  echo '  already running, reusing it'
else
  appium --address 127.0.0.1 --port 4723 --log-level info >"$kit/appium.log" 2>&1 &
  started+=($!)
  wait_for 127.0.0.1:4723/status 60 "$kit/appium.log"
fi

echo "› Bridge ($platform): ready for reviews. Leave this open; Ctrl-C stops everything this script started."
cd "$kit"
node --env-file="$env_file" bridge.mjs
