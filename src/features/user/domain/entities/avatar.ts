/**
 * Who a user looks like (#90): a profile picture (its storage path) or an emoji; neither, and the
 * app shows their initials.
 */
export type Avatar = { path: string | null; emoji: string | null };

/**
 * The emoji offered as an avatar, drawn by the platform's own emoji font (Apple's on iOS, Google's
 * on Android and in most browsers): the outdoors first.
 */
export const AVATAR_EMOJIS = [
  '🏔️',
  '⛰️',
  '🥾',
  '🧗',
  '⛷️',
  '🏂',
  '🚵',
  '🏃',
  '🚶',
  '🧭',
  '⛺',
  '🏕️',
  '🌲',
  '🌄',
  '❄️',
  '☀️',
  '🦌',
  '🐐',
  '🦅',
  '🦊',
  '🐻',
  '🐿️',
  '🐾',
  '🍫',
] as const;
