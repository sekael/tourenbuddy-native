import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import type { TourReport } from '@/features/conditions/presentation/use-tour-report';
import { useTourReport } from '@/features/conditions/presentation/use-tour-report';
import {
  ConditionsPanel,
  ConditionsSummary,
} from '@/features/conditions/presentation/web/conditions.web';
import type { Tour } from '@/features/tours/domain/entities/tour';

const mockDay = (day: string, verdict: string, score: number) => ({
  day,
  verdict,
  score,
  factors: [],
});
let mockConditions: unknown;
const mockRetry = jest.fn();
jest.mock('@/features/conditions/presentation/stores/conditions-store', () => ({
  ...jest.requireActual('@/features/conditions/presentation/stores/conditions-store'),
  useTourConditions: () => ({
    conditions: new Map([['t', mockConditions]]),
    state: 'error',
    forecastAt: null,
    bulletin: null,
    stale: false,
    retry: mockRetry,
  }),
}));
jest.mock('@/features/conditions/presentation/use-locality', () => ({ useLocality: () => null }));

const tour = { id: 't', name: 'Alp', tourTypes: ['hiking'] } as unknown as Tour;

function Sheet() {
  const report: TourReport = useTourReport(tour);
  return (
    <>
      <ConditionsSummary report={report} />
      <ConditionsPanel tour={tour} report={report} />
    </>
  );
}

it('should follow the day picked on the chips, starting with the planned day', () => {
  mockConditions = {
    kind: 'ready',
    planned: ['2026-12-24'],
    days: [mockDay('2026-12-23', 'good', 97), mockDay('2026-12-24', 'poor', 26)],
  };
  render(<Sheet />);
  const summary = screen.getByTestId('conditions-summary');
  expect(summary.textContent).toMatch(/^26Poor conditionsTomorrow, /);

  act(() => {
    fireEvent.click(screen.getByRole('button', { name: /^Today/ }));
  });

  expect(summary.textContent).toMatch(/^97Good conditionsToday, /);
});

it('should offer Retry for a failed forecast, and leave a done tour without a line', () => {
  mockConditions = { kind: 'pending' };
  const { rerender } = render(<Sheet />);
  fireEvent.click(
    screen.getByRole('button', { name: /Conditions\s*Forecast unavailable\s*Try again/ }),
  );
  expect(mockRetry).toHaveBeenCalled();
  mockConditions = { kind: 'none' };
  rerender(<Sheet />);
  expect(document.body.textContent).toBe('');
});
