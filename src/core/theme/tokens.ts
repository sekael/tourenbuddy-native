import { Platform } from 'react-native';

/**
 * Design tokens, mapped from the Vue app's `tokens.css` (D12: brand-seeded static scheme, light
 * only). Two tiers: `palette` holds raw values and is read only by this file; components use the
 * semantic `color` roles, so a later dark scheme reassigns roles, not components.
 */
const palette = {
  white: '#ffffff',
  slate50: '#f8fafc',
  slate100: '#f1f5f9',
  slate200: '#e2e8f0',
  slate300: '#cbd5e1',
  slate600: '#475569',
  slate900: '#0f172a',
  blue50: '#eff6ff',
  blue100: '#dbeafe',
  blue200: '#bfdbfe',
  blue600: '#2563eb',
  blue700: '#1d4ed8',
  blue900: '#1e3a8a',
  red300: '#fca5a5',
  red600: '#dc2626',
  gray800: '#1f2937',
  green300: '#86efac',
  green800: '#166534',
  amber500: '#f59e0b',
  amber700: '#b45309',
  // The SLF avalanche danger scale (European Avalanche Warning Services' colours).
  slfLow: '#ccff66',
  slfModerate: '#ffff00',
  slfConsiderable: '#ff9900',
  slfHigh: '#ff0000',
  black: '#000000',
} as const;

const IOS = Platform.OS === 'ios';

export const color = {
  primary: palette.blue600,
  /** Words and glyphs on a brand-blue fill (the profile's avatar). */
  onPrimary: palette.white,
  // Tonal controls: one step stronger than surfaceVariant, so they stand off white and tinted fills.
  secondaryContainer: palette.blue100,
  secondaryContainerPressed: palette.blue200,
  onSecondaryContainer: palette.blue900,
  // Floating controls over the map (Android and web): brand blue with white glyphs.
  fab: palette.blue700,
  onFab: palette.white,
  /**
   * A picked ski route on the map: the drawing pen's dark slate, no activity's colour and none of
   * swisstopo's blue routes (owner, 2026-11-24; the PWA's orange read as the glider's).
   */
  trailHighlight: palette.gray800,
  /** A blue glass chip (iOS, a layer switch that's on): blue enough for white glyphs over snow. */
  fabGlass: 'rgba(29, 78, 216, 0.7)',
  /**
   * The tint of the map's controls in Liquid Glass (iOS: the capsule, search and the map button):
   * 60 % blue, so the map still shows through as through the tab bar and the white glyphs and
   * words (with `onGlassShadow`) read over snow.
   */
  fabGlassTint: 'rgba(29, 78, 216, 0.6)',
  /** Lifts white glyphs off clear glass over bright snow and glacier. */
  onGlassShadow: 'rgba(15, 23, 42, 0.55)',
  /** A line between actions on the blue capsule. */
  onFabDivider: 'rgba(255, 255, 255, 0.45)',
  /** An area marked on the map (an offline region): the app's blue, faint enough to read through. */
  areaFill: 'rgba(37, 99, 235, 0.12)',
  /** Under the user's own dot on the map, so its white ring stands off snow and paper-white. */
  dotShadow: 'rgba(15, 23, 42, 0.35)',
  /** Clear glass over the map, breathed with the app's blue (iOS round map controls). */
  glassTint: 'rgba(37, 99, 235, 0.12)',
  background: palette.white,
  // iOS text in the system's label colours, as the SwiftUI lists beside it (light only for now).
  onBackground: IOS ? '#000000' : palette.slate900,
  surface: palette.slate50,
  /** Behind grouped content the app draws itself, as behind the system's grouped lists. */
  groupedBackground: IOS ? '#F2F2F7' : palette.slate50,
  onSurface: IOS ? '#000000' : palette.slate900,
  surfaceVariant: palette.blue50,
  // The system's secondary grey at its higher-contrast step, to keep 4.5:1 on every surface.
  onSurfaceVariant: IOS ? '#6C6C70' : palette.slate600,
  neutralContainer: palette.slate100,
  divider: palette.slate200,
  /** Borders of text fields, days outside the month (iOS: the system separator grey). */
  outlineVariant: IOS ? '#C6C6C8' : palette.slate300,
  error: palette.red600,
  success: palette.green800,
  /** Needs the user's eye, nothing broke (a number an import couldn't add); 4.5:1 on white. */
  warning: palette.amber700,
  /**
   * A day's status for a tour (#88): its dot, the icons of the conditions behind it, the limits'
   * sliders. Dark green, bright amber and red stand apart in lightness as well as hue, so mixed
   * never reads as poor, even on a small dot (owner, 2026-12-18, O-6).
   */
  statusGood: palette.green800,
  statusMixed: palette.amber500,
  statusPoor: palette.red600,
  /**
   * Avalanche danger levels 1–5 as SLF colours them, and the text on each (#88). Level 5 is SLF's
   * red/black chequer: red with a dark edge here.
   */
  danger1: palette.slfLow,
  danger2: palette.slfModerate,
  danger3: palette.slfConsiderable,
  danger4: palette.slfHigh,
  danger5: palette.slfHigh,
  /** Text on every level: black holds 4.5:1 on all five (white or slate on SLF red would not). */
  onDanger: palette.black,
  /** Text over photos, under `scrim`. */
  onContrast: palette.white,
  /** Secondary text over a photo (a tagline under its heading). */
  onContrastVariant: 'rgba(255, 255, 255, 0.85)',
  /** An error and a confirmation over a photo, under its scrim: light enough for 4.5:1 there. */
  errorOnContrast: palette.red300,
  successOnContrast: palette.green300,
  /** A tonal button over a photo (Android): frosted white, the photo still showing through. */
  contrastContainer: 'rgba(255, 255, 255, 0.2)',
  contrastContainerPressed: 'rgba(255, 255, 255, 0.32)',
  backdrop: 'rgba(15, 23, 42, 0.35)',
  /** Darkens a photo from top to bottom so text over it stays legible. */
  scrim: 'linear-gradient(rgba(0, 0, 0, 0.35), rgba(0, 0, 0, 0.6))',
  /**
   * The welcome screen's photo: a touch darker under the clock, clear through the summit, then deep
   * slate under the words and buttons at the bottom, so white text holds over snow.
   */
  scrimBottom:
    'linear-gradient(rgba(15, 23, 42, 0.35) 0%, rgba(15, 23, 42, 0) 18%, rgba(15, 23, 42, 0) 32%, rgba(15, 23, 42, 0.6) 56%, rgba(15, 23, 42, 0.88) 100%)',
  /**
   * The sign-in forms' photo: the summit still showing at the top, then deep slate from a third
   * down, where the form sits and where it scrolls to above the keyboard, so white words hold.
   */
  scrimForm:
    'linear-gradient(rgba(15, 23, 42, 0.4) 0%, rgba(15, 23, 42, 0.15) 14%, rgba(15, 23, 42, 0.6) 34%, rgba(15, 23, 42, 0.82) 58%, rgba(15, 23, 42, 0.9) 100%)',
} as const;

/** 4-point scale. */
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 10, md: 20, lg: 28, pill: 9999 } as const;

/**
 * iOS uses the system font (D11), so `fontFamily` stays unset there. Android embeds Inter at build
 * time; web loads it at startup and falls back to the system stack until it arrives.
 */
const fontFamily = Platform.select({
  android: 'Inter',
  web: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
});

/**
 * Headings use medium (500), not bold, as in the Vue app; on iOS semibold and the system font's own
 * tracking (it tightens large sizes itself), so they read as the SwiftUI headings beside them.
 */
export const type = {
  /** The product name over the sign-in photo. */
  display: {
    fontFamily,
    fontSize: 40,
    lineHeight: 46,
    fontWeight: IOS ? '700' : '600',
    letterSpacing: IOS ? 0 : -1.2,
  },
  title: {
    fontFamily,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: IOS ? '600' : '500',
    letterSpacing: IOS ? 0 : -0.5,
  },
  /** A heading within a page's text: a help page's sections, set above the body (#88 follow-up). */
  heading: { fontFamily, fontSize: 20, lineHeight: 26, fontWeight: IOS ? '600' : '500' },
  body: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '400' },
  label: { fontFamily, fontSize: 16, lineHeight: 20, fontWeight: '500' },
  caption: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '400' },
  /** A row's small print: where a value comes from (a condition's source, #88 follow-up). */
  note: { fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '400' },
  /** A chart's axis: the months under a season (the PWA's 10 px). */
  axis: { fontFamily, fontSize: 11, lineHeight: 14, fontWeight: '400' },
} as const;

/** Emphasis within running text: an email address, the active tab's label. */
export const strong = { fontWeight: '600' } as const;

/** Text in fields. No line height: on iOS it pushes a single-line field's text off centre. */
export const fieldType = {
  body: { fontFamily, fontSize: type.body.fontSize },
  /** The sign-in code: large digits, spaced apart. */
  code: { fontFamily, fontSize: 24, letterSpacing: space.xs },
} as const;

/** Lifts text off a photo, together with `color.scrim`. */
export const textShadow = {
  textShadowColor: 'rgba(0, 0, 0, 0.4)',
  textShadowOffset: { width: 0, height: 2 },
  textShadowRadius: 8,
} as const;

export const size = {
  icon: 24,
  /** Minimum touch target (Apple 44 pt, Material 48 dp). */
  touch: 48,
  fab: 56,
  /** A floating control over the map (glass on iOS): compact, still a full touch target. */
  mapControl: 44,
  /** The round initial beside who the user is (the profile's first row), as in Settings. */
  avatar: 48,
  /** Widest a form or an account card gets on a tablet or a desktop window. */
  form: 400,
  /** Outline of a text field. */
  fieldBorder: 1.5,
  /** The web's side panel beside the map. */
  panel: 420,
} as const;

/** Material's opacity for disabled controls. */
export const opacity = { disabled: 0.38 } as const;

/** Calm and unhurried. Durations in ms; Material and web use them, iOS animates natively. */
export const motion = {
  short: 200,
  medium: 320,
  /** Delay between menu items unfolding one after another. */
  stagger: 40,
  /** Travel for anything gliding in. */
  offset: 12,
  pressScale: 0.97,
} as const;

export const shadow = {
  /** Under a glyph on clear glass (text shadow, iOS layer shadow). */
  glyph: { offset: { width: 0, height: 1 }, radius: 3 },
  md: '0 2px 4px rgba(23, 37, 84, 0.04), 0 8px 20px -4px rgba(23, 37, 84, 0.14)',
  lg: '0 4px 8px rgba(23, 37, 84, 0.04), 0 16px 40px -8px rgba(23, 37, 84, 0.22)',
} as const;

/** Window widths (dp) where the layout changes: phone below `medium`, desktop from `expanded`. */
export const breakpoint = { medium: 600, expanded: 1024 } as const;
