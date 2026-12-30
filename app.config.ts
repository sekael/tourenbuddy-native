import type { ConfigContext, ExpoConfig } from 'expo/config';
import { type ConfigPlugin, withGradleProperties } from 'expo/config-plugins';
import { existsSync } from 'node:fs';

import { version } from './package.json';

// Three apps that install side by side: the store app, the acceptance stage's (UAT, #130; TestFlight
// and Play testing against the UAT backend) and the development build. UAT's name starts with UAT:
// home screens cut long names off, and the two must not be mixed up.
const variants = {
  prod: {
    id: 'ch.tourenbuddy.app',
    name: 'TourenBuddy',
    scheme: 'tourenbuddy',
    host: 'tourenbuddy.ch',
  },
  uat: {
    id: 'ch.tourenbuddy.app.uat',
    name: 'UAT TourenBuddy',
    scheme: 'tourenbuddy-uat',
    host: 'uat.tourenbuddy.ch',
  },
  dev: {
    id: 'ch.tourenbuddy.app.dev',
    name: 'TourenBuddy Dev',
    scheme: 'tourenbuddy-dev',
    host: 'tourenbuddy.ch',
  },
};
// Anything but APP_VARIANT=prod or uat builds the dev identity, so a local build never takes a store
// identity by accident. Switching variants changes the bundle id: run `npx expo prebuild --clean`.
const requested = process.env.APP_VARIANT;
const variant = requested === 'prod' || requested === 'uat' ? requested : 'dev';
const { id, name, scheme, host } = variants[variant];
/** Built for the stores' test tracks or the stores: the prod and UAT apps. */
const release = variant !== 'dev';
// Android push (FCM): the Firebase app file for all identities, kept out of this public repository.
// EAS cloud builds get it from the file variable GOOGLE_SERVICES_JSON. Local release builds
// (release.yml, the Mac) set that variable to the file's path, as they copy the project without its
// ignored files; other Mac builds read it from the project root. Without it Android gets no push
// token and the app shows push as unavailable.
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ??
  (existsSync('./google-services.json') ? './google-services.json' : undefined);

const interFaces = (
  [
    ['400Regular', 400],
    ['500Medium', 500],
    ['600SemiBold', 600],
  ] as const
).map(([face, weight]) => ({
  path: `./node_modules/@expo-google-fonts/inter/${face}/Inter_${face}.ttf`,
  weight,
}));

// Android release builds on 16 GB (the GitHub runner, release.yml) run out of memory: R8 shrinks
// the app inside the Gradle JVM while reanimated's C++ compiles in parallel, and Kotlin's separate
// compile daemon holds a heap of its own. Fewer Gradle tasks at once and Kotlin compiled inside
// Gradle's JVM keep the peak down; that JVM then needs more than the template's 2 GB heap and
// 512 MB metaspace (R8 needs the heap, the Kotlin compiler's classes the metaspace). EAS's workers
// set the JVM's memory themselves; local builds take it from here.
// ponytail: 2 workers trades build time for memory; raise it once a runner build shows headroom.
const buildMemoryLimits: Record<string, string> = {
  'org.gradle.jvmargs': '-Xmx4g -XX:MaxMetaspaceSize=1536m',
  'org.gradle.workers.max': '2',
  'kotlin.compiler.execution.strategy': 'in-process',
};

// Replaces a key the template or a plugin already set, so the file keeps one line per key.
const withBuildMemoryLimits: ConfigPlugin = (config) =>
  withGradleProperties(config, (mod) => {
    for (const [key, value] of Object.entries(buildMemoryLimits)) {
      const existing = mod.modResults.find((p) => p.type === 'property' && p.key === key);
      if (existing?.type === 'property') existing.value = value;
      else mod.modResults.push({ type: 'property', key, value });
    }
    return mod;
  });

const appConfig = ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name,
  slug: 'tourenbuddy',
  // The EAS project (every variant builds from it); `eas init` cannot write to a dynamic config.
  owner: 'tourenbuddy',
  extra: { eas: { projectId: '5478edce-0f81-4ad6-bc78-a9d1e058e89e' } },
  version,
  scheme,
  icon: './assets/images/icon.png',
  // D12: light only at launch. Same white as the launch screen, so launch hands over without a flash.
  userInterfaceStyle: 'light',
  backgroundColor: '#ffffff',
  ios: {
    bundleIdentifier: id,
    // The team the association file names; without it a Simulator build has none and never matches.
    appleTeamId: 'R26MV7TAH3',
    // iPhone only (UIDeviceFamily 1): iPad runs it in iPhone mode and the store needs no iPad
    // screenshots. Adding iPad later is allowed; removing it after a release is not.
    supportsTablet: false,
    // iOS 26 Liquid Glass icon from Icon Composer (layers in Assets/; open it there to fine-tune).
    // The system renders the dark, tinted and clear variants from it.
    icon: './assets/images/AppIcon.icon',
    config: { usesNonExemptEncryption: false },
    // Passkeys for the variant's host, which lists the apps in
    // /.well-known/apple-app-site-association (public/). Dev builds read that file from the domain instead of Apple's day-long CDN cache.
    associatedDomains: [
      `webcredentials:${host}${release ? '' : '?mode=developer'}`,
      // Universal Links (deep-links): notification links and app paths on that host.
      `applinks:${host}${release ? '' : '?mode=developer'}`,
    ],
    // Privacy manifest (D4): no tracking; what the account holds, linked to the user, for the app's
    // function only (#346 section 9). Expo merges the plugins' own manifests into it. The API
    // reasons: user defaults, file timestamps and boot time are React Native's own
    // (`scripts/cocoapods/privacy_manifest_utils.rb`); disk space is the outbox's and the offline
    // maps' free-space check (`Paths.availableDiskSpace`).
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [
        'EmailAddress',
        'Name',
        'PhoneNumber',
        'Contacts',
        'PhotosorVideos',
        'OtherUserContent',
        'DeviceID',
      ].map((type) => ({
        NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
        NSPrivacyCollectedDataTypeLinked: true,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
          NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1'],
        },
      ],
    },
    infoPlist: {
      // My location (user-location): asked on the first press of the map's button, while in use
      // only; localized through `locales` below.
      NSLocationWhenInUseUsageDescription:
        'TourenBuddy shows where you are on the map when you tap My location. Your position stays on your device.',
      // The languages the app speaks, so screens iOS draws inside the app (the photo crop, system
      // buttons) follow it in German too; without them UIKit falls back to English (#90).
      CFBundleLocalizations: ['en', 'de'],
      // WhatsApp from a contact (contact-phone): `canOpenURL` needs the scheme declared.
      LSApplicationQueriesSchemes: ['whatsapp'],
      // The file picker offers `.gpx` (Files): GPX is not a system type, so it is declared here.
      UTImportedTypeDeclarations: [
        {
          UTTypeIdentifier: 'com.topografix.gpx',
          UTTypeDescription: 'GPS Exchange Format',
          UTTypeConformsTo: ['public.xml'],
          UTTypeTagSpecification: {
            'public.filename-extension': ['gpx'],
            'public.mime-type': ['application/gpx+xml'],
          },
        },
      ],
    },
  },
  // Usage strings in both languages (Phase 4): InfoPlist.strings per locale. Nested under "ios":
  // top-level keys also go to Android's strings.xml, where release lint rejects them.
  locales: {
    en: './assets/locales/ios/en.json',
    de: './assets/locales/ios/de.json',
  },
  android: {
    package: id,
    googleServicesFile,
    // The heart of pins inside the 66 dp safe zone, over the Dom's contour lines (swissALTI3D,
    // © swisstopo) in dawn light; the monochrome one for themed icons.
    adaptiveIcon: {
      foregroundImage: './assets/images/adaptive-icon.png',
      backgroundImage: './assets/images/adaptive-icon-background.png',
      monochromeImage: './assets/images/adaptive-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: true,
    // App Links (deep-links): the variant's host opens the app, verified by
    // public/.well-known/assetlinks.json. Android can't exclude paths as the iOS association file
    // does, so it claims the root (notification links) and the app's own first path segments
    // (APP_PATHS in src/core/links/resolve.ts); the legal pages stay in the browser.
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        category: ['BROWSABLE', 'DEFAULT'],
        data: [
          { scheme: 'https', host, path: '/' },
          ...[
            'calendar',
            'contacts',
            'profile',
            'tours',
            'tour',
            'contact',
            'inbox',
            'tour-overlaps',
          ].map((segment) => ({
            scheme: 'https',
            host,
            pathPrefix: `/${segment}`,
          })),
        ],
      },
    ],
    // expo-file-system's plugin asks for these; the app only uses its own files. The template's
    // "display over other apps" serves React Native's dev overlays, so only dev builds keep it.
    // What release builds declare is reviewed against permissions.json.
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      // The system contact picker needs no Contacts permission; the app uses no microphone (#346
      // section 1, "Out of scope"). Location only while in use, for the map's My location (MapLibre
      // declares fine and coarse): never in the background.
      'android.permission.READ_CONTACTS',
      'android.permission.WRITE_CONTACTS',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.RECORD_AUDIO',
      ...(release ? ['android.permission.SYSTEM_ALERT_WINDOW'] : []),
      // Unused (owner, 2026-12-14): expo-secure-store's biometric unlock (the app never asks for it;
      // passkeys are iOS-only) and expo-application's install referrer (never read). Kept, as the
      // app uses them: netinfo's Wi-Fi state (online/offline) and the launchers' badge permissions
      // (expo-notifications' ShortcutBadger: the inbox count on the app icon).
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
    ],
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    // One web bundle, not a chunk per route: a sheet opened after the connection drops must still
    // load (the web keeps no offline copy, D8, but what it shows stays usable).
    ['expo-router', { asyncRoutes: { web: false } }],
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 160,
        backgroundColor: '#ffffff',
        // iOS: the sign-in photo across the whole screen, cropped as the sign-in screen crops it, so
        // a signed-out launch hands over to sign-in in place. A 256-colour PNG of
        // `sign-in-portrait.webp` (the plugin takes PNG only; a full-colour one is 6 MB). Android
        // 12+ can only show an icon at launch, so it keeps the one above.
        ios: {
          image: './assets/images/launch-screen.png',
          enableFullScreenImage_legacy: true,
          resizeMode: 'cover',
        },
      },
    ],
    // Per-app language in system settings. "de" covers every German region; the app maps it to de-CH.
    ['expo-localization', { supportedLocales: ['en', 'de'] }],
    // Android: ARM only. Every phone is ARM; x86 is for Intel emulators and some Chromebooks. Halves
    // the release build's C++ work (build time and disk on the GitHub runner); `expo run:android`
    // builds the connected device's ABI anyway.
    [
      'expo-build-properties',
      {
        ios: { deploymentTarget: '26.0' },
        android: { buildArchs: ['armeabi-v7a', 'arm64-v8a'] },
      },
    ],
    // The session lives in the Keychain and Keystore; no biometrics, so no Face ID usage string.
    ['expo-secure-store', { faceIDPermission: false }],
    // D11: Inter on Android, embedded at build time so the first frame already uses it. iOS uses
    // the system font; web loads Inter at startup (src/core/theme/load-fonts.web.ts).
    ['expo-font', { android: { fonts: [{ fontFamily: 'Inter', fontDefinitions: interFaces }] } }],
    // The native map (D6) and the offline database (D9). Android: "My location" through Google Play
    // services' fused location (fast first fix, as on iOS, and the emulator's location); devices
    // without Play services fall back to the library's GPS/network engine.
    ['@maplibre/maplibre-react-native', { android: { locationEngine: 'google' } }],
    'expo-sqlite',
    'expo-sharing',
    // Push (D11): the APNs entitlement; the environment follows the signing profile. Android: the
    // status bar's icon (white mountains, Material's landscape: the system draws only its shape)
    // and the channel pushes go to, created by the root layout.
    [
      'expo-notifications',
      {
        color: '#2563eb',
        icon: './assets/images/notification-icon.png',
        defaultChannel: 'default',
      },
    ],
    // The system contact picker runs out of process and never asks for the Contacts permission.
    // App Store Connect still rejects a binary without the usage string, as the library links the
    // Contacts APIs (ITMS-90683): localized through `locales` above. Android: blockedPermissions.
    [
      'expo-contacts',
      {
        contactsPermission:
          'TourenBuddy imports the contacts you pick into your contacts in TourenBuddy.',
      },
    ],
    // Photo attachments: the usage strings are localized through `locales` above.
    [
      'expo-image-picker',
      {
        photosPermission: 'TourenBuddy adds the photos you choose to a tour as attachments.',
        cameraPermission: 'TourenBuddy takes a photo to attach to a tour.',
        microphonePermission: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
});

// A plugin function can't go in `plugins` (strings and tuples only), so it wraps the config here.
// Release builds (R8) are the prod and UAT apps; dev builds keep Gradle's defaults and full speed.
export default (context: ConfigContext): ExpoConfig =>
  release ? withBuildMemoryLimits(appConfig(context)) : appConfig(context);
