import { fireEvent, render, screen, within } from '@testing-library/react';

import '@/core/i18n';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useTourFiltersStore } from '@/features/tours/presentation/stores/tour-filters-store';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';
import { TourListSheet } from '@/features/tours/presentation/web/tour-list-sheet.web';

import { signIn } from '../../../../support/auth';

// The sheet and drawer around the list are not under test (they measure themselves with
// ResizeObserver, absent here).
jest.mock('@/core/web/bottom-sheet.web', () => ({
  BottomSheet: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/core/web/side-drawer.web', () => ({
  SideDrawer: ({ children }: { children: unknown }) => children,
}));

const tour = (id: string, name: string, plannedDate: Date | null) =>
  ({
    id,
    userId: 'me',
    name,
    plannedDate,
    endDate: null,
    partnerIds: [],
    tourTypes: [],
    grade: null,
    seasons: null,
    completed: false,
    outing: null,
    isFriendTour: false,
  }) as unknown as Tour;

const names = () =>
  within(screen.getByRole('list'))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

beforeEach(() => {
  signIn();
  useTourFiltersStore.setState({ tab: 'owned', sort: 'upcoming' });
  const soon = new Date();
  soon.setDate(soon.getDate() + 6);
  useToursStore.setState({
    tours: [tour('b', 'Balmhorn', null), tour('z', 'Zinal', soon)],
    isLoading: false,
  });
});

describe('TourListSheet (web) order', () => {
  it('should list the next tour first, then switch to A to Z from the select', async () => {
    render(
      <TourListSheet
        onClose={jest.fn()}
        onSelectTour={jest.fn()}
        onSelectOuting={jest.fn()}
        onAddTour={jest.fn()}
      />,
    );
    expect(names()[0]).toMatch(/^Zinal/);

    fireEvent.change(screen.getByTestId('tour-sort'), { target: { value: 'name' } });

    expect(names()[0]).toMatch(/^Balmhorn/);
    expect(useTourFiltersStore.getState().sort).toBe('name');
  });

  it('should show no sort select when nothing is listed', async () => {
    useToursStore.setState({ tours: [] });
    render(
      <TourListSheet
        onClose={jest.fn()}
        onSelectTour={jest.fn()}
        onSelectOuting={jest.fn()}
        onAddTour={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('tour-sort')).toBeNull();
  });
});
