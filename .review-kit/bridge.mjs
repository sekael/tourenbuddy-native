#!/usr/bin/env node
// Device bridge for the persona reviewer. Runs on the Mac, started by ./review-up.sh.
// It is the reviewer's only way into the app: a fixed set of verbs for ONE device and ONE app.
// No shell passthrough, no free file paths, no other devices.
//   iOS (bridge.env):              Simulator; gestures through Appium XCUITest, the rest through `xcrun simctl`.
//   Android (bridge-android.env):  emulator; gestures through Appium UiAutomator2, the rest through `adb`.
// Coordinates are logical units on both: points on iOS, dp on Android (the bridge converts to pixels).
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { mkdir, copyFile, readdir, writeFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';

const sh = promisify(execFile);
const { UDID, BUNDLE_ID, SERIAL, PACKAGE, DEV_URL, TOKEN } = process.env;
// This checkout's .review/, wherever the kit runs from (env files are shared between worktrees).
const REVIEW_DIR = path.join(import.meta.dirname, '..', '.review');
const ANDROID = process.env.PLATFORM === 'android';
const PORT = Number(process.env.PORT ?? (ANDROID ? 4790 : 4780));
const BIND = process.env.BIND ?? '127.0.0.1';
const APPIUM = process.env.APPIUM ?? 'http://127.0.0.1:4723';

const simctl = (...args) => sh('xcrun', ['simctl', ...args]);
const adb = (...args) => sh('adb', ['-s', SERIAL, ...args]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => {
  throw Object.assign(new Error(msg), { status: 400 });
};
const num = (v, name) => (Number.isFinite(v) ? v : fail(`${name} must be a number`));
const r = Math.round;

// Evidence lands under REVIEW_DIR only. name: "round-2/g1-map" style, no dots, no traversal.
function file(name, ext) {
  if (!/^[\w-]+(\/[\w-]+)?$/.test(name ?? ''))
    fail('name: letters, digits, - and _, at most one "/"');
  return {
    abs: path.join(REVIEW_DIR, `${name}${ext}`),
    rel: `.review/${name}${ext}`,
  };
}

// ---------- Appium (plain W3C WebDriver over fetch, no client library) ----------
let sid = null;
let size = null; // logical units (points, dp); screenshots are scaled to match, so 1 px = 1 tap unit
let K = 1; // device pixels per logical unit: 1 on iOS (XCUITest takes points), density / 160 on Android

async function wd(method, p, body) {
  const res = await fetch(APPIUM + p, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.value?.error)
    fail(
      `appium: ${j.value?.error ?? res.status} ${String(j.value?.message ?? '').split('\n')[0]}`,
    );
  return j.value;
}
const S = (p) => `/session/${sid}${p}`;
const need = async () => sid ?? (await session());
const mobile = async (script, args = {}) => {
  await need();
  return wd('POST', S('/execute/sync'), { script, args: [args] });
};
const elementId = (el) => Object.values(el)[0];
const appArg = () => (ANDROID ? { appId: PACKAGE } : { bundleId: BUNDLE_ID });

// The emulator's ports to the Mac (Metro, Supabase, the Worker), as review-up.sh sets them: lost
// whenever the emulator restarts, and the app then shows "There was a problem loading the project".
const REVERSED = [8081, 54321, 8787];

async function openDev() {
  if (ANDROID) {
    for (const port of REVERSED) await adb('reverse', `tcp:${port}`, `tcp:${port}`);
    if (!DEV_URL)
      return adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1');
    // `adb shell` hands one command line to the device's shell: quote the URL.
    await adb(
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-d',
      `'${DEV_URL}'`,
      PACKAGE,
    );
    await sleep(4000);
    return;
  }
  if (!DEV_URL) return mobile('mobile: activateApp', { bundleId: BUNDLE_ID });
  await simctl('openurl', UDID, DEV_URL); // dev client loads the JS bundle from Metro
  await sleep(4000);
}

// Android: screen size in dp and pixels per dp, from `wm size` / `wm density` (an override wins).
function dpSize(sizeOut, densityOut) {
  const [, w, h] = [...sizeOut.matchAll(/(\d+)x(\d+)/g)].at(-1);
  const k = Number([...densityOut.matchAll(/(\d+)/g)].at(-1)[1]) / 160;
  return { k, width: r(w / k), height: r(h / k) };
}
// Android: the pid of the package's last crash in the crash buffer (a native tombstone or an
// uncaught Java exception), or ''.
function crashedPid(log, pkg) {
  const id = pkg.replaceAll('.', '\\.');
  const re = new RegExp(`pid: (\\d+), .*>>> ${id} <<<|Process: ${id}, PID: (\\d+)`, 'g');
  return [...log.matchAll(re)].map((m) => m[1] ?? m[2]).at(-1) ?? '';
}
async function androidDims() {
  const d = dpSize(
    (await adb('shell', 'wm', 'size')).stdout,
    (await adb('shell', 'wm', 'density')).stdout,
  );
  K = d.k;
  size = { width: d.width, height: d.height };
}

// Android status bar demo mode: fixed clock, full battery and signal, no notification icons.
async function androidStatusBar() {
  const demo = (...extra) =>
    adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...extra);
  await adb('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
  await demo('enter');
  await demo('clock', '-e', 'hhmm', '0941');
  await demo('battery', '-e', 'level', '100', '-e', 'plugged', 'false');
  await demo('network', '-e', 'wifi', 'show', '-e', 'level', '4');
  await demo('network', '-e', 'mobile', 'show', '-e', 'datatype', 'none', '-e', 'level', '4');
  await demo('notifications', '-e', 'visible', 'false');
}

async function session({ language = 'de', locale = 'de_CH', reduceMotion = false } = {}) {
  if (sid) await wd('DELETE', `/session/${sid}`).catch(() => {});
  sid = null;
  if (ANDROID) return androidSession({ language, locale, reduceMotion });
  const create = (extra = {}) =>
    wd('POST', '/session', {
      capabilities: {
        alwaysMatch: {
          ...extra,
          platformName: 'iOS',
          'appium:automationName': 'XCUITest',
          'appium:udid': UDID,
          'appium:bundleId': BUNDLE_ID,
          'appium:noReset': true,
          'appium:newCommandTimeout': 3600,
          'appium:wdaLaunchTimeout': 600000, // first run builds WebDriverAgent
          'appium:language': language,
          'appium:locale': locale,
          'appium:reduceMotion': reduceMotion === true,
        },
      },
    });
  // A WebDriverAgent left stale by an Appium restart refuses connections: reinstall it once.
  const v = await create().catch((e) =>
    /WebDriverAgent|8100/.test(e.message)
      ? create({ 'appium:useNewWDA': true })
      : Promise.reject(e),
  );
  sid = v.sessionId;
  size = await wd('GET', S('/window/rect'));
  await simctl(
    'status_bar',
    UDID,
    'override',
    '--time',
    '9:41',
    '--batteryState',
    'charged',
    '--batteryLevel',
    '100',
    '--wifiBars',
    '3',
    '--cellularBars',
    '4',
  );
  await openDev();
  return {
    language,
    locale,
    reduceMotion: reduceMotion === true,
    points: `${size.width}x${size.height}`,
  };
}

async function androidSession({ language, locale, reduceMotion }) {
  // A fresh start, as on iOS: the dev launcher aborts when its link reaches an app it already loaded
  // ("App react context shouldn't be created before"), e.g. the one `expo run:android` just opened.
  await adb('shell', 'am', 'force-stop', PACKAGE);
  const v = await wd('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        platformName: 'Android',
        'appium:automationName': 'UiAutomator2',
        'appium:udid': SERIAL,
        'appium:appPackage': PACKAGE,
        'appium:autoLaunch': false, // openDev starts it through Metro
        'appium:noReset': true,
        'appium:autoGrantPermissions': false, // the persona answers permission prompts
        'appium:newCommandTimeout': 3600,
        'appium:uiautomator2ServerInstallTimeout': 120000, // first run installs Appium's helper apps
        'appium:language': language,
        'appium:locale': locale.split('_')[1] ?? locale, // Android wants the country: de_CH → CH
      },
    },
  });
  sid = v.sessionId;
  // The tree TalkBack reads: screens a full-screen form covers (marked hidden from accessibility,
  // still on screen below it) stay out of `tree` and of taps by label.
  await wd('POST', S('/appium/settings'), { settings: { ignoreUnimportantViews: true } });
  await androidDims();
  // React Native reads Reduce Motion from the animation scales (Settings → Accessibility → Remove animations).
  for (const key of [
    'window_animation_scale',
    'transition_animation_scale',
    'animator_duration_scale',
  ])
    await adb('shell', 'settings', 'put', 'global', key, reduceMotion === true ? '0' : '1');
  await androidStatusBar().catch(() => {}); // cosmetic only
  await openDev();
  return {
    language,
    locale,
    reduceMotion: reduceMotion === true,
    dp: `${size.width}x${size.height}`,
  };
}

// ---------- touch ----------
// A finger is a list of strokes; a stroke is the points it passes through over ms.
// All fingers of one gesture run in parallel, which is what makes pinch and rotate real multi-touch.
// tick: see TICK; 0 sends the strokes as given (iOS).
function finger(id, strokes, tick = ANDROID ? TICK : 0) {
  const actions = [];
  for (const stroke of strokes) {
    const {
      pts,
      ms,
      pause = 0,
      hold = 0,
    } = tick && stroke.pts.length > 1 ? ticked(stroke, tick) : stroke;
    if (pause) actions.push({ type: 'pause', duration: pause });
    actions.push({
      type: 'pointerMove',
      duration: 0,
      x: pts[0][0],
      y: pts[0][1],
    });
    actions.push({ type: 'pointerDown', button: 0 });
    if (hold) actions.push({ type: 'pause', duration: hold });
    if (pts.length === 1) actions.push({ type: 'pause', duration: ms });
    const step = Math.max(1, r(ms / Math.max(1, pts.length - 1)));
    for (const [x, y] of pts.slice(1)) actions.push({ type: 'pointerMove', duration: step, x, y });
    actions.push({ type: 'pointerUp', button: 0 });
  }
  return { type: 'pointer', id, parameters: { pointerType: 'touch' }, actions };
}
// UiAutomator2 (Android) injects touch in 20 ms ticks. A move that spans more ticks gets its
// in-between events at pressure 0, and MapLibre's rotate and tilt detectors skip every event whose
// pressure drops (slow turns and every tilt did nothing), so each move lasts exactly one tick. The
// first waits a tick after the press: a move in the press's own tick lists the finger twice in one
// event, which Android rejects ("Unable to perform W3C actions").
const TICK = 20;
// The stroke at one point per tick (each segment keeps its share of the time), pressed a tick early.
function ticked({ pts, ms, pause, hold = 0 }, tick) {
  const n = Math.max(1, r(ms / tick));
  const at = (t) => {
    const j = Math.min(Math.floor(t), pts.length - 2);
    return pts[j].map((v, k) => v + (pts[j + 1][k] - v) * (t - j));
  };
  return {
    pts: Array.from({ length: n + 1 }, (_, i) => at((i / n) * (pts.length - 1))),
    ms: n * tick,
    pause,
    hold: Math.max(hold, tick),
  };
}
// Logical units → whole device pixels (k = 1 on iOS), rounded only here: slow turns stay even.
const toPx = (fingers, k) =>
  fingers.map((f) => ({
    ...f,
    actions: f.actions.map((a) =>
      a.type === 'pointerMove' ? { ...a, x: r(a.x * k), y: r(a.y * k) } : a,
    ),
  }));
async function touch(...fingers) {
  await need();
  await wd('POST', S('/actions'), { actions: toPx(fingers, K) });
  await wd('DELETE', S('/actions')).catch(() => {});
}
// Points on an arc around (cx, cy): radius r0→r1 and angle a0→a1 (radians) in n steps.
const arc = (cx, cy, r0, r1, a0, a1, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const rad = r0 + (r1 - r0) * t;
    const a = a0 + (a1 - a0) * t;
    return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
  });
const line = (x, y, dx, dy, n = 8) =>
  Array.from({ length: n + 1 }, (_, i) => [x + (dx * i) / n, y + (dy * i) / n]);
const at = async (b) => {
  await need();
  return [b.x ?? size.width / 2, b.y ?? size.height / 2];
};

// ---------- evidence ----------
async function shot({ name, hires = false }) {
  const f = file(name, '.png');
  await mkdir(path.dirname(f.abs), { recursive: true });
  if (ANDROID) {
    const { stdout } = await sh('adb', ['-s', SERIAL, 'exec-out', 'screencap', '-p'], {
      encoding: 'buffer',
      maxBuffer: 64 << 20,
    });
    await writeFile(f.abs, stdout);
    if (!size) await androidDims();
  } else await simctl('io', UDID, 'screenshot', '--type=png', f.abs);
  const out = { path: f.rel };
  if (hires) {
    const h = file(`${name}-hires`, '.png');
    await copyFile(f.abs, h.abs);
    out.hires = h.rel;
  }
  if (size) {
    await sh('sips', ['-z', String(size.height), String(size.width), f.abs]);
    out.note = `scaled to ${size.width}x${size.height} ${ANDROID ? 'dp' : 'pt'}: pixel = tap coordinate`;
  }
  return out;
}

const PHONE_MP4 = '/sdcard/tb-review.mp4'; // Android records on the device, then pulls
let rec = null;
let autoStopped = null;
async function record({ name, seconds = 15 }) {
  if (rec) fail('already recording; call record-stop first');
  const f = file(name, '.mp4');
  const max = Math.min(num(seconds, 'seconds'), 30);
  await mkdir(path.dirname(f.abs), { recursive: true });
  const p = ANDROID
    ? spawn('adb', ['-s', SERIAL, 'shell', 'screenrecord', '--time-limit', String(max), PHONE_MP4])
    : spawn('xcrun', ['simctl', 'io', UDID, 'recordVideo', '--codec=h264', '--force', f.abs]);
  let err = '';
  await new Promise((ok, no) => {
    const t = setTimeout(ok, ANDROID ? 1000 : 3000); // screenrecord prints nothing when it starts
    p.stderr.on('data', (d) => {
      err += d;
      if (/Recording started/i.test(err)) (clearTimeout(t), ok());
    });
    p.on(
      'exit',
      (c) => (
        clearTimeout(t),
        no(new Error(`${ANDROID ? 'screenrecord' : 'recordVideo'} exited ${c}: ${err.trim()}`))
      ),
    );
  });
  autoStopped = null;
  rec = {
    p,
    f,
    name,
    timer: setTimeout(
      () =>
        recordStop().then(
          (o) => (autoStopped = o),
          () => {},
        ),
      max * 1000,
    ),
  };
  return { recording: f.rel, stopsAfterSeconds: max };
}
async function recordStop() {
  if (!rec) return autoStopped ?? fail('not recording');
  const { p, f, name, timer } = rec;
  rec = null;
  clearTimeout(timer);
  if (p.exitCode === null) {
    // Listen first: on Android the local adb can exit while the pkill below is still returning.
    const exited = once(p, 'exit');
    // Both finalize the mp4 on SIGINT; on Android the signal has to reach the device's process.
    if (ANDROID) await adb('shell', 'pkill', '-2', 'screenrecord').catch(() => {});
    else p.kill('SIGINT');
    await exited;
  }
  if (ANDROID) {
    await adb('pull', PHONE_MP4, f.abs);
    await adb('shell', 'rm', '-f', PHONE_MP4).catch(() => {});
  }
  const out = { video: f.rel };
  const dir = path.join(REVIEW_DIR, `${name}-frames`);
  try {
    await mkdir(dir, { recursive: true });
    await sh('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-i',
      f.abs,
      '-vf',
      `fps=10,scale=${size?.width ?? 400}:-2`,
      '-q:v',
      '5',
      path.join(dir, '%03d.jpg'),
    ]);
    out.frames = `.review/${name}-frames/ (${(await readdir(dir)).length} jpg, 100 ms apart)`;
  } catch {
    out.frames = 'not extracted (ffmpeg missing on the Mac)';
  }
  return out;
}

// Accessibility tree, trimmed to what a user could see or touch, in logical units.
const dec = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#10;/g, ' ')
    .replace(/&amp;/g, '&');
function parseTree(xml) {
  const rows = [];
  for (const m of xml.matchAll(/<XCUIElementType(\w+)\s([^>]*?)\/?>/g)) {
    const a = Object.fromEntries(
      [...m[2].matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, dec(v)]),
    );
    if (a.visible !== 'true') continue;
    const text = a.label || a.name || '';
    const touchable = /Button|Field|Switch|Slider|Cell|Link|Tab|Segmented|Map/.test(m[1]);
    if (!text && !a.value && !touchable) continue;
    const value = a.value && a.value !== text ? ` value="${a.value}"` : '';
    const flags =
      (a.enabled === 'false' ? ' disabled' : '') + (a.selected === 'true' ? ' selected' : '');
    const row = `${m[1]} "${text}"${value} @${a.x},${a.y} ${a.width}x${a.height}${flags}`;
    if (row !== rows.at(-1)) rows.push(row); // RN nests same-label views
  }
  return rows.join('\n');
}
// UiAutomator2 source: one element per Android view, `bounds="[x1,y1][x2,y2]"` in pixels.
// React Native puts accessibilityLabel in content-desc and Text in text.
function parseTreeAndroid(xml, k) {
  const rows = [];
  for (const m of xml.matchAll(/<([\w.$]+)\s([^>]*?)\/?>/g)) {
    if (m[1] === 'hierarchy') continue;
    const a = Object.fromEntries(
      [...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, n, v]) => [n, dec(v)]),
    );
    if (a.displayed === 'false' || !a.bounds) continue;
    const [x1, y1, x2, y2] = a.bounds.match(/-?\d+/g).map((n) => r(n / k));
    if (x2 <= x1 || y2 <= y1) continue;
    const type = (a.class || m[1]).split('.').at(-1);
    const text = a['content-desc'] || a.text || '';
    // An empty field reports its placeholder as text: show it as the hint, not as a value.
    const hint = a['showing-hint'] === 'true';
    const val = !hint && a.text && a.text !== text ? a.text : '';
    const touchable =
      a.clickable === 'true' ||
      a['long-clickable'] === 'true' ||
      /Button|EditText|Switch|CheckBox|SeekBar|Spinner|MapView/.test(type);
    if (!text && !val && !touchable) continue;
    const value =
      (val ? ` value="${val}"` : '') + (hint && a.text !== text ? ` hint="${a.text}"` : '');
    const flags =
      (a.enabled === 'false' ? ' disabled' : '') +
      (a.selected === 'true' ? ' selected' : '') +
      (a.checked === 'true' ? ' checked' : '') +
      (a.focused === 'true' ? ' focused' : '');
    const row = `${type} "${text}"${value} @${x1},${y1} ${x2 - x1}x${y2 - y1}${flags}`;
    if (row !== rows.at(-1)) rows.push(row); // RN nests same-label views
  }
  return rows.join('\n');
}

const SIZES = [
  'extra-small',
  'small',
  'medium',
  'large',
  'extra-large',
  'extra-extra-large',
  'extra-extra-extra-large',
  'accessibility-medium',
  'accessibility-large',
  'accessibility-extra-large',
  'accessibility-extra-extra-large',
  'accessibility-extra-extra-extra-large',
];

// ---------- verbs (the whole API) ----------
const ios = {
  home: () => mobile('mobile: pressButton', { name: 'home' }),
  relaunch: async () => {
    await mobile('mobile: terminateApp', { bundleId: BUNDLE_ID });
    await openDev();
  },
  // XCTest's own double tap: synthesized W3C taps arrive too far apart for the map's recognizer.
  doubletap: ({ x, y }) => mobile('mobile: doubleTap', { x: num(x, 'x'), y: num(y, 'y') }),
  appearance: ({ mode }) =>
    ['light', 'dark'].includes(mode)
      ? simctl('ui', UDID, 'appearance', mode)
      : fail('mode: light|dark'),
  textsize: ({ size: s }) =>
    SIZES.includes(s) ? simctl('ui', UDID, 'content_size', s) : fail(`size: ${SIZES.join('|')}`),
  location: ({ lat, lon }) =>
    simctl('location', UDID, 'set', `${num(lat, 'lat')},${num(lon, 'lon')}`),
  faceid: async ({ match = true }) => {
    await mobile('mobile: enrollBiometric', { isEnabled: true });
    return mobile('mobile: sendBiometricMatch', {
      type: 'faceId',
      match: match !== false,
    });
  },
};
const android = {
  home: () => adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'),
  // System back: closes the keyboard, a sheet or the screen (the button, not the edge swipe).
  back: () => adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'),
  relaunch: async () => {
    await adb('shell', 'am', 'force-stop', PACKAGE);
    await openDev();
  },
  doubletap: async ({ x, y }) => {
    await need();
    return mobile('mobile: doubleClickGesture', { x: r(num(x, 'x') * K), y: r(num(y, 'y') * K) });
  },
  appearance: ({ mode }) =>
    ['light', 'dark'].includes(mode)
      ? adb('shell', 'cmd', 'uimode', 'night', mode === 'dark' ? 'yes' : 'no')
      : fail('mode: light|dark'),
  // Android's font scale: 1 is the default, the system offers 0.85 to 2.
  textsize: ({ scale }) =>
    num(scale, 'scale') >= 0.85 && scale <= 2
      ? adb('shell', 'settings', 'put', 'system', 'font_scale', String(scale))
      : fail('scale: 0.85 to 2 (1 = default)'),
  // Evidence when the app closes by itself: the crash buffer (native aborts, uncaught Java
  // exceptions) and the errors its last crashed process logged. A Java exception thrown inside a
  // native callback shows in the crash buffer only as `jni::PendingJavaException`; its stack trace
  // is one of those errors. Only that process's: other apps (Appium's server) log many per second.
  crashlog: async () => {
    const logcat = async (...args) =>
      (
        await sh('adb', ['-s', SERIAL, 'logcat', '-d', ...args], { maxBuffer: 64 << 20 })
      ).stdout.trim();
    const last = (text, n) => text.split('\n').slice(-n).join('\n');
    const crash = await logcat('-b', 'crash');
    const pid = crashedPid(crash, PACKAGE);
    return {
      crash: last(crash, 200) || 'no crash logged since the emulator booted',
      errors: pid ? last(await logcat('-b', 'main', `--pid=${pid}`, '*:E'), 150) : '',
    };
  },
  // The running app's own log, newest last (all levels; `level=E` for errors only): what a feature
  // that silently does nothing (no location fix, no push token) reports.
  logcat: async ({ lines = 200, level = 'V' }) => {
    const pid = (await adb('shell', 'pidof', PACKAGE).catch(() => ({ stdout: '' }))).stdout.trim();
    if (!pid) return fail('the app is not running');
    const { stdout } = await sh(
      'adb',
      ['-s', SERIAL, 'logcat', '-d', `--pid=${pid.split(' ')[0]}`, `*:${level}`],
      { maxBuffer: 64 << 20 },
    );
    return { log: stdout.trim().split('\n').slice(-num(lines, 'lines')).join('\n') };
  },
  // The emulator console takes longitude first, and answers "OK" or "KO: <why>" (an unauthenticated
  // console, say) with adb's exit code 0 either way: a refused fix fails loudly instead of "ok".
  location: async ({ lat, lon }) => {
    const { stdout, stderr } = await adb(
      'emu',
      'geo',
      'fix',
      String(num(lon, 'lon')),
      String(num(lat, 'lat')),
    );
    const answer = `${stdout}${stderr}`.trim();
    if (/\bKO\b/.test(answer)) fail(`emulator console: ${answer}`);
    return { ok: true, console: answer || 'no answer' };
  },
};

// One-finger zoom: tap, then press again and drag (dy > 0 zooms in on maps).
async function quickzoom(b) {
  const [cx, cy] = await at(b);
  const tap = num(b.tap ?? 40, 'tap');
  const gap = num(b.gap ?? 120, 'gap');
  const hold = num(b.hold ?? 0, 'hold');
  const ms = num(b.ms ?? 500, 'ms');
  const pts = line(cx, cy, 0, num(b.dy ?? 120, 'dy'));
  // Android takes two presses from one pointer.
  if (ANDROID)
    return touch(
      finger('f1', [
        { pts: [[cx, cy]], ms: tap },
        { pts, ms, pause: gap, hold },
      ]),
    );
  const step = Math.max(1, r(ms / (pts.length - 1)));
  const wait = (duration) => ({ type: 'pause', duration });
  const put = (x, y) => ({
    type: 'pointerMove',
    duration: 0,
    x: r(x),
    y: r(y),
  });
  const down = { type: 'pointerDown', button: 0 };
  const up = { type: 'pointerUp', button: 0 };
  const pointer = (id, actions) => ({
    type: 'pointer',
    id,
    parameters: { pointerType: 'touch' },
    actions,
  });
  // One W3C pointer can't press twice on iOS (that's why the W3C double tap failed). Two pointers can:
  // UIKit counts a new touch next to the last tap as its second tap. Actions align tick by tick.
  return touch(
    pointer('f1', [put(cx, cy), down, wait(tap), up]),
    pointer('f2', [
      wait(0),
      wait(0),
      wait(tap),
      wait(0),
      wait(gap),
      put(cx, cy),
      down,
      wait(hold),
      ...pts.slice(1).map(([x, y]) => ({
        type: 'pointerMove',
        duration: step,
        x: r(x),
        y: r(y),
      })),
      up,
    ]),
  );
}

// Tap by label: the control first, then anything carrying the label.
function labelQueries(label) {
  const l = JSON.stringify(String(label));
  if (ANDROID)
    return [
      `new UiSelector().description(${l}).clickable(true)`,
      `new UiSelector().description(${l})`,
      `new UiSelector().text(${l})`,
    ].map((value) => ({ using: '-android uiautomator', value }));
  // Prefer the control over a heading or wrapper with the same label.
  return [
    {
      using: '-ios predicate string',
      value: `(label == ${l} OR name == ${l}) AND type != "XCUIElementTypeStaticText" AND type != "XCUIElementTypeOther" AND visible == 1`,
    },
    { using: 'accessibility id', value: String(label) },
  ];
}

const verbs = {
  status: async () => ({
    ...(ANDROID ? { serial: SERIAL } : { udid: UDID }),
    app: ANDROID ? PACKAGE : BUNDLE_ID,
    session: !!sid,
    [ANDROID ? 'dp' : 'points']: size && `${size.width}x${size.height}`,
    recording: !!rec,
    appState: sid ? await mobile('mobile: queryAppState', appArg()) : 'no session',
  }),
  session,
  activate: () => mobile('mobile: activateApp', appArg()),
  tree: async () => {
    await need();
    const xml = await wd('GET', S('/source'));
    return { tree: ANDROID ? parseTreeAndroid(xml, K) : parseTree(xml) };
  },
  shot,
  record,
  'record-stop': recordStop,

  tap: async (b) => {
    if (b.label) {
      await need();
      let el, err;
      for (const q of labelQueries(b.label)) {
        try {
          el = await wd('POST', S('/element'), q);
          break;
        } catch (e) {
          err = e;
        }
      }
      if (!el) throw err;
      return wd('POST', S(`/element/${elementId(el)}/click`), {});
    }
    return touch(finger('f1', [{ pts: [[num(b.x, 'x'), num(b.y, 'y')]], ms: 50 }]));
  },
  longpress: ({ x, y, ms = 900 }) =>
    touch(finger('f1', [{ pts: [[num(x, 'x'), num(y, 'y')]], ms: num(ms, 'ms') }])),
  // Pan; a short ms (< 200) is a fling.
  drag: ({ x, y, dx = 0, dy = 0, ms = 600 }) =>
    touch(
      finger('f1', [
        {
          pts: line(num(x, 'x'), num(y, 'y'), num(dx, 'dx'), num(dy, 'dy')),
          ms: num(ms, 'ms'),
        },
      ]),
    ),
  // Two fingers spread (scale > 1, zoom in) or close (scale < 1) around x,y (default: screen centre).
  pinch: async (b) => {
    const [cx, cy] = await at(b);
    const scale = num(b.scale, 'scale');
    const r0 = scale >= 1 ? 40 : 130;
    const ms = num(b.ms ?? 600, 'ms');
    return touch(
      finger('f1', [{ pts: arc(cx, cy, r0, r0 * scale, 0, 0), ms }]),
      finger('f2', [{ pts: arc(cx, cy, r0, r0 * scale, Math.PI, Math.PI), ms }]),
    );
  },
  // Two fingers turn by deg (positive = clockwise on screen) around x,y.
  rotate: async (b) => {
    const [cx, cy] = await at(b);
    const d = (num(b.deg, 'deg') * Math.PI) / 180;
    const ms = num(b.ms ?? 800, 'ms');
    return touch(
      finger('f1', [{ pts: arc(cx, cy, 80, 80, 0, d), ms }]),
      finger('f2', [{ pts: arc(cx, cy, 80, 80, Math.PI, Math.PI + d), ms }]),
    );
  },
  // Two fingers side by side drag vertically: map pitch (dy < 0 tilts the horizon in).
  tilt: async (b) => {
    const [cx, cy] = await at(b);
    const dy = num(b.dy ?? -150, 'dy');
    const ms = num(b.ms ?? 700, 'ms');
    return touch(
      finger('f1', [{ pts: line(cx - 50, cy, 0, dy), ms }]),
      finger('f2', [{ pts: line(cx + 50, cy, 0, dy), ms }]),
    );
  },
  // Map zoom out.
  twofingertap: async (b) => {
    const [cx, cy] = await at(b);
    return touch(
      finger('f1', [{ pts: [[cx - 40, cy]], ms: 60 }]),
      finger('f2', [{ pts: [[cx + 40, cy]], ms: 60 }]),
    );
  },
  quickzoom,
  type: async ({ text }) => {
    await need();
    // Android: into the focused field like the keyboard, which may cover it (then the field has
    // no element to find, and is gone from `tree`).
    if (ANDROID) return mobile('mobile: type', { text: String(text ?? '') });
    const el = await wd('GET', S('/element/active')).catch(() =>
      fail('no focused text field: tap the field first (check `tree` for a Field)'),
    );
    return wd('POST', S(`/element/${elementId(el)}/value`), {
      text: String(text ?? ''),
    });
  },
  ...(ANDROID ? android : ios),
};

// ---------- self-check (node bridge.mjs --selftest) ----------
if (process.argv.includes('--selftest')) {
  const xml = `<AppiumAUT><XCUIElementTypeApplication name="TB" label="TourenBuddy" visible="true" x="0" y="0" width="393" height="852">
    <XCUIElementTypeButton name="add" label="Add &amp; plan" enabled="false" visible="true" x="10" y="20" width="44" height="44"/>
    <XCUIElementTypeOther visible="true" x="0" y="0" width="1" height="1"/>
    <XCUIElementTypeStaticText label="hidden" visible="false" x="0" y="0" width="1" height="1"/>
  </XCUIElementTypeApplication></AppiumAUT>`;
  assert.equal(
    parseTree(xml),
    'Application "TourenBuddy" @0,0 393x852\nButton "Add & plan" @10,20 44x44 disabled',
  );
  const axml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy index="0" class="hierarchy" rotation="0" width="1080" height="2400">
    <android.widget.FrameLayout index="0" package="ch.tourenbuddy.app.dev" class="android.widget.FrameLayout" text="" content-desc="" clickable="false" enabled="true" bounds="[0,0][1080,2400]" displayed="true">
      <android.widget.Button index="0" class="android.widget.Button" text="" content-desc="Add &amp; plan" clickable="true" enabled="false" selected="false" bounds="[21,42][136,157]" displayed="true"/>
      <android.widget.EditText index="1" class="android.widget.EditText" text="qa@x.ch" content-desc="E-Mail" clickable="true" enabled="true" focused="true" bounds="[0,210][1080,336]" displayed="true"/>
      <android.widget.EditText index="5" class="android.widget.EditText" text="du@tourenbuddy.ch" content-desc="E-Mail-Adresse" clickable="true" showing-hint="true" hint="du@tourenbuddy.ch" bounds="[0,420][1080,546]" displayed="true"/>
      <android.widget.EditText index="6" class="android.widget.EditText" text="Passwort" content-desc="Passwort" clickable="true" showing-hint="true" bounds="[0,546][1080,672]" displayed="true"/>
      <android.widget.TextView index="2" class="android.widget.TextView" text="hidden" content-desc="" bounds="[0,0][10,10]" displayed="false"/>
      <android.view.ViewGroup index="3" class="android.view.ViewGroup" text="" content-desc="" clickable="false" bounds="[0,0][1080,100]" displayed="true"/>
    </android.widget.FrameLayout></hierarchy>`;
  assert.equal(
    parseTreeAndroid(axml, 2.625),
    'Button "Add & plan" @8,16 44x44 disabled\nEditText "E-Mail" value="qa@x.ch" @0,80 411x48 focused\n' +
      'EditText "E-Mail-Adresse" hint="du@tourenbuddy.ch" @0,160 411x48\nEditText "Passwort" @0,208 411x48',
  );
  assert.deepEqual(dpSize('Physical size: 1080x2400\n', 'Physical density: 420\n'), {
    k: 2.625,
    width: 411,
    height: 914,
  });
  assert.deepEqual(
    dpSize(
      'Physical size: 1080x2400\nOverride size: 720x1600\n',
      'Physical density: 420\nOverride density: 320\n',
    ),
    { k: 2, width: 360, height: 800 },
  );
  const a = arc(100, 100, 40, 80, 0, Math.PI / 2, 2);
  assert.deepEqual(
    a.map(([x, y]) => [r(x), r(y)]),
    [
      [140, 100],
      [142, 142],
      [100, 180],
    ],
  );
  const f = finger(
    'f1',
    [
      { pts: [[1, 2]], ms: 50 },
      { pts: line(0, 0, 10, 0, 2), ms: 100, pause: 90 },
    ],
    0,
  );
  assert.equal(
    f.actions.map((x) => x.type).join(' '),
    'pointerMove pointerDown pause pointerUp pause pointerMove pointerDown pointerMove pointerMove pointerUp',
  );
  assert.deepEqual(toPx([f], 1), [f]);
  // Android: one move per 20 ms tick along the whole polyline, the press held a tick first; a tap stays.
  const t = finger(
    'f1',
    [
      { pts: [[5, 5]], ms: 50 },
      {
        pts: [
          [0, 0],
          [10, 0],
          [10, 30],
        ],
        ms: 70,
      },
    ],
    20,
  ).actions;
  assert.equal(
    t.map((x) => x.type + (x.duration ?? '')).join(' '),
    'pointerMove0 pointerDown pause50 pointerUp pointerMove0 pointerDown pause20 pointerMove20 pointerMove20 pointerMove20 pointerMove20 pointerUp',
  );
  assert.deepEqual(
    t.filter((x) => x.type === 'pointerMove').map(({ x, y }) => [x, y]),
    [
      [5, 5],
      [0, 0],
      [5, 0],
      [10, 0],
      [10, 15],
      [10, 30],
    ],
  );
  const px = toPx([f], 2.625)[0].actions.filter((x) => x.type === 'pointerMove');
  assert.deepEqual(
    px.map(({ x, y }) => [x, y]),
    [
      [3, 5],
      [0, 0],
      [13, 0],
      [26, 0],
    ],
  );
  const tomb = (pid, app) =>
    `F DEBUG   : pid: ${pid}, ppid: 437, tid: ${pid}, name: enbuddy.app.dev  >>> ${app} <<<\n`;
  const java = (pid, app) => `E AndroidRuntime: Process: ${app}, PID: ${pid}\n`;
  const app = 'ch.tourenbuddy.app.dev';
  assert.equal(crashedPid(tomb(1225, 'com.google.android.bluetooth'), app), '');
  assert.equal(
    crashedPid(tomb(10032, app) + tomb(1225, 'com.google.android.bluetooth'), app),
    '10032',
  );
  assert.equal(crashedPid(tomb(9527, app) + java(10222, app), app), '10222');
  assert.equal(crashedPid(java(10222, app) + tomb(10301, app), app), '10301');
  assert.equal(crashedPid(tomb(1, 'chxtourenbuddyxappxdev'), app), ''); // dots are literal
  assert.throws(() => file('../src/x', '.png'));
  assert.throws(() => file('a/b/c', '.png'));
  console.log('selftest ok');
  process.exit(0);
}

// ---------- server ----------
const required = ANDROID ? { SERIAL, PACKAGE, TOKEN } : { UDID, BUNDLE_ID, TOKEN };
const envFile = ANDROID ? 'bridge-android.env' : 'bridge.env';
for (const [k, v] of Object.entries(required))
  if (!v) throw new Error(`${k} missing in ${envFile}`);
if (TOKEN.length < 16) throw new Error('TOKEN too short');
const tokenBuf = Buffer.from(TOKEN);
let queue = Promise.resolve(); // one command at a time: gestures must never interleave

http
  .createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const auth = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (auth.length !== tokenBuf.length || !timingSafeEqual(auth, tokenBuf))
      return send(401, { error: 'bad token' });
    const name = req.url.slice(1);
    const verb = Object.hasOwn(verbs, name) && verbs[name];
    if (req.method !== 'POST' || !verb)
      return send(404, { error: `verbs: ${Object.keys(verbs).join(' ')}` });
    let body = '';
    for await (const c of req)
      if ((body += c).length > 10_000) return send(413, { error: 'body too big' });
    let args;
    try {
      args = body ? JSON.parse(body) : {};
    } catch {
      return send(400, { error: 'body must be JSON' });
    }
    const job = queue.then(() => verb(args));
    queue = job.catch(() => {});
    try {
      const out = await job;
      const plain = out && typeof out === 'object' && !('stdout' in out) ? out : { ok: true };
      console.log(new Date().toISOString().slice(11, 19), name, JSON.stringify(args));
      send(200, plain);
    } catch (e) {
      console.log(new Date().toISOString().slice(11, 19), name, 'ERROR', e.message);
      send(e.status ?? 500, { error: e.message.split('\n')[0] });
    }
  })
  .listen(PORT, BIND, () =>
    console.log(
      `${ANDROID ? 'android' : 'ios'} bridge on ${BIND}:${PORT} → ${ANDROID ? SERIAL : UDID} (${ANDROID ? PACKAGE : BUNDLE_ID})`,
    ),
  );
