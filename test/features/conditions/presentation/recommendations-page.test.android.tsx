import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { RecommendationsPage } from '@/features/conditions/presentation/recommendations-page';

const DAYS = ['2026-12-23', '2026-12-24'];
const LONG = 'Oeschinensee Wochenendrunde mit Freunden und allen Kindern';

const mockTours = [{ id: 't', name: LONG, tourTypes: ['hiking'], plannedDate: null }];
const mockDay = (day: string, score: number) => ({
  day,
  verdict: 'good',
  score,
  factors: [{ kind: 'sky', severity: 'good', code: 0, mm: 0, tempMin: 1, tempMax: 8 }],
});
jest.mock('@/features/conditions/presentation/use-recommendations', () => ({
  useRecommendations: () => ({
    tours: mockTours,
    entries: [
      {
        tour: mockTours[0],
        area: 'CH-111',
        conditions: {
          kind: 'ready',
          planned: [],
          days: [mockDay(DAYS[0]!, 90), mockDay(DAYS[1]!, 80)],
        },
      },
    ],
    view: { state: 'ready', forecastAt: null, bulletin: null, stale: false, retry: jest.fn() },
    days: DAYS.map((day) => ({ day, verdict: 'good' })),
  }),
}));

it('should show the name in full, region and activity, and hand over the day and place left', async () => {
  const onOpenTour = jest.fn();
  await render(
    <RecommendationsPage
      tours={[]}
      initialDay={DAYS[1]}
      initialScroll={40}
      onOpenTour={onOpenTour}
    />,
  );
  expect(screen.getByText(LONG).props.numberOfLines).toBeUndefined();
  expect(screen.getByText('Vaud Alps\u00a0· Hiking')).toBeOnTheScreen();
  await fireEvent.press(
    screen.getByLabelText(`${LONG}, Good, Score 80 of 100, Vaud Alps\u00a0· Hiking`),
  );
  expect(onOpenTour).toHaveBeenCalledWith('t', { day: DAYS[1], scroll: 40 });
});
