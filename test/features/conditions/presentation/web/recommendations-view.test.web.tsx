import { fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { RecommendationsView } from '@/features/conditions/presentation/web/conditions.web';
import type { Tour } from '@/features/tours/domain/entities/tour';

const DAYS = ['2026-12-23', '2026-12-24'];

const mockTour = (id: string) => ({ id, name: id, tourTypes: ['hiking'], plannedDate: null });
const mockDay = (day: string, score: number) => ({
  day,
  verdict: 'good',
  score,
  factors: [{ kind: 'sky', severity: 'good', code: 0, mm: 0, tempMin: 1, tempMax: 8 }],
});
jest.mock('@/features/conditions/presentation/use-recommendations', () => ({
  useRecommendations: () => ({
    tours: [mockTour('Alp'), mockTour('Berg')],
    entries: [
      // Berg suits the second day alone.
      { tour: mockTour('Alp'), area: null, conditions: mockReady([90, 80]) },
      { tour: mockTour('Berg'), area: 'CH-111', conditions: mockReady([null, 95]) },
    ],
    view: { state: 'ready', forecastAt: null, bulletin: null, stale: false, retry: jest.fn() },
    days: DAYS.map((day) => ({ day, verdict: 'good' })),
  }),
}));
const mockReady = (scores: (number | null)[]) => ({
  kind: 'ready',
  planned: [],
  days: scores.flatMap((score, i) => (score === null ? [] : [mockDay(DAYS[i]!, score)])),
});

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

const view = (props: Partial<Parameters<typeof RecommendationsView>[0]> = {}) =>
  render(
    <RecommendationsView
      tours={[] as Tour[]}
      onBack={jest.fn()}
      onSelectTour={jest.fn()}
      {...props}
    />,
  );

it('should show name, region, activity and score alone, in what is read aloud too', () => {
  view({ initialDay: DAYS[1] });
  const row = screen.getByRole('button', { name: /^Berg/ });
  expect(row.textContent).toBe('BergVaud Alps\u00a0· Hiking95');
  expect(row.getAttribute('aria-label')).toBe(
    'Berg, Good, Score 95 of 100, Vaud Alps\u00a0· Hiking',
  );
});

it('should open a tour with the day picked, to come back to it', () => {
  const onSelectTour = jest.fn();
  view({ initialDay: DAYS[1], onSelectTour });
  fireEvent.click(screen.getByRole('button', { name: /^Berg/ }));
  expect(onSelectTour).toHaveBeenCalledWith('Berg', { day: DAYS[1], scrollTop: 0 });
});

it('should come back to the day and the tour left, else start at its top', () => {
  const returnTo = { tourId: 'Berg', scrollTop: 40 };
  const { unmount } = view({ initialDay: DAYS[1], returnTo });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Berg/ }));
  unmount();
  // The tour no longer suits the day: nothing to focus, no crash.
  view({ initialDay: DAYS[0], returnTo });
  expect(document.activeElement).toBe(document.body);
});
