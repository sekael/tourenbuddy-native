# Persona review kit (iOS and Android)

The persona reviewer (a Claude subagent in the container) drives a **dedicated device on your Mac**
through a small bridge: the "TB Reviewer" iOS Simulator, the "TB_Reviewer" Android emulator, or both.
The bridge is the reviewer's only way into the app: a fixed set of verbs (tap, drag, pinch, rotate, tilt,
screenshot, record, …) for one device and one app. It has no shell, no other paths and no other devices.

```
container                                     Mac
dev agent ──spawns──▶ persona-reviewer        Metro (npm start, one for both) ──JS──▶ simulator and/or emulator
                       │ .review-kit/sim   ─HTTP+token─▶ bridge.mjs + bridge.env          :4780 ─▶ Appium XCUITest, xcrun simctl
                       │ .review-kit/droid ─HTTP+token─▶ bridge.mjs + bridge-android.env  :4790 ─▶ Appium UiAutomator2, adb
                       └ reads/writes .review/ only ◀── screenshots, mp4, frames (shared folder)
```

|                         | iOS                                  | Android                                      |
| ----------------------- | ------------------------------------ | -------------------------------------------- |
| Device                  | Simulator "TB Reviewer"              | Emulator "TB_Reviewer" (`emulator-5580`)     |
| One-time setup          | `setup-mac.sh`                       | `setup-android.sh`                           |
| Every session           | `review-up.sh` (`--build`)           | `review-up.sh --android` (`--build`)         |
| Reviewer's client       | `.review-kit/sim <verb>`             | `.review-kit/droid <verb>` (same verbs)      |
| Bridge config, port     | `bridge.env`, 4780                   | `bridge-android.env`, 4790                   |
| Review                  | `/implement-reviewed … --platform ios` (default) | `/implement-reviewed … --platform android` |
| Reviewer's environment  | `brief-ios.md`                       | `brief-android.md`                           |
| Units                   | points                               | dp                                           |

Both share the token, `.review/`, the QA accounts, the Worker, Metro and Appium (one server on :4723
runs both drivers). Neither replaces the other, so there is nothing to switch: start the one you want
to review on, or both.

**Web** needs no device of its own: the same Metro serves the web app on :8081. A web review needs a
running `review-up.sh` too (iOS or Android), started from the checkout under review. The skill runs `web-up.sh` in the
container: it forwards Metro, Supabase and the Worker from the Mac to the container's localhost and
installs Chromium into `.review/browsers-<OS>`, a download of a few hundred MB the first time in a checkout.

What keeps the dev and review agents apart:
- The reviewer's tools are Read, Write, Edit, Bash and Glob only. No subagents and no web access.
- A hook (`.review-kit/hooks/review-guard.sh` in the checkout, else `~/.claude/hooks/review-guard.sh`) blocks the reviewer from writing outside `.review/`, from git changes and from in-place edits. If neither exists, the agent blocks every write and Bash call: the guard fails closed.
- The skill hashes the working tree before and after every round and voids a round that changed anything outside `.review/`.
- The reviewer gets the issue and the persona, never the diff. You approve the goals before any code is written, and only you can change them later.

## One-time setup: iOS (Mac)

1. Optional, recommended for frame-by-frame flicker checks (both platforms):
   ```bash
   brew install ffmpeg
   ```
2. Run the setup script:
   ```bash
   cd <repo>/.review-kit
   xcrun simctl list devicetypes | grep iPhone   # pick a type close to your iPhone 15
   SIM_TYPE="iPhone 17" ./setup-mac.sh
   ```
   The script installs Appium and the XCUITest driver, prebuilds WebDriverAgent, creates the "TB Reviewer" simulator and writes `token` and `bridge.env`. It ends with `selftest ok`.
3. Start everything once; the first run builds and installs the dev build into "TB Reviewer":
   ```bash
   .review-kit/review-up.sh
   ```
4. Hide Expo's floating "Tools" gear in the reviewer simulator (it covers the app's top-right buttons): dev menu (gear) → scroll → **Tools button** off. It stays off for this build.
   The reviewer's QA accounts are provisioned with `.review-kit/qa-accounts.sh` (local Supabase only); re-run it after `supabase db reset`.
5. Install the skill and the agent (see "Skill and agent" below).

## One-time setup: Android (Mac)

1. **Android Studio** (SDK, emulator): `brew install --cask android-studio` if you don't have it; open it once and finish the Standard setup. Then Settings → Languages & Frameworks → Android SDK → **SDK Tools**: tick **Android SDK Command-line Tools (latest)**, Android SDK Platform-Tools and Android Emulator, Apply.
2. **JDK 17 or 21.** The Android build (Gradle 9.4, Android Gradle Plugin 9.2, with React Native 0.88) runs on either. Expo's and React Native's setup pages name 17 (`brew install --cask zulu@17`) as their minimum. `$(/usr/libexec/java_home)` returns the **newest** JDK you have installed, so pin the version in `~/.zshrc` and a later JDK install can't change it:
   ```bash
   /usr/libexec/java_home -V                        # installed JDKs
   export JAVA_HOME=$(/usr/libexec/java_home -v 21) # or -v 17
   ```
3. **SDK on PATH**, in `~/.zshrc` below the `JAVA_HOME` line (Appium's Android driver needs both variables too):
   ```bash
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export PATH="$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin"
   ```
   Open a new terminal and check: `java -version` says 17 or 21; `adb version`, `emulator -version`, `android sdk list` and `avdmanager list device -c` all answer. `android` is the Android CLI that replaces the deprecated `sdkmanager` (Command-line Tools 23 and later); the setup script uses `sdkmanager` only where `android` is missing. Its `android emulator create` can't name an emulator or pick its system image, so `avdmanager` (also in Command-line Tools) still creates it.
4. Run the setup script:
   ```bash
   cd <repo>/.review-kit
   ./setup-android.sh
   ```
   It installs Appium's UiAutomator2 driver, downloads the newest Google Play arm64 system image (`android sdk install`), creates the "TB_Reviewer" emulator (Pixel 8 profile), writes `bridge-android.env` (same token as iOS), runs `appium driver doctor uiautomator2` and ends with `selftest ok`. Another image or profile: `IMAGE='system-images;android-36;google_apis_playstore;arm64-v8a' DEVICE=pixel_7 ./setup-android.sh` (profiles: `avdmanager list device -c | grep pixel`). The doctor's "optional" fixes can wait; its "required" ones can't.
5. Start everything once; the first run boots the emulator in its own window and builds the dev build (several minutes, it generates `android/`):
   ```bash
   .review-kit/review-up.sh --android
   ```
6. If Expo's floating Tools button shows in the emulator, hide it the same way as on iOS. The dev menu opens with ⌘M in the emulator window.
7. Install the updated skill and agent (next section).
8. Optional, for reviews of the contact import: copy the demo contact onto the emulator, then import it with the Contacts app's Import (from a .vcf file):
   ```bash
   adb -s emulator-5580 push .review-kit/demo-friends.vcf /sdcard/Download/
   ```

## Skill and agent

Claude runs in the claude-sandbox container. There the skill comes from the Mac (`~/.claude/skills` is
mounted read-only), while the agent comes from the container's own `~/.claude`, the shared
`claude-code-config` volume. So install each one where it is read. On the Mac, from the checkout:
```bash
cp .review-kit/skill/SKILL.md ~/.claude/skills/implement-reviewed/SKILL.md
```
Into the volume, also from the Mac (no sandbox needs to run; every sandbox shares the volume):
```bash
docker run --rm --entrypoint cp -v claude-code-config:/c -v "$PWD/.review-kit/agent:/src:ro" claude-code-sandbox:latest /src/persona-reviewer.md /c/agents/persona-reviewer.md
```
Or at the Claude prompt in a sandbox whose checkout has the new file:
`! cp .review-kit/agent/persona-reviewer.md ~/.claude/agents/persona-reviewer.md`. Start a new
sandbox session afterwards, so Claude loads the new agent.
When you also run Claude on the Mac itself, copy the agent to the Mac's `~/.claude/agents/` too. The
personas (`profiles/`), the briefs and the guard hook (`hooks/review-guard.sh`) are read from the
checkout and need no install. The agent finds the hook in the checkout first, then in
`~/.claude/hooks/`, and blocks every write and Bash call if neither exists.

## New worktree

The kit is checked in, so every checkout has it. Only the per-Mac files are git-ignored (`.gitignore` here): `token`, `bridge.env`, `bridge-android.env`. Copy them from a checkout that has them, or rerun the setup scripts (they keep the existing simulator and emulator):
```bash
cp <other-checkout>/.review-kit/{token,bridge.env,bridge-android.env} .review-kit/
```
They hold nothing checkout-specific: the bridge writes evidence to the `.review/` next to the `.review-kit/` it runs from. Before you start a second checkout's bridge, stop the first one: both use the same ports and devices.

## Every session (Mac)

```bash
.review-kit/review-up.sh                     # iOS
.review-kit/review-up.sh --build             # iOS, after native changes (app config, native deps, modules/, patches/)
.review-kit/review-up.sh --android           # Android
.review-kit/review-up.sh --android --build   # Android, after native changes
```

Each starts its device, the Worker, Metro, Appium and its bridge, reuses whatever of these is already running, and logs every command. It prints one status line per part: `✓` started or reused, `!` a warning (Supabase not running), `✖` failed. Every wait shows a live seconds counter (`⋯`) and has a time limit (boot 5 min, Metro 2 min, Worker 90 s, Appium 1 min); a step that fails, or a process that exits while starting, stops the script at once with a red `✖`, the reason and the end of its log. It is ready when it prints `✔ Ready for reviews`; leave it open. Ctrl-C stops only what that terminal started; an emulator it booted shuts down with it (the simulator stays booted). Logs: `.review-kit/metro.log`, `appium.log`, `worker.log`, `emulator.log`, `simulator.log`.

**Both at once:** run iOS in one terminal and `--android` in a second. The second reuses Metro, the Worker and Appium from the first, so stop the second first, or the first last. Both platforms load the same JS from the one Metro. The emulator needs 2–4 GB of RAM on top of the simulator and Docker: close the one you aren't reviewing on if the Mac struggles.

**Worker checks:** the local Worker gets fixed test secrets for its signed routes (the auth email and SMS hooks, `/notify/event`, `/moderation/report`; values in `review-up.sh`, local stack only, written to the gitignored `worker.env`), so it refuses unsigned or altered calls as production does (401) and a security review can try them (#100). It holds no Brevo or Twilio key: a correctly signed call answers `missing_configuration` and sends nothing.

**Push (Android):** put the Firebase service account key (Firebase console → Project settings → Service accounts → Generate new private key) at `.review-kit/fcm-service-account.json` (gitignored) and `google-services.json` at the project root, then start the terminal that starts the Worker anew (a reused Worker keeps its old settings) and build once with `--android --build`. The script then gives the local Worker the key and points the local database's Vault at it (`✓ Android push on`): every new inbox row of a QA account with push on reaches the emulator. Email and iOS push stay off locally.

From the Claude prompt in the container, check the connection:
```
! .review-kit/sim status
! .review-kit/droid status
```

## Running a review

```
/implement-reviewed openspec/changes/<name> --platform ios --profile amateur-athlete
/implement-reviewed openspec/changes/<name> --platform android --profile amateur-athlete
```

Without `--platform` the skill picks iOS as the main platform, which gets the full review; Android and web get a smoke round each. The skill derives goals and waits for you to approve them (`--no-goal-gate` skips this for unattended runs), implements, and loops reviewer rounds until the reviewer passes, for at most 5 rounds. Then it smoke-tests the other platforms whose device or server answers, runs a code review and a final round on the finished code, writes **`.review/handoff.md`** and waits for you.

Open the handoff in a Markdown preview: screenshots are inline and videos open in QuickTime. Your checks are listed there. Either approve, or describe what's wrong. Your findings become `O-…` IDs and the loop runs again. Only you may change the goals.

The reviewer uses its own accounts (`qa.reviewer@` and `qa.buddy@tourenbuddy.test`) on your local Supabase. It may create, edit, delete and block only that data, and it logs what it creates in `.review/created.md`.

## Troubleshooting

Both platforms:
- **`sim status` or `droid status` fails to connect.** That bridge isn't running, or Docker can't reach `127.0.0.1` on the Mac. Set `BIND=0.0.0.0` in its env file and restart it; the token still guards it.
- **Screenshots go to the wrong checkout.** The bridge writes to the `.review/` beside the `.review-kit/` it runs from: start `review-up.sh` from the checkout you are reviewing.
- **"the Metro on :8081 serves …, not this checkout".** A Metro from another checkout would serve that checkout's JS to the reviewer. Stop it (Ctrl-C in the window that started it), then run `review-up.sh` again.
- **"port 4780/4790 already answers".** A `review-up.sh` for that platform already runs, maybe in another checkout. Only one per platform at a time.
- **"… already runs as emulator-5554".** The reviewer's emulator was started from Android Studio. Close it there; `review-up.sh` starts it itself as `emulator-5580`.
- **The app shows the Expo launcher.** `DEV_URL` in the env file must point at `localhost:8081` (copy it from Metro's "Metro waiting on" line and swap the IP for `localhost`).
- **To check the bridge without a device:** `node .review-kit/bridge.mjs --selftest` (iOS) and `PLATFORM=android node .review-kit/bridge.mjs --selftest`.

iOS:
- **The first `session` is slow or times out.** WebDriverAgent is still building. Check `.review-kit/appium.log`, then retry.
- **Gestures don't register on the map.** Watch the simulator while the reviewer runs `sim pinch scale=2`. If taps work but pinch and rotate don't, report it: the XCUITest support for Xcode 27 is still unverified.

Android:
- **`droid session` fails with "Neither ANDROID_HOME nor ANDROID_SDK_ROOT" or a JAVA_HOME error.** The Appium it reuses was started from a shell without those variables (an iOS run before the Android setup, say). Stop the terminal that started Appium and start again from a new one.
- **Sign-in fails with a network error, or the app can't reach Metro.** The emulator was restarted outside `review-up.sh` and lost its port forwards. Restart `review-up.sh --android`, or run `for p in 8081 54321 8787; do adb -s emulator-5580 reverse tcp:$p tcp:$p; done`, then `droid relaunch`.
- **The build fails with "Unsupported class file major version" or a Gradle/JDK error.** `JAVA_HOME` isn't JDK 17 or 21 in that terminal: `java -version`.
- **The map stays black in screenshots.** Restart the emulator with the host GPU: `emulator -avd TB_Reviewer -port 5580 -gpu host`.
- **Map gestures don't register.** Watch the emulator window while running `droid pinch scale=2`, `droid rotate deg=45` and `droid tilt`. The bridge sends every finger move as one 20 ms UiAutomator2 tick: longer moves get in-between events at zero pressure, which MapLibre's rotate and tilt detectors skip. MapLibre also ignores a twist slower than about 40°/s, as it does for a real finger.
- **"Mein Standort" never finds a position.** `droid logcat` must show `GoogleLocationEngine will be used.`: MapLibre's default engine gets no fix from the emulator, so `app.config.ts` selects the Google one, which needs a build made after that change (`--android --build`). `droid location lat=… lon=…` returns the emulator console's answer (a `KO` fails the call).
- **Your own emulator too.** The reviewer's runs on port 5580 and the bridge only talks to `emulator-5580`. With both running, `npm run android` asks which one to use.
- **Stop the reviewer's emulator** without stopping the bridge terminal: `adb -s emulator-5580 emu kill`.
