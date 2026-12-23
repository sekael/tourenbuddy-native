import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle as SvgCircle } from 'react-native-svg';

import { Text } from './text';

const RING = 40;
const RING_RADIUS = 17;
const RING_MAX_SCALE = 1.6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * A score out of 100: a ring in its colour, filled to the score, the number inside (O-22); its
 * track a pale shade of the same colour, as the iOS system gauge draws it.
 * Rows on iOS have that gauge (`list.ios.tsx`); app-drawn content has this one on every platform.
 */
export function ScoreRing({
  value,
  color: tint,
  label,
}: {
  value: number;
  color: string;
  label: string;
}) {
  const filled = (Math.min(Math.max(value, 0), 100) / 100) * RING_LENGTH;
  // Growing with the text size, up to 1.6× (round 12, F-G19-score-digits-small-large-text).
  const scale = Math.min(Math.max(useWindowDimensions().fontScale, 1), RING_MAX_SCALE);
  const side = RING * scale;
  return (
    <View style={[styles.ring, { width: side, height: side }]} role="img" aria-label={label}>
      <Svg
        width={side}
        height={side}
        viewBox={`0 0 ${RING} ${RING}`}
        style={StyleSheet.absoluteFill}
      >
        <SvgCircle
          cx={RING / 2}
          cy={RING / 2}
          r={RING_RADIUS}
          stroke={tint}
          strokeOpacity={0.25}
          strokeWidth={3}
          fill="none"
        />
        {filled > 0 ? (
          <SvgCircle
            cx={RING / 2}
            cy={RING / 2}
            r={RING_RADIUS}
            stroke={tint}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${RING_LENGTH}`}
            fill="none"
            transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          />
        ) : null}
      </Svg>
      <Text variant="caption" style={styles.ringText} maxFontSizeMultiplier={RING_MAX_SCALE}>
        {String(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringText: { fontVariant: ['tabular-nums'], fontWeight: '600' },
});
