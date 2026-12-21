import { act, renderHook } from '@testing-library/react-native';

import { sessionUser } from '@/core/auth/session-user';
import { clearCached, getCached, putCached } from '@/core/offline/entity-cache';
import { fetchBulletin } from '@/features/conditions/data/bulletin-service';
import { fetchForecasts, type ForecastPoint } from '@/features/conditions/data/forecast-service';
import type { Bulletin, Forecast } from '@/features/conditions/domain/conditions';
import {
  bulletinDue,
  STALE_MS,
  useConditionsStore,
  useTourConditions,
} from '@/features/conditions/presentation/stores/conditions-store';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

import { TOUR_FILL } from '../../../fixtures/tour-fill';

jest.mock('@/features/conditions/data/forecast-service', () => ({
  ...jest.requireActual('@/features/conditions/data/forecast-service'),
  fetchForecasts: jest.fn(),
}));
jest.mock('@/features/conditions/data/bulletin-service', () => ({ fetchBulletin: jest.fn() }));

const forecasts = jest.mocked(fetchForecasts);
const bulletins = jest.mocked(fetchBulletin);

const FORECAST: Forecast = { days: [] };
const NOON = Date.parse('2026-12-17T11:00:00Z');
const BULLETIN: Bulletin = {
  day: '2026-12-17',
  published: '2026-12-17T07:00:00Z',
  nextUpdate: '2026-12-17T16:00:00Z',
  regions: {},
};

const tour = (id: string, overrides: Partial<Tour> = {}): Tour => ({
  ...TOUR_FILL,
  id,
  userId: 'u1',
  plannedDate: null,
  goal: { lng: 8.07, lat: 46.23 },
  name: id,
  partnerIds: [],
  tourTypes: ['hiking'],
  elevation: 3000,
  gpxFilepath: null,
  description: null,
  seasons: null,
  startPoint: null,
  endPoint: null,
  equipment: null,
  notes: null,
  completed: false,
  ...overrides,
});

/** Every place asked for, as `lat,lng`. */
const asked = () =>
  forecasts.mock.calls.flatMap(([points]) =>
    (points as ForecastPoint[]).map((p) => `${p.lat},${p.lng}`),
  );

let now = NOON;

beforeEach(async () => {
  await clearCached('conditions-2:u1');
  now = NOON;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  useConditionsStore.getState().clear();
  useToursStore.setState({ tours: [] });
  sessionUser.setState({ id: 'u1' });
  forecasts.mockReset().mockImplementation(async (points) => points.map(() => FORECAST));
  bulletins.mockReset().mockResolvedValue(BULLETIN);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  useConditionsStore.getState().clear();
  jest.restoreAllMocks();
});

describe('bulletinDue', () => {
  const entry = (nextUpdate: string | null) => ({
    bulletin: { ...BULLETIN, nextUpdate },
    at: NOON,
  });

  it('should follow the time SLF names for its next bulletin', () => {
    expect(bulletinDue(entry('2026-12-17T16:00:00Z'), Date.parse('2026-12-17T15:59:00Z'))).toBe(
      false,
    );
    expect(bulletinDue(entry('2026-12-17T16:00:00Z'), Date.parse('2026-12-17T16:00:00Z'))).toBe(
      true,
    );
  });

  it('should fall back to 08:00 and 17:00 when SLF names none', () => {
    const at = new Date(NOON);
    const before17 = new Date(at);
    before17.setHours(16, 59, 0, 0);
    const after17 = new Date(at);
    after17.setHours(17, 0, 0, 0);
    const entryAt = { bulletin: { ...BULLETIN, nextUpdate: null }, at: new Date(at).setHours(12) };
    expect(bulletinDue(entryAt, before17.getTime())).toBe(false);
    expect(bulletinDue(entryAt, after17.getTime())).toBe(true);
  });
});

describe('refresh', () => {
  it('should ask for the open tours’ places only: a ski tour’s start and end too, nothing for a done one', async () => {
    useToursStore.setState({
      tours: [
        tour('hike'),
        tour('ski', {
          tourTypes: ['skitour'],
          goal: { lng: 8.07, lat: 46.23 },
          startPoint: { lng: 8.056, lat: 46.196 },
          endPoint: { lng: 8.03, lat: 46.25 },
        }),
        tour('done', { goal: { lng: 9, lat: 47 }, completed: true }),
      ],
    });
    await useConditionsStore.getState().refresh();
    // The two goals are one place: asked for once.
    expect(asked()).toEqual(['46.23,8.07', '46.196,8.056', '46.25,8.03']);
    expect(bulletins).toHaveBeenCalledTimes(1);
  });

  it('should fetch nothing again within 6 hours, then everything once they are over', async () => {
    useToursStore.setState({ tours: [tour('a')] });
    await useConditionsStore.getState().refresh();
    now = NOON + STALE_MS - 60_000;
    await useConditionsStore.getState().refresh();
    expect(forecasts).toHaveBeenCalledTimes(1);
    now = NOON + STALE_MS + 60_000;
    await useConditionsStore.getState().refresh();
    expect(forecasts).toHaveBeenCalledTimes(2);
  });

  it('should fetch the bulletin again once SLF has published, even within 6 hours', async () => {
    useToursStore.setState({ tours: [tour('a')] });
    await useConditionsStore.getState().refresh();
    now = Date.parse('2026-12-17T16:05:00Z');
    await useConditionsStore.getState().refresh();
    expect(bulletins).toHaveBeenCalledTimes(2);
    expect(forecasts).toHaveBeenCalledTimes(1);
  });

  it('should fetch only the places of a tour added since', async () => {
    useToursStore.setState({ tours: [tour('a')] });
    await useConditionsStore.getState().refresh();
    useToursStore.setState({ tours: [tour('a'), tour('b', { goal: { lng: 9.39, lat: 46.96 } })] });
    await useConditionsStore.getState().refresh();
    expect(forecasts.mock.calls[1]![0].map((p) => p.lat)).toEqual([46.96]);
  });

  it('should keep what loaded and say what failed when only the bulletin fails', async () => {
    useToursStore.setState({ tours: [tour('a')] });
    bulletins.mockRejectedValue(new Error('offline'));
    await useConditionsStore.getState().refresh();
    expect(useConditionsStore.getState()).toMatchObject({
      bulletin: null,
      bulletinFailed: true,
      forecastFailedAt: null,
      loading: false,
    });
  });

  it('should drop an answer that arrives after sign-out', async () => {
    useToursStore.setState({ tours: [tour('a')] });
    let answer!: (value: Forecast[]) => void;
    forecasts.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const load = useConditionsStore.getState().refresh();
    useConditionsStore.getState().clear();
    answer([FORECAST]);
    await load;
    expect(useConditionsStore.getState()).toMatchObject({ forecasts: {}, bulletin: null });
    expect(await getCached('conditions-2:u1')).toBeUndefined();
  });
});

describe('start', () => {
  it('should show what was kept on the device at once, and fetch nothing while it is fresh', async () => {
    const at = NOON - 60 * 60 * 1000;
    await putCached('conditions-2:u1', {
      forecasts: { '46.2300,8.0700,3000': { forecast: FORECAST, at } },
      bulletin: { bulletin: BULLETIN, language: 'en', at },
    });
    useToursStore.setState({ tours: [tour('a')] });
    useConditionsStore.getState().start();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(Object.keys(useConditionsStore.getState().forecasts)).toEqual(['46.2300,8.0700,3000']);
    expect(forecasts).not.toHaveBeenCalled();
  });

  it('should fetch nothing fresh when the tours or a friend’s place come before the kept data (round 19)', async () => {
    const at = NOON - 60 * 60 * 1000;
    await putCached('conditions-2:u1', {
      forecasts: {
        '46.2300,8.0700,3000': { forecast: FORECAST, at },
        '46.7100,7.7700,1950': { forecast: FORECAST, at },
      },
      bulletin: { bulletin: BULLETIN, language: 'en', at },
    });
    useConditionsStore.getState().start();
    // Before the kept data is read: the tours load, and a friend's tour asks for its place.
    useToursStore.setState({ tours: [tour('a')] });
    const friend = useConditionsStore
      .getState()
      .ensure([{ lat: 46.71, lng: 7.77, elevation: 1950 }]);
    await friend;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(forecasts).not.toHaveBeenCalled();
    expect(bulletins).not.toHaveBeenCalled();
  });
});

describe('useTourConditions', () => {
  it('should call the data old only past its 6 hours, not when another place failed to load', async () => {
    const own = [tour('a')];
    useToursStore.setState({ tours: own });
    await useConditionsStore.getState().refresh();
    const { result } = await renderHook(() => useTourConditions(own));
    // A friend's tour elsewhere fails to load: the own tour's data is minutes old, still current.
    forecasts.mockRejectedValue(new Error('offline'));
    await act(() =>
      useConditionsStore.getState().ensure([{ lat: 46.6, lng: 7.9, elevation: 2000 }]),
    );
    expect(result.current.stale).toBe(false);
    // Past 6 hours the refresh fails too: now it is old, and says so.
    now = NOON + STALE_MS + 1;
    await act(() => useConditionsStore.getState().refresh());
    expect(result.current.stale).toBe(true);
  });
});
