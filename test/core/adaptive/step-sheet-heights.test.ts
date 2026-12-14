import { stepSheetHeightsFor } from '@/core/adaptive/sheet';

describe('stepSheetHeightsFor', () => {
  it('should keep the heights at the standard text size and below', () => {
    expect(stepSheetHeightsFor(1)).toEqual([0.4, 0.6]);
    expect(stepSheetHeightsFor(0.85)).toEqual([0.4, 0.6]);
  });

  it('should grow the small height with a larger text, never up to the medium one', () => {
    expect(stepSheetHeightsFor(1.3)[0]).toBeCloseTo(0.52);
    expect(stepSheetHeightsFor(1.5)).toEqual([0.55, 0.6]);
    expect(stepSheetHeightsFor(3)).toEqual([0.55, 0.6]);
  });
});
