import { act, fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { connectivity } from '@/core/offline/online';
import { fetchBulletin } from '@/features/conditions/data/bulletin-service';
import { fetchForecasts } from '@/features/conditions/data/forecast-service';
import { localityAt } from '@/features/conditions/data/report-links';
import { addDays, localDayKey, type Forecast } from '@/features/conditions/domain/conditions';
import {
  ConditionsSection,
  ConditionsSummary,
} from '@/features/conditions/presentation/conditions-section';
import { useConditionsStore } from '@/features/conditions/presentation/stores/conditions-store';
import { useTourReport } from '@/features/conditions/presentation/use-tour-report';
import type { Tour } from '@/features/tours/domain/entities/tour';

import { TOUR_FILL } from '../../../fixtures/tour-fill';
import { hasSwiftText, pressSwift } from '../../../support/swift-ui';

jest.mock('@/features/conditions/data/forecast-service', () => ({
  ...jest.requireActual('@/features/conditions/data/forecast-service'),
  fetchForecasts: jest.fn(),
}));
jest.mock('@/features/conditions/data/bulletin-service', () => ({ fetchBulletin: jest.fn() }));
jest.mock('@/features/conditions/data/report-links', () => ({
  ...jest.requireActual('@/features/conditions/data/report-links'),
  localityAt: jest.fn(),
}));

const forecasts = jest.mocked(fetchForecasts);
const bulletins = jest.mocked(fetchBulletin);
const today = localDayKey(new Date());

const tour = (overrides: Partial<Tour> = {}): Tour => ({
  ...TOUR_FILL,
  id: 't1',
  userId: 'me',
  plannedDate: null,
  goal: { lng: 8.07, lat: 46.23 },
  name: 'Hübschhorn',
  partnerIds: [],
  tourTypes: ['hiking'],
  elevation: 1500,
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

/** Yesterday, then 7 days; today is stormy, the rest calm. */
const week: Forecast = {
  days: Array.from({ length: 8 }, (_, i) => ({
    day: addDays(today, i - 1),
    code: 0,
    tempMax: 8,
    tempMin: 1,
    precipitation: 0,
    snowfall: 0,
    gusts: i === 1 ? 85 : 20,
    snowDepth: 0,
    freezingLevel: 2900,
  })),
};

/** As the tour's detail: the summary at its top, the section below. */
function Report({ tour }: { tour: Tour }) {
  const report = useTourReport(tour);
  return (
    <>
      <ConditionsSummary report={report} />
      <ConditionsSection tour={tour} report={report} />
    </>
  );
}

beforeEach(() => {
  useConditionsStore.getState().clear();
  forecasts.mockReset();
  bulletins
    .mockReset()
    .mockResolvedValue({ day: today, published: null, nextUpdate: null, regions: {} });
  jest.mocked(localityAt).mockResolvedValue({ plz: 3907, name: 'Simplon Dorf', height: 712 });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

it('should blame the connection only while offline (round 18)', async () => {
  forecasts.mockRejectedValue(new Error('429'));
  await render(<Report tour={tour()} />);
  expect(hasSwiftText('aren’t answering right now. Try again in a few minutes.')).toBe(true);
  expect(hasSwiftText('connection')).toBe(false);

  await act(async () => connectivity.setState({ online: false }));
  expect(hasSwiftText('You’re offline. Connect to the internet and try again.')).toBe(true);
  connectivity.setState({ online: true });
});

it('should say the forecast failed, and show today’s verdict once Retry gets it', async () => {
  forecasts.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([week]);
  await render(<Report tour={tour()} />);
  expect(hasSwiftText('Forecast unavailable')).toBe(true);

  await pressSwift('Try again');

  expect(hasSwiftText('Forecast unavailable')).toBe(false);
  // Opens on today: stormy, so poor.
  expect(hasSwiftText('Poor conditions')).toBe(true);
  // The verdict alone: the day is on its pill, the reasons in the rows below (owner, 2026-12-22).
  expect(hasSwiftText('Today, ')).toBe(false);
  expect(hasSwiftText('Simplon ·')).toBe(false);
  expect(hasSwiftText('Gusts up to 85 km/h')).toBe(true);
  // Its score as a ring in the poor range (O-21, O-22): 85 km/h is past poor, twice the gusts'
  // weight of 10, 20 of 200 points: 33 − 33 × 20 ∕ 200 ≈ 30.
  expect(
    screen.container.queryAll(
      (n) =>
        n.props.value === 30 &&
        (n.props.modifiers as { $type: string; label?: string }[] | undefined)?.some(
          (m) => m.$type === 'accessibilityLabel' && m.label === 'Score 30 of 100',
        ) === true,
    ),
  ).not.toHaveLength(0);
  // The freezing level always shows (AC-17).
  expect(hasSwiftText('Freezing level 2900')).toBe(true);
  // Named as MeteoSwiss does, nothing else (O-10).
  expect(hasSwiftText('Local forecast for Simplon Dorf (712 m)')).toBe(true);
  expect(hasSwiftText('no guarantee of a safe or successful tour')).toBe(true);
});

it('should judge a tour planned beyond the forecast on the coming days and say when it is planned', async () => {
  forecasts.mockResolvedValue([week]);
  const far = tour({ plannedDate: new Date(`${addDays(today, 20)}T00:00:00Z`) });
  await render(<Report tour={far} />);
  await act(async () => {});
  expect(hasSwiftText('Planned for')).toBe(true);
  expect(hasSwiftText('The forecast covers the next 7 days.')).toBe(true);
});

it('should show nothing for a done tour', async () => {
  await render(<Report tour={tour({ completed: true })} />);
  expect(hasSwiftText('Conditions')).toBe(false);
  expect(forecasts).not.toHaveBeenCalled();
});

it('should sum up the day picked on the chips at the top of the detail', async () => {
  forecasts.mockResolvedValue([week]);
  await render(<Report tour={tour()} />);
  await act(async () => {});
  // Today is stormy; the summary names what the score is about, and its day.
  expect(screen.getByLabelText(/^Poor conditions, Score 30 of 100, Today, /)).toBeOnTheScreen();

  await fireEvent.press(screen.getByText(/^Tomorrow \d+$/));

  expect(screen.getByLabelText(/^Good conditions, Score \d+ of 100, Tomorrow, /)).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Poor conditions, .* of 100, Today/)).toBeNull();
});

it('should offer Retry at the top when the forecast failed, and show no summary for a done tour', async () => {
  forecasts.mockRejectedValueOnce(new Error('429')).mockResolvedValue([week]);
  const { rerender } = await render(<Report tour={tour()} />);

  await fireEvent.press(
    screen.getByRole('button', { name: 'Conditions, Forecast unavailable, Try again' }),
  );

  expect(screen.getByLabelText(/^Poor conditions, Score 30 of 100/)).toBeOnTheScreen();
  await rerender(<Report tour={tour({ completed: true })} />);
  expect(screen.queryByLabelText(/conditions, Score/)).toBeNull();
});
