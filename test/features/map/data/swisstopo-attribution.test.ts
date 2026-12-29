import { readFileSync } from 'fs';
import { join } from 'path';

import { SWISSTOPO_ATTRIBUTION } from '@/features/map/data/swisstopo-styles';

// The Classic style is the map's other base map: its credit must match the map's own
// customAttribution, or switching base maps would show a second credit.
describe('SWISSTOPO_ATTRIBUTION', () => {
  it('should equal the credit the bundled Classic style states, byte for byte', () => {
    const style = JSON.parse(
      readFileSync(join(__dirname, '../../../../public/swisstopo_wmts_style.json'), 'utf8'),
    ) as { sources: Record<string, { attribution?: string }> };
    const credits = Object.values(style.sources).map((source) => source.attribution);

    expect(credits.length).toBeGreaterThan(0);
    expect(credits.every((credit) => credit === SWISSTOPO_ATTRIBUTION)).toBe(true);
  });
});
