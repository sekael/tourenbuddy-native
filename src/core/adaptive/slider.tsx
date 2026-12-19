import type { ComponentType } from 'react';

/** A native slider's track, as the Material slider row hands it over (`list.tsx`). */
export type TrackSliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** The track and thumb's colour. */
  tint: string;
  /** What TalkBack reads: the title and the value. */
  label: string;
  onValueChange: (value: number) => void;
  /** The finger is lifted (a tap ends at once). */
  onValueChangeFinished: () => void;
};

/**
 * The web: none, so its Material row keeps the stepper (the web app draws its own settings in
 * `presentation/web/`). Android has Material 3's (`slider.android.tsx`).
 */
export const TrackSlider: ComponentType<TrackSliderProps> | null = null;
