import { Host, Slider } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { StyleSheet } from 'react-native';

import { color, size } from '@/core/theme/tokens';

import type { TrackSliderProps } from './slider';

const NONE = 'transparent';

/**
 * Android (O-16): Material 3's slider in the row's colour. It snaps to the step, without its tick
 * marks: a limit has up to 50 steps, a dotted track.
 */
export function TrackSlider({
  value,
  min,
  max,
  step,
  tint,
  label,
  onValueChange,
  onValueChangeFinished,
}: TrackSliderProps) {
  return (
    <Host style={styles.host}>
      <Slider
        value={value}
        min={min}
        max={max}
        // Compose counts the stops between the ends.
        steps={step ? Math.max(0, Math.round((max - min) / step) - 1) : 0}
        colors={{
          thumbColor: tint,
          activeTrackColor: tint,
          inactiveTrackColor: color.neutralContainer,
          activeTickColor: NONE,
          inactiveTickColor: NONE,
        }}
        onValueChange={onValueChange}
        onValueChangeFinished={onValueChangeFinished}
        modifiers={[semantics({ contentDescription: label })]}
      />
    </Host>
  );
}

const styles = StyleSheet.create({ host: { flex: 1, height: size.touch } });
