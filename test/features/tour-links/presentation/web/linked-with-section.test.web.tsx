import { act, render, screen } from '@testing-library/react';

import '@/core/i18n';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { LinkedWithSection } from '@/features/tour-links/presentation/web/linked-with-section.web';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

const ANNA = '00000000-0000-4000-8000-0000000000a1';
const friendTour = { id: 'tour-anna', userId: ANNA, name: 'Piz Palü' } as unknown as Tour;
const anna = {
  id: 'c1',
  firstName: 'Anna',
  lastName: 'Local',
  contactMethods: [{ id: 'm1', methodType: 'phone', value: '+41790000201', isPrimary: true }],
} as unknown as Contact;

/** The lookup of the owners' numbers, answered when the test says so. */
let answerPhones: () => void;

beforeEach(() => {
  useToursStore.setState({ tours: [], friendTours: [friendTour], friendToursLoaded: true });
  useContactsStore.setState({ contacts: [anna], hasLoaded: true, isLoading: false });
  useFriendshipsStore.setState({
    userIdToPhoneMap: new Map(),
    ensurePhones: jest.fn(() => new Promise<void>((resolve) => (answerPhones = resolve))),
  } as never);
});

const show = () => render(<LinkedWithSection siblings={['tour-anna']} onOpenTour={jest.fn()} />);

// #100: opened from a link, the pill read "Unknown buddy: Piz Palü" and then the contact's name.
describe('LinkedWithSection (web) naming a friend', () => {
  it('should draw nothing while the owner’s number is still being looked up', () => {
    show();

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/Unknown buddy/)).toBeNull();
  });

  it('should draw nothing while the contacts are still loading', async () => {
    useContactsStore.setState({ hasLoaded: false, isLoading: true });
    useFriendshipsStore.setState({ userIdToPhoneMap: new Map([[ANNA, '+41790000201']]) });
    show();
    await act(async () => answerPhones());

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should name the friend as saved in the contacts once the lookup answered', async () => {
    show();
    await act(async () => {
      useFriendshipsStore.setState({ userIdToPhoneMap: new Map([[ANNA, '+41790000201']]) });
      answerPhones();
    });

    expect(screen.getByRole('button').textContent).toBe('Anna Local: Piz Palü');
  });

  it('should say "Unknown buddy" only once no better answer is coming', async () => {
    show();
    await act(async () => answerPhones());

    expect(screen.getByRole('button').textContent).toBe('Unknown buddy: Piz Palü');
  });

  it('should wait for the friends’ tours before calling a linked tour unknown', async () => {
    const loadFriendTours = jest.fn(async () => {});
    useToursStore.setState({ friendTours: [], friendToursLoaded: false, loadFriendTours });
    show();

    expect(loadFriendTours).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button')).toBeNull();

    await act(async () => useToursStore.setState({ friendToursLoaded: true }));

    expect(screen.getByRole('button').textContent).toBe('Unknown buddy: Unnamed tour');
  });
});
