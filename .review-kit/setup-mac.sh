#!/usr/bin/env bash
# One-time (re-runnable) Mac setup for the reviewer's simulator bridge.
#   SIM_TYPE="iPhone 17" ./setup-mac.sh        (list types: xcrun simctl list devicetypes | grep iPhone)
set -euo pipefail
cd "$(dirname "$0")"
NAME=${SIM_NAME:-TB Reviewer}
TYPE=${SIM_TYPE:-iPhone 17}

command -v xcrun >/dev/null || { echo 'Run this on the Mac.' >&2; exit 1; }
command -v appium >/dev/null || npm install -g appium
appium driver list --installed 2>&1 | grep -q xcuitest || appium driver install xcuitest
command -v ffmpeg >/dev/null || echo 'Optional but recommended: brew install ffmpeg (frame bursts from recordings).'

# Dedicated simulator: the reviewer never touches the one you develop on.
udid=$(xcrun simctl list devices | grep -F "$NAME (" | head -1 | grep -oE '[0-9A-F-]{36}' || true)
[ -n "$udid" ] || udid=$(xcrun simctl create "$NAME" "$TYPE")
xcrun simctl boot "$udid" 2>/dev/null || true

# Prebuild WebDriverAgent for this simulator's runtime (the default is Xcode's newest SDK,
# which may have no simulator installed), so the reviewer's first session doesn't wait minutes.
sdk=$(xcrun simctl list devices | awk -v u="$udid" '/^-- iOS /{v=$3} index($0, u){print v; exit}')
appium driver run xcuitest build-wda --sdk="$sdk" --name="$NAME" \
  || echo 'WDA prebuild failed; the first session will build it (slow, retry if it times out).'
# Runs headless; open it in Device Hub if you want to watch the reviewer work.

[ -f token ] || { openssl rand -hex 24 > token; chmod 600 token; }
if [ ! -f bridge.env ]; then
  cat > bridge.env <<EOF
UDID=$udid
BUNDLE_ID=ch.tourenbuddy.app.dev
TOKEN=$(cat token)
# Dev-client URL from Metro's "Metro waiting on ..." line, host replaced by localhost:
DEV_URL=exp+tourenbuddy://?__expo_url=http%3A%2F%2Flocalhost%3A8081
PORT=4780
# 127.0.0.1 first; only if the container cannot reach it, use 0.0.0.0 (the token still guards it).
BIND=127.0.0.1
EOF
fi
node bridge.mjs --selftest
echo "Reviewer simulator: $NAME ($udid)"
echo "Next: .review-kit/review-up.sh   (first run builds and installs the dev build)"
