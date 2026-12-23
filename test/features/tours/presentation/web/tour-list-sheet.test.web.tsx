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
    goal: { lng: 7.5, lat: 46.5 },
    elevation: null,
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

describe('TourListSheet (web) during the app tour (#38)', () => {
  const demo = { id: 'demo-tour', name: 'Piz Palü', type: 'skitour' as const, detail: 'Example' };
  const sheet = (demoTour: typeof demo | null) =>
    render(
      <TourListSheet
        demoTour={demoTour}
        onClose={jest.fn()}
        onSelectTour={jest.fn()}
        onSelectOuting={jest.fn()}
        onAddTour={jest.fn()}
      />,
    );

  it('should show the example in an empty list, framed with the tabs for the spotlight', () => {
    useToursStore.setState({ tours: [] });
    const { container } = sheet(demo);

    expect(screen.getByText('Piz Palü')).toBeTruthy();
    expect(screen.queryByText('No tours yet.')).toBeNull();
    // The first `tours` anchor (the one the spotlight finds) holds the tabs and the example.
    const anchor = container.querySelector('[data-tour="tours"]')!;
    expect(anchor.contains(screen.getByText('Piz Palü'))).toBe(true);
    expect(anchor.contains(screen.getByRole('tablist'))).toBe(true);
  });

  it('should show no example when the tour is not running', () => {
    useToursStore.setState({ tours: [] });
    const { container } = sheet(null);

    expect(screen.queryByText('Piz Palü')).toBeNull();
    expect(screen.getByText('No tours yet.')).toBeTruthy();
    expect(container.querySelector('[data-tour="tours"]')).toBe(screen.getByRole('tablist'));
  });

  it('should show the user’s own tours instead of the example', () => {
    sheet(demo);

    expect(screen.queryByText('Piz Palü')).toBeNull();
    expect(names().join()).toMatch(/Zinal/);
  });

  it('should show no example on the Friends tab', () => {
    useToursStore.setState({ tours: [], friendTours: [] });
    useTourFiltersStore.setState({ tab: 'friends' });
    sheet(demo);

    expect(screen.queryByText('Piz Palü')).toBeNull();
  });
});
