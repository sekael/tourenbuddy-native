import { z } from 'zod';

import { parseRows } from '@/core/utils/parse-rows';

const schema = z
  .object({ id: z.string(), season: z.enum(['winter', 'summer']) })
  .transform((row) => ({ id: row.id, winter: row.season === 'winter' }));

describe('parseRows', () => {
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));

  it('should leave out a row with a value this build does not know, and keep the others', () => {
    const rows = [
      { id: 'a', season: 'winter' },
      { id: 'b', season: 'monsoon' },
      { id: 'c', season: 'summer' },
    ];

    expect(parseRows(schema, rows)).toEqual([
      { id: 'a', winter: true },
      { id: 'c', winter: false },
    ]);
  });

  it('should leave out a row that is not an object at all', () => {
    expect(parseRows(schema, [null, 'x', { id: 'a', season: 'winter' }])).toHaveLength(1);
  });

  it('should read no rows as an empty list', () => {
    expect(parseRows(schema, null)).toEqual([]);
    expect(parseRows(schema, undefined)).toEqual([]);
  });
});
