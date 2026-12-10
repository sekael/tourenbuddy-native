#!/usr/bin/env bash
# One-time (re-runnable) Mac setup for the reviewer's Android emulator bridge, next to the iOS one.
# Needs ANDROID_HOME, JAVA_HOME (JDK 17) and the SDK tools on PATH: README, "One-time setup: Android".
#   ./setup-android.sh                 newest Google Play arm64 system image, Pixel 8 profile
#   IMAGE='system-images;android-36;google_apis_playstore;arm64-v8a' DEVICE=pixel_7 ./setup-android.sh
#                                      (profiles: avdmanager list device -c | grep pixel)
set -euo pipefail
cd "$(dirname "$0")"
AVD=${AVD_NAME:-TB_Reviewer}
SERIAL=emulator-5580 # its own console port, clear of the emulator you develop on (5554)
DEVICE=${DEVICE:-pixel_8}
readme='README, "One-time setup: Android"'

[ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME" ] ||
  { echo "✖ ANDROID_HOME is not set: $readme." >&2; exit 1; }
[ -x "${JAVA_HOME:-}/bin/java" ] ||
  { echo "✖ JAVA_HOME (${JAVA_HOME:-unset}) has no bin/java: $readme." >&2; exit 1; }
java_version=$("$JAVA_HOME/bin/java" -version 2>&1 | head -1)
# Gradle 9 and the Android Gradle Plugin 9 (React Native 0.88) run on JDK 17 and 21.
case $java_version in
  *'"17'* | *'"21'*) ;;
  *) echo "! JAVA_HOME is $java_version; the Android build runs on JDK 17 or 21 ($readme)." ;;
esac
for t in adb emulator; do
  command -v "$t" >/dev/null || { echo "✖ $t is not on PATH: $readme." >&2; exit 1; }
done
# SDK packages through the Android CLI (`android sdk`, Command-line Tools 23 and later); the
# deprecated sdkmanager where it isn't installed. Both take `;`-separated package ids.
if command -v android >/dev/null; then
  sdk_list() { android sdk list --all; }
  sdk_install() { android sdk install "$@"; }
elif command -v sdkmanager >/dev/null; then
  sdk_list() { sdkmanager --list 2>/dev/null; }
  sdk_install() { yes | sdkmanager --licenses >/dev/null || true; sdkmanager "$@"; }
else
  echo "✖ neither android nor sdkmanager is on PATH: $readme." >&2
  exit 1
fi

command -v appium >/dev/null || npm install -g appium
appium driver list --installed 2>&1 | grep -q uiautomator2 || appium driver install uiautomator2

# Dedicated emulator: the reviewer never touches the one you develop on. `android emulator create`
# takes neither a name nor an image, so the emulator comes from avdmanager (Command-line Tools).
if emulator -list-avds | grep -qx "$AVD"; then
  echo "Emulator $AVD exists, keeping it."
else
  command -v avdmanager >/dev/null || {
    echo "✖ avdmanager is not on PATH ($readme), or create \"$AVD\" in Android Studio's Device Manager and rerun." >&2
    exit 1
  }
  img=${IMAGE:-$(sdk_list | grep -oE 'system-images[;/]android-[0-9.]+[;/]google_apis_playstore[;/]arm64-v8a' |
    tr / ';' | sort -t- -k3 -n | tail -1)}
  [ -n "$img" ] || { echo '✖ the SDK lists no Google Play arm64 system image.' >&2; exit 1; }
  echo "System image: $img"
  sdk_install "$img" platform-tools emulator
  echo no | avdmanager create avd -n "$AVD" -d "$DEVICE" -k "$img"
fi
# Opens in its own window when review-up.sh boots it; watch the reviewer there.

[ -f token ] || { openssl rand -hex 24 > token; chmod 600 token; }
if [ ! -f bridge-android.env ]; then
  dev_url=$(grep '^DEV_URL=' bridge.env 2>/dev/null | cut -d= -f2-) ||
    dev_url='exp+tourenbuddy://?__expo_url=http%3A%2F%2Flocalhost%3A8081'
  cat > bridge-android.env <<EOF
PLATFORM=android
AVD=$AVD
SERIAL=$SERIAL
PACKAGE=ch.tourenbuddy.app.dev
TOKEN=$(cat token)
# Dev-client URL, the same as in bridge.env (Metro's "Metro waiting on ..." line, host replaced by
# localhost; review-up.sh forwards the emulator's localhost:8081 to the Mac):
DEV_URL=$dev_url
PORT=4790
# 127.0.0.1 first; only if the container cannot reach it, use 0.0.0.0 (the token still guards it).
BIND=127.0.0.1
EOF
  chmod 600 bridge-android.env
fi

appium driver doctor uiautomator2 || echo '! Fix what the doctor lists as required, then rerun this script.'
PLATFORM=android node bridge.mjs --selftest
echo "Reviewer emulator: $AVD ($SERIAL)"
echo 'Next: .review-kit/review-up.sh --android   (first run boots the emulator, builds and installs the dev build)'
