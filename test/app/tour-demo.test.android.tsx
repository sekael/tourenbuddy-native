import { act, fireEvent, screen } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import { PageReturn } from '@/core/adaptive/page-return';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { TourReturn, useTourReturn } from '@/features/onboarding/presentation/tour-return';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

import { signIn } from '../support/auth';
import { routes as appRoutes } from './routes';

// The app tour's examples in empty lists (#38): only while the tour stands on that list.
const routes = {
  ...appRoutes,
  '(tabs)/_layout': () => (
    <PageReturn.Provider value={null}>
      <Slot />
      <TourReturn />
    </PageReturn.Provider>
  ),
};

const profile = {
  id: 'user-1',
  firstName: 'Anna',
  lastName: 'Muster',
  locale: 'en',
  onboardingTourShowAtSignIn: false,
  onboardingTourLastStep: 0,
  calendarTourShowOnFirstOpen: false,
  calendarFeatureNoticeShowAtSignIn: false,
  pace: 1,
  updatedAt: null,
} as UserProfile;

const someone = {
  id: 'c1',
  userId: 'user-1',
  firstName: 'Lena',
  lastName: null,
  displayName: null,
  updatedAt: null,
  contactMethods: [],
} as Contact;

beforeEach(() => {
  jest.useFakeTimers();
  signIn();
  useTourReturn.setState({ start: null, dest: null, arrived: false });
});
afterEach(() => jest.useRealTimers());

const settle = () => act(() => jest.runAllTimers());

async function open(url: string, contacts: Contact[] = []) {
  await renderRouter(routes, { initialUrl: url });
  await settle(); // the stores' own loads (which fail here) come first
  await act(async () => {
    useUserProfileStore.setState({ profile });
    useContactsStore.setState({ contacts, hasLoaded: true });
    useToursStore.setState({ tours: [], isLoading: false });
  });
  await settle();
}

describe('the app tour’s examples (#38)', () => {
  it('should show example contacts in an empty list while the tour is there, and drop them as it ends', async () => {
    await open('/welcome?start=features');
    await fireEvent.press(screen.getByText('Contacts'));
    await settle();

    expect(screen).toHavePathname('/contacts');
    expect(screen.getByText('Alex Example')).toBeOnTheScreen();
    expect(screen.queryByText('No contacts yet.')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Finish tour' }));
    await settle();

    expect(screen.queryByText('Alex Example')).toBeNull();
    expect(screen.getByText('No contacts yet.')).toBeOnTheScreen();
  });

  it('should never show example contacts outside the tour', async () => {
    await open('/contacts');

    expect(screen.queryByText('Alex Example')).toBeNull();
    expect(screen.getByText('No contacts yet.')).toBeOnTheScreen();
  });

  it('should show a user’s real contacts during the tour, without examples', async () => {
    await open('/welcome?start=features', [someone]);
    await fireEvent.press(screen.getByText('Contacts'));
    await settle();

    expect(screen.getByText('Lena')).toBeOnTheScreen();
    expect(screen.queryByText('Alex Example')).toBeNull();
  });

  it('should show an example tour in an empty My Tours while the tour is there', async () => {
    await open('/welcome?start=features');
    await fireEvent.press(screen.getByText('Your tours'));
    await settle();

    expect(screen).toHavePathname('/tours');
    expect(screen.getByText('Piz Palü')).toBeOnTheScreen();

    // The tour over (its sheet closed, another tab picked): the list is the user's own again.
    await act(async () => useTourReturn.setState({ start: null }));
    expect(screen.queryByText('Piz Palü')).toBeNull();
    expect(screen.getByText('No tours yet.')).toBeOnTheScreen();
  });

  it('should never show the example tour outside the tour', async () => {
    await open('/tours');

    expect(screen.queryByText('Piz Palü')).toBeNull();
    expect(useToursStore.getState().tours).toEqual([]);
  });
});
