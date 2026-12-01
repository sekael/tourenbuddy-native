import { stubGlobal, unstubAllGlobals } from '../../../../support/globals';
import {
  capped,
  densify,
  getTrackProfile,
} from '@/features/tours/data/services/swisstopo-profile-service';

describe('swisstopoProfileService', () => {
  beforeEach(() => {
    stubGlobal('fetch', jest.fn());
  });

  afterEach(() => {
    unstubAllGlobals();
  });

  it('should add points to a long straight leg so the terrain between counts', () => {
    // ~770 m along a parallel → 31 stretches of at most 25 m.
    const line = densify([
      [8, 46],
      [8.01, 46],
    ]);
    expect(line).toHaveLength(32);
    expect(line.at(-1)).toEqual([8.01, 46]);
  });

  it('should thin a long recording to what the service takes, keeping both ends', () => {
    const line = Array.from({ length: 12_345 }, (_, i) => [8 + i * 1e-5, 46] as [number, number]);
    const thinned = capped(line);
    expect(thinned).toHaveLength(5000);
    expect(thinned[0]).toEqual(line[0]);
    expect(thinned.at(-1)).toEqual(line.at(-1));
    expect(capped(line.slice(0, 3))).toEqual(line.slice(0, 3));
  });

  it('should ask for at most 5000 points', async () => {
    jest.mocked(fetch).mockResolvedValueOnce(new Response('[]', { status: 200 }));
    const line = Array.from({ length: 9000 }, (_, i) => [8.3 + i * 1e-5, 46.3] as [number, number]);
    await getTrackProfile(line);
    const [url, init] = jest.mocked(fetch).mock.calls[0]!;
    expect(String(url)).toContain('nb_points=5000');
    expect(JSON.parse(String(init!.body)).coordinates).toHaveLength(5000);
  });

  it('should give no profile when the service fails, and ask again next time', async () => {
    jest.mocked(fetch).mockResolvedValueOnce(new Response('busy', { status: 503 }));
    expect(
      await getTrackProfile([
        [8.2, 46.2],
        [8.2001, 46.2],
      ]),
    ).toBeNull();
    jest.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { dist: 0, alts: { COMB: 1000 } },
          { dist: 7.7, alts: { COMB: null } },
        ]),
        { status: 200 },
      ),
    );
    const profile = await getTrackProfile([
      [8.2, 46.2],
      [8.2001, 46.2],
    ]);
    // A station without a height takes its neighbour's.
    expect(profile!.heights).toEqual([1000, 1000]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
