#!/usr/bin/env bash
# Web review setup. The skill runs it where the reviewer runs: in the claude-sandbox container, or on the Mac.
# The web app comes from the one Metro that review-up.sh runs on the Mac: it serves web on :8081 too, with
# the same JS the simulator loads. In the container, the script forwards the Mac's :8081, Supabase (:54321)
# and Worker (:8787) to the container's localhost, so the app and its 127.0.0.1 URLs work as on the Mac.
# Then it installs Playwright and Chromium into .review/, where they stay with the checkout. The container's
# system libraries are installed once per sandbox session. Ends with `ok`.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd -P)
review=$repo/.review
url=http://localhost:8081
fail() {
  echo "web-up: $*" >&2
  exit 1
}

if [ -f /.dockerenv ]; then
  fwd='const n=require("net"),p=+process.argv[1];n.createServer(c=>{const s=n.connect(p,"host.docker.internal");
    c.pipe(s).pipe(c);c.on("error",()=>s.destroy());s.on("error",()=>c.destroy())}).listen(p,"127.0.0.1")'
  for p in 8081 54321 8787; do
    # ponytail: one node process per port, alive until the sandbox exits. Only it goes to the background,
    # with its output closed, so the Bash call that ran this script returns.
    if ! (: </dev/tcp/127.0.0.1/"$p") 2>/dev/null; then
      setsid node -e "$fwd" "$p" </dev/null >/dev/null 2>&1 &
    fi
  done
  sleep 1
fi

curl -s -m 3 "$url/status" | grep -q running ||
  fail "nothing answers on :8081. Start .review-kit/review-up.sh on the Mac in $repo (its Metro" \
    "serves the web app too), wait for 'Ready for reviews', then run this again"
# A Metro started from another checkout would serve that checkout's code (the same check as review-up.sh).
root=$(curl -s -m 5 -H 'expo-platform: ios' -H 'accept: application/expo+json' "$url/" |
  grep -o '"projectRoot":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
[ -z "$root" ] || [ "$root" = "$repo" ] ||
  fail "the Metro on :8081 serves $root, not $repo. Stop it, then start .review-kit/review-up.sh in $repo"
curl -s -m 3 -o /dev/null http://127.0.0.1:54321/auth/v1/health ||
  fail "nothing answers on :54321. Run supabase start on the Mac"

# One folder per OS: the Mac and the container share .review/, and Playwright takes a folder the other
# OS filled for installed, then finds no executable for its own.
export PLAYWRIGHT_BROWSERS_PATH=$review/browsers-$(uname -s)
pw=$review/node_modules/.bin/playwright
mkdir -p "$review"
[ -x "$pw" ] || npm i --prefix "$review" --no-audit --no-fund --no-update-notifier --loglevel=error playwright >/dev/null
"$pw" install --only-shell chromium >/dev/null # headless only (~300 MB), once per checkout
if [ -f /.dockerenv ] && [ ! -f /tmp/tb-chromium-libs ]; then
  sudo "$pw" install-deps chromium >/dev/null 2>&1 || fail "sudo playwright install-deps chromium failed"
  touch /tmp/tb-chromium-libs
fi
echo "ok: $url serves this checkout; Chromium in $PLAYWRIGHT_BROWSERS_PATH"
