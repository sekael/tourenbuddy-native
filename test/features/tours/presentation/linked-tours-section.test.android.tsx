import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import '@/core/i18n';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useTourLinksStore } from '@/features/tour-links/presentation/stores/tour-links-store';
import type { Tour } from '@/features/tours/domain/entities/tour';
import {
  LinkedToursSection,
  useLinksFirst,
} from '@/features/tours/presentation/linked-tours-section';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

const ANNA = '00000000-0000-4000-8000-0000000000a1';
const BEN = '00000000-0000-4000-8000-0000000000b2';
// Ben's tour, seen by a friend; it is linked with Anna's.
const shown = { id: 'tour-ben', userId: BEN, name: 'Tödi', isFriendTour: true } as unknown as Tour;
const sibling = { id: 'tour-anna', userId: ANNA, name: 'Piz Palü' } as unknown as Tour;
const anna = {
  id: 'c1',
  firstName: 'Anna',
  lastName: 'Local',
  contactMethods: [{ id: 'm1', methodType: 'phone', value: '+41790000201', isPrimary: true }],
} as unknown as Contact;

let answerPhones: () => void;

beforeEach(() => {
  useToursStore.setState({ tours: [], friendTours: [shown, sibling], friendToursLoaded: true });
  useTourLinksStore.setState({
    siblingsByTourId: new Map([['tour-ben', ['tour-anna']]]),
    requestsByTourId: new Map(),
    groupIdByTourId: new Map(),
  });
  useContactsStore.setState({ contacts: [anna], hasLoaded: true, isLoading: false });
  useFriendshipsStore.setState({
    userIdToPhoneMap: new Map(),
    friendUserIds: new Set([ANNA, BEN]),
    ensurePhones: jest.fn(() => new Promise<void>((resolve) => (answerPhones = resolve))),
  } as never);
});

// #100: a row read "Unknown buddy: Piz Palü" and then changed to the contact's name.
describe('LinkedToursSection naming a friend', () => {
  it('should draw nothing while the owner’s number is still being looked up', async () => {
    await render(<LinkedToursSection tour={shown} />);

    expect(screen.queryByText(/Piz Palü/)).toBeNull();
  });

  it('should name the friend as saved in the contacts once the lookup answered', async () => {
    await render(<LinkedToursSection tour={shown} />);
    await act(async () => {
      useFriendshipsStore.setState({ userIdToPhoneMap: new Map([[ANNA, '+41790000201']]) });
      answerPhones();
    });

    expect(screen.getByText('Anna Local: Piz Palü')).toBeTruthy();
  });

  it('should say "Unknown buddy" only once no better answer is coming', async () => {
    await render(<LinkedToursSection tour={shown} />);
    await act(async () => answerPhones());

    expect(screen.getByText('Unknown buddy: Piz Palü')).toBeTruthy();
  });
});

// #100, round 18: a link request opened from the inbox sat three swipes down, under the
// conditions, and looked lost.
describe('useLinksFirst', () => {
  const request = { id: 'r1', initiatorTourId: 'tour-anna', targetTourId: 'tour-ben' } as never;
  const waiting = () =>
    act(async () => {
      useTourLinksStore.setState({ requestsByTourId: new Map([['tour-ben', [request]]]) });
    });
  const answered = () =>
    act(async () => {
      useTourLinksStore.setState({ requestsByTourId: new Map() });
    });

  it('should leave the links after the conditions on a tour without a waiting request', async () => {
    const { result } = await renderHook(() => useLinksFirst('tour-ben'));

    expect(result.current).toBe(false);
  });

  it('should put the links first while a request waits, also one that arrives with the page open', async () => {
    const { result } = await renderHook(() => useLinksFirst('tour-ben'));
    await waiting();

    expect(result.current).toBe(true);
  });

  it('should keep them first once the request is answered, so the answer shows where it was given', async () => {
    await waiting();
    const { result } = await renderHook(() => useLinksFirst('tour-ben'));
    await answered();

    expect(result.current).toBe(true);
  });

  it('should not carry over to another tour the page steps to', async () => {
    await waiting();
    const { result, rerender } = await renderHook(({ id }: { id: string }) => useLinksFirst(id), {
      initialProps: { id: 'tour-ben' },
    });
    await answered();
    await rerender({ id: 'tour-anna' });

    expect(result.current).toBe(false);
  });
});

// #100, round 21: the question had only "Decline" and "Accept" and could not be left.
describe('LinkedToursSection answering a link request', () => {
  it('should offer a way out of the question that leaves the request waiting', async () => {
    const mine = { id: 'tour-mine', userId: BEN, name: 'Tödi' } as unknown as Tour;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const accept = jest.spyOn(useTourLinksStore.getState(), 'acceptRequest');
    jest.spyOn(useTourLinksStore.getState(), 'fetchAll').mockResolvedValue(undefined as never);
    jest.spyOn(useToursStore.getState(), 'loadFriendTours').mockResolvedValue(undefined as never);
    useToursStore.setState({ tours: [mine], friendTours: [sibling], friendToursLoaded: true });
    useTourLinksStore.setState({
      siblingsByTourId: new Map(),
      requestsByTourId: new Map([
        ['tour-mine', [{ id: 'r1', initiatorTourId: 'tour-anna', targetTourId: 'tour-mine' }]],
      ]) as never,
    });
    await render(<LinkedToursSection tour={mine} />);
    await act(async () => {
      useFriendshipsStore.setState({ userIdToPhoneMap: new Map([[ANNA, '+41790000201']]) });
      answerPhones();
    });

    await fireEvent.press(screen.getByText(/Anna Local wants to link/));

    const buttons = alert.mock.calls[0][2] as { text: string; style?: string }[];
    expect(buttons.map((b) => b.style)).toContain('cancel');
    expect(buttons.find((b) => b.style === 'cancel')).not.toHaveProperty('onPress');
    expect(accept).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
