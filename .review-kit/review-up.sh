#!/usr/bin/env bash
# One command per session on the Mac: the reviewer's device, Worker, Metro, dev build, Appium and the bridge.
#   .review-kit/review-up.sh                      iOS: "TB Reviewer" simulator, bridge :4780 (bridge.env)
#   .review-kit/review-up.sh --build              iOS, and rebuild the dev build (after native changes)
#   .review-kit/review-up.sh --android [--build]  Android: "TB_Reviewer" emulator, bridge :4790 (bridge-android.env)
# Reuses a Worker, Metro or Appium that is already running, so iOS and Android can run side by side
# from two terminals. Ctrl-C stops only what this script started: stop the terminal that started
# Metro and Appium last. An emulator this script booted shuts down with it.
# One status line per part; every wait shows a live counter and has a time limit. Anything that
# fails stops the script and says what failed, with the end of its log. Written for macOS's bash 3.2.
set -Eeuo pipefail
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

# ---------- output: one line per part, progress you can see, failures you can't miss ----------
if [ -t 1 ]; then
  red=$'\033[1;31m' yellow=$'\033[33m' green=$'\033[32m' dim=$'\033[2m' bold=$'\033[1m' off=$'\033[0m'
  clear=$'\r\033[K'
else
  red= yellow= green= dim= bold= off= clear=
fi
# A path as you'd type it: relative to this checkout, else from ~.
short() {
  local p=${1#"$repo"/}
  case $p in "$HOME"/*) p="~${p#"$HOME"}" ;; esac
  echo "$p"
}
part=                                                     # the part being set up, e.g. "Metro"
# line <mark> <text>: the part's status line, replacing its counter.
line() { printf '%s  %s %-10s %s\n' "$clear" "$1" "$part" "$2"; }
ok() { line "${green}✓${off}" "$1"; }
warn() { line "$yellow!$off" "$yellow$1$off"; }
# fail <message> [log]: say what failed, show the end of its log, stop (the EXIT trap cleans up).
fail() {
  line "${red}✖${off}" "$red$1$off" >&2
  if [ -n "${2:-}" ] && [ -s "$2" ]; then
    echo "    end of $(short "$2"):" >&2
    tail -n 20 "$2" | sed 's/^/    │ /' >&2
  fi
  exit 1
}
# Any command that fails unexpectedly, anywhere: never a silent exit.
trap 'fail "unexpected failure at line $LINENO: $BASH_COMMAND"' ERR
trap 'printf "%s\nStopped (Ctrl-C).\n" "$clear"; exit 130' INT
# tick <what> <seconds>: a live counter in a terminal, a line every 15 s when the output is a file.
tick() {
  if [ -n "$clear" ]; then printf '%s  %s⋯%s %-10s %s… %d s' "$clear" "$dim" "$off" "$part" "$1" "$2"
  elif [ $(($2 % 15)) -eq 0 ]; then printf '  ⋯ %-10s %s… %d s\n' "$part" "$1" "$2"; fi
}

# What this script started, stopped on exit (strings, not arrays: bash 3.2 and `set -u`).
started=
names=
track() { started="$started $1"; names="${names:+$names, }$2"; }
stop_started() {
  [ -n "$started" ] || return 0
  printf '%sStopping %s.\n' "$clear" "$names"
  for p in $started; do kill "$p" 2>/dev/null || true; done
}
trap stop_started EXIT

# run_for <seconds> <cmd...>: the command, killed if it takes longer (macOS has no `timeout`).
# adb can hang on a device that is half up. Perl starts it and kills it on time, then exits 124,
# like `timeout`: a killer job in the background, or the command dying of the alarm itself, would
# have bash report it ("Terminated: 15", "Alarm clock") in the middle of the output.
run_for() {
  perl -e '$SIG{ALRM} = sub { kill "TERM", $pid; exit 124 }; alarm shift; $pid = fork // die "fork: $!\n";
    $pid or exec @ARGV or die "$ARGV[0]: $!\n"; waitpid $pid, 0; exit($? & 127 ? 128 + ($? & 127) : $? >> 8)' "$@"
}
# wait_until <limit> <what> <log> <pid|-> <check...>: poll the check every second with a counter;
# sets `took`. Fails when the limit passes, or at once when the process started for it has exited.
wait_until() {
  local limit=$1 what=$2 log=$3 pid=$4 t0=$SECONDS
  shift 4
  took=0
  until "$@"; do
    [ "$pid" = - ] || kill -0 "$pid" 2>/dev/null || fail "$what: the process exited" "$log"
    [ "$took" -lt "$limit" ] || fail "$what: still not up after $limit s" "$log"
    tick "$what" "$took"
    sleep 1
    took=$((SECONDS - t0)) # seconds, not rounds: a check can hang for its own time limit
  done
}
# run_step <limit> <what> <log> <cmd...>: run a quiet command with a counter; fail with its log.
run_step() {
  local limit=$1 what=$2 log=$3 pid t0=$SECONDS
  shift 3
  "$@" >"$log" 2>&1 &
  pid=$!
  took=0
  while kill -0 "$pid" 2>/dev/null; do
    [ "$took" -lt "$limit" ] || { kill "$pid" 2>/dev/null || true; fail "$what: still not done after $limit s" "$log"; }
    tick "$what" "$took"
    sleep 1
    took=$((SECONDS - t0))
  done
  wait "$pid" || fail "$what failed" "$log"
}
answers() { [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' "$1" || true)" != 000 ]; }

part=Bridge
if [ "$platform" = ios ]; then env_file=$kit/bridge.env setup=setup-mac.sh; else env_file=$kit/bridge-android.env setup=setup-android.sh; fi
[ -f "$env_file" ] || fail "no $(short "$env_file"): run .review-kit/$setup first"
val() { grep "^$1=" "$env_file" | cut -d= -f2- || true; }
port=$(val PORT)
[ -n "$port" ] || if [ "$platform" = ios ]; then port=4780; else port=4790; fi
printf '%sReview setup for %s%s %s(%s)%s\n\n' "$bold" "$platform" "$off" "$dim" "$(short "$repo")" "$off"
# A second bridge on the same port would only fail at the very end, after minutes of waiting.
answers "http://127.0.0.1:$port/" &&
  fail "port $port already answers: a review-up.sh for $platform is running (in this or another checkout). Stop it first."

if [ "$platform" = ios ]; then
  UDID=$(val UDID)
  BUNDLE_ID=$(val BUNDLE_ID)
  part=Simulator
  run_step 300 'booting "TB Reviewer"' "$kit/simulator.log" xcrun simctl bootstatus "$UDID" -b
  ok "\"TB Reviewer\" booted ($took s)"
else
  SERIAL=$(val SERIAL)
  AVD=$(val AVD)
  PACKAGE=$(val PACKAGE)
  part=Emulator
  # Appium's Android driver needs both, so the Appium this script may start inherits them from here.
  [ -n "${ANDROID_HOME:-}" ] && [ -x "${JAVA_HOME:-}/bin/java" ] ||
    fail 'ANDROID_HOME and JAVA_HOME must be set in this shell: README, "One-time setup: Android"'
  for t in adb emulator; do
    command -v "$t" >/dev/null || fail "$t is not on PATH: README, \"One-time setup: Android\""
  done
  emu=-
  how=reused
  if [ "$(run_for 15 adb -s "$SERIAL" get-state 2>/dev/null || true)" != device ]; then
    # Started elsewhere (Android Studio's Device Manager), it runs under another serial, and a
    # second copy of the same emulator refuses to start.
    for s in $(run_for 15 adb devices 2>/dev/null | awk '/^emulator-/ {print $1}' || true); do
      name=$(run_for 5 adb -s "$s" emu avd name 2>/dev/null | head -1 | tr -d '\r' || true)
      [ "$name" != "$AVD" ] || fail "$AVD already runs as $s (started from Android Studio?). Close it; this script starts it as $SERIAL."
    done
    emulator -avd "$AVD" -port "${SERIAL#emulator-}" -no-boot-anim </dev/null >"$kit/emulator.log" 2>&1 &
    emu=$!
    track "$emu" emulator
    how=booted
  fi
  booted() { [ "$(run_for 5 adb -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" = 1 ]; }
  wait_until 300 "booting $AVD (its window opens on its own)" "$kit/emulator.log" "$emu" booted
  # The emulator's localhost is the emulator: forward Metro, Supabase and the Worker to the Mac.
  # Lost whenever the emulator restarts, so on every run.
  for p in 8081 54321 8787; do
    run_for 15 adb -s "$SERIAL" reverse "tcp:$p" "tcp:$p" >/dev/null ||
      fail "adb reverse tcp:$p failed: is $SERIAL responding? (adb devices)"
  done
  if [ "$how" = booted ]; then ok "$AVD booted as $SERIAL ($took s), ports 8081, 54321, 8787 forwarded"
  else ok "$AVD running as $SERIAL, reused; ports 8081, 54321, 8787 forwarded"; fi
fi

# The Worker (this repo's services/email-hook, since move-backend) for account deletion and
# calendar sync, on the LOCAL stack only: its own env file (the local demo service key, public as
# in qa-accounts.sh) stands in for .dev.vars, which wrangler then doesn't read (it would win over
# --var). Email, SMS and moderation stay off, their supplier keys unset; Android push is on with the
# Firebase service account in fcm-service-account.json (gitignored): the Worker sends through FCM,
# and the local database hands it every new inbox row. The hooks' secrets are fixed test values
# (public, as the demo keys), so the routes check their caller as in production: a review sees an
# unsigned or wrongly signed request refused (#100), and a signed one still sends nothing. Its own
# npm package: a fresh checkout or worktree installs it here, on the Mac.
part=Worker
worker=http://127.0.0.1:8787
worker_dir="$repo/services/email-hook"
push_secret=local-review-push # local stack only, as the demo keys
# Built here, not written out: the finished value has the shape of a Stripe webhook secret, which
# secret scanners report. Local stack only.
hook_secret="v1,whsec_$(printf %s local-review-hook-secret | base64)"
worker_install() { cd "$worker_dir" && npm ci --no-audit --no-fund; }
# wrangler's own entry, not node_modules/.bin (copies there once looked in the wrong folder).
worker_run() {
  cd "$worker_dir" &&
    exec node node_modules/wrangler/bin/wrangler.js dev --ip 127.0.0.1 --port 8787 --env-file "$kit/worker.env" </dev/null
}
if answers "$worker"; then
  ok 'running on :8787, reused'
elif [ -f "$worker_dir/wrangler.toml" ]; then
  [ -d "$worker_dir/node_modules" ] ||
    run_step 300 'installing its dependencies (once per checkout)' "$kit/worker.log" worker_install
  printf 'SUPABASE_URL=http://127.0.0.1:54321\nSUPABASE_SERVICE_ROLE_KEY=%s\n' \
    "$(grep '^service=' "$kit/qa-accounts.sh" | cut -d= -f2)" >"$kit/worker.env"
  printf 'NOTIFY_WEBHOOK_SECRET=%s\nSEND_EMAIL_HOOK_SECRET=%s\nSEND_SMS_HOOK_SECRET=%s\n' \
    "$push_secret" "$hook_secret" "$hook_secret" >>"$kit/worker.env"
  # One line, single-quoted: the key's \n escapes stay for JSON.parse.
  [ ! -f "$kit/fcm-service-account.json" ] ||
    printf "FCM_SERVICE_ACCOUNT='%s'\n" \
      "$(node -e 'process.stdout.write(JSON.stringify(require(process.argv[1])))' "$kit/fcm-service-account.json")" \
      >>"$kit/worker.env"
  worker_run >"$kit/worker.log" 2>&1 &
  pid=$!
  track "$pid" Worker
  wait_until 90 'starting' "$kit/worker.log" "$pid" answers "$worker"
  ok "started on :8787 ($took s)"
else
  warn "no $(short "$worker_dir"): account deletion and calendar sync stay unavailable"
  worker= # Metro then keeps .env.local's hook URL instead of pointing at a Worker that isn't there
fi

# The app can't sign in without it, and every review round would end BLOCKED.
part=Supabase
if answers http://127.0.0.1:54321/auth/v1/health; then
  ok 'running on :54321'
  project=$(sed -n 's/^project_id = "\(.*\)"/\1/p' "$repo/supabase/config.toml")
  # Sign-in codes: the stack mounts the mail template from the folder `supabase start` ran in. Once
  # that folder is gone (a merged branch's worktree), the mail carries a link and no code (#100).
  if docker exec "supabase_kong_$project" true 2>/dev/null &&
    ! docker exec "supabase_kong_$project" test -s /home/kong/templates/email/magic_link.html; then
    warn 'sign-in mails carry no code: run `supabase stop && supabase start` in a checkout you keep'
  fi
  # Push: the dispatch trigger posts each new inbox row to the Worker named in the local Vault.
  if [ -n "$worker" ] && [ -f "$kit/fcm-service-account.json" ]; then
    db="supabase_db_$project"
    if docker exec "$db" psql -U postgres -qAt -v ON_ERROR_STOP=1 -c "
      delete from vault.secrets where name in ('notify_hook_url', 'notify_webhook_secret');
      select vault.create_secret('http://host.docker.internal:8787', 'notify_hook_url');
      select vault.create_secret('$push_secret', 'notify_webhook_secret');" >/dev/null; then
      ok 'Android push on: the local database notifies the Worker, which sends through FCM'
    else warn "push stays off: couldn't write the local Vault (docker exec $db)"; fi
  fi
else warn 'not running on :54321: run `supabase start` (then .review-kit/qa-accounts.sh after a reset)'; fi

part=Metro
metro_up() { curl -s -m 2 localhost:8081/status 2>/dev/null | grep -q running; }
# .env.local may leave the Worker out; a variable set here wins over the file, so only with one.
metro_run() {
  cd "$repo" && { [ -z "$worker" ] || export EXPO_PUBLIC_NOTIFY_HOOK_URL=${EXPO_PUBLIC_NOTIFY_HOOK_URL:-$worker}; } &&
    exec node_modules/.bin/expo start </dev/null
}
if metro_up; then
  # A Metro started from another checkout would serve that checkout's code to the reviewer.
  root=$(curl -s -m 5 -H "expo-platform: $platform" -H 'accept: application/expo+json' localhost:8081/ 2>/dev/null |
    grep -o '"projectRoot":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
  [ -z "$root" ] || [ "$root" = "$(cd "$repo" && pwd -P)" ] ||
    fail "the Metro on :8081 serves $(short "$root"), not this checkout: stop it, then run this again"
  ok 'running on :8081 for this checkout, reused (restart it if it was started without the Worker)'
else
  metro_run >"$kit/metro.log" 2>&1 &
  pid=$!
  track "$pid" Metro
  wait_until 120 'starting' "$kit/metro.log" "$pid" metro_up
  ok "started on :8081 ($took s)"
fi

part='Dev build'
if [ "$platform" = ios ]; then
  if [ -n "$build" ] || ! xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" >/dev/null 2>&1; then
    line "${dim}⋯${off}" 'building and installing: a few minutes, Xcode’s output follows'
    t0=$SECONDS
    # `expo run` keeps an existing ios/ as is: prebuild first, or an app config change never lands.
    (cd "$repo" && npx expo prebuild --platform ios --no-install && npx expo run:ios --device "$UDID" --no-bundler) ||
      fail 'the build failed: the error is in the output above'
    ok "built and installed ($((SECONDS - t0)) s)"
  else
    ok 'installed (--build rebuilds it after native changes)'
  fi
elif [ -n "$build" ] || ! run_for 15 adb -s "$SERIAL" shell pm path "$PACKAGE" 2>/dev/null | grep -q package:; then
  line "${dim}⋯${off}" 'building and installing: several minutes (the first one generates android/), Gradle’s output follows'
  t0=$SECONDS
  # `expo run` keeps an existing android/ as is: prebuild first, or an app config change never lands.
  (cd "$repo" && npx expo prebuild --platform android --no-install && npx expo run:android --device "$AVD" --no-bundler) ||
    fail 'the build failed: the error is in the output above'
  ok "built and installed ($((SECONDS - t0)) s)"
else
  ok 'installed (--build rebuilds it after native changes)'
fi

part=Appium
if answers http://127.0.0.1:4723/status; then
  ok 'running on :4723, reused'
else
  appium --address 127.0.0.1 --port 4723 --log-level info >"$kit/appium.log" 2>&1 &
  pid=$!
  track "$pid" Appium
  wait_until 60 'starting' "$kit/appium.log" "$pid" answers http://127.0.0.1:4723/status
  ok "started on :4723 ($took s)"
fi

printf '\n%s✔ Ready for reviews:%s the %s bridge listens on :%s.\n' "$green$bold" "$off" "$platform" "$port"
echo "  Leave this window open: each reviewer command shows below."
echo "  Ctrl-C stops the bridge${names:+ and what this window started ($names)}."
echo "  Logs: $(short "$kit")/*.log"
echo
cd "$kit"
part=Bridge
node --env-file="$env_file" bridge.mjs || {
  rc=$?
  [ "$rc" -ge 128 ] || fail "stopped (exit $rc): its error is above"
}
