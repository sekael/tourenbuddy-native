import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import '@/core/i18n';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { StackSheet } from '@/features/tours/presentation/stack-sheet';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

jest.mock('@/features/tours/presentation/tour-detail-page', () => ({
  TourDetailPage: ({ id }: { id: string }) => {
    const { Text: Label } = jest.requireActual<{ Text: typeof Text }>('react-native');
    return <Label>{`detail of ${id}`}</Label>;
  },
}));
jest.mock('@/features/tours/presentation/outing-page', () => ({ OutingPage: () => null }));

const tour = (id: string, name: string) =>
  ({
    id,
    name,
    tourTypes: ['skitour'],
    partnerIds: [],
    isFriendTour: false,
    completed: false,
    plannedDate: null,
  }) as unknown as Tour;

beforeEach(() => {
  useToursStore.setState({ tours: [tour('a', 'Piz Terri'), tour('b', 'Greina')], friendTours: [] });
  useMapStore.setState({ stack: ['a', 'b'] });
});

// Review round 9 (iOS): the "+1" chip of a tour opened from the cluster's list asks for the same
// tours again; the sheet compared the tours, saw no change and kept showing the tour.
it('should show the list again when the same tours are asked for while one of them is open', async () => {
  await render(<StackSheet />);
  await fireEvent.press(screen.getByText('Piz Terri'));
  expect(screen.getByText('detail of a')).toBeOnTheScreen();

  await act(async () => useMapStore.getState().showStack(['a', 'b']));

  expect(screen.queryByText('detail of a')).toBeNull();
  expect(screen.getByText('2 tours here')).toBeOnTheScreen();
  expect(screen.getByText('Greina')).toBeOnTheScreen();
});

it('should keep the open tour while nothing asks for a list', async () => {
  const view = await render(<StackSheet />);
  await fireEvent.press(screen.getByText('Piz Terri'));
  await view.rerender(<StackSheet />);
  expect(screen.getByText('detail of a')).toBeOnTheScreen();
});
