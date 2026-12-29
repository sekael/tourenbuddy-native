import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';
import { TourInfoSheet } from '@/features/tours/presentation/web/tour-info-sheet.web';

import { signIn } from '../../../../support/auth';

// The sheet and drawer around the tour are not under test (they measure themselves with
// ResizeObserver, absent here).
jest.mock('@/core/web/bottom-sheet.web', () => ({
  BottomSheet: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/core/web/side-drawer.web', () => ({
  SideDrawer: ({ children }: { children: unknown }) => children,
}));

const tour = {
  id: 't1',
  userId: 'user-1',
  name: 'Balmhorn',
  plannedDate: null,
  endDate: null,
  goal: { lng: 7.5, lat: 46.5 },
  elevation: null,
  partnerIds: [],
  tourTypes: [],
  grade: null,
  seasons: null,
  completed: false,
  visibility: 'friends',
  outing: null,
  isFriendTour: false,
} as unknown as Tour;

const refused = () =>
  Promise.reject(new Error('new row violates row-level security policy for table "tours"'));
const noop = jest.fn();
const sheet = () =>
  render(
    <TourInfoSheet
      tour={tour}
      onClose={noop}
      onBack={noop}
      onEditRoute={noop}
      onTrackChange={noop}
      onPointConsumed={noop}
      onEditModeChange={noop}
      onEditContact={noop}
      onTourTypesChange={noop}
      onStartPointChange={noop}
      onEndPointChange={noop}
      onOpenOuting={noop}
      onAddSegment={noop}
      onSplitDays={noop}
    />,
  );

beforeEach(() => {
  signIn();
  useAuthStore.setState({ user: { id: 'user-1' } as never });
  useToursStore.setState({ tours: [tour], isLoading: false });
});

// #100: a refused toggle was an uncaught error: nothing on the screen, or the server's text.
describe('TourInfoSheet (web) when the server refuses a toggle', () => {
  it.each([
    ['Complete tour', 'setCompleted'],
    ['Make private', 'setVisibility'],
  ])('should say "%s" was not saved, in the app’s words', async (button, action) => {
    const save = jest.fn(refused);
    useToursStore.setState({ [action]: save } as never);
    sheet();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: button })));

    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
    expect(screen.queryByText(/row-level security/)).toBeNull();
  });
});
