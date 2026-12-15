import { act, fireEvent, screen } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { renderRouter } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';

import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';
import {
  emptyDraft,
  useTourDraftStore,
} from '@/features/tours/presentation/stores/tour-draft-store';

import { signIn } from '../support/auth';
import { fakeAuth, testSession } from '../support/fake-supabase';
import { routes as appRoutes } from './routes';

// The tabs as plain routes: the Android tab bar draws with Compose, which Jest can't.
const routes = { ...appRoutes, '(tabs)/_layout': () => <Slot /> };

// A form the app was closed on opens again after the restart (#40). The restore runs once per
// launch and user (a module flag), so each case signs in as its own user.
function as(userId: string) {
  signIn();
  const session = testSession(`${userId}@example.com`);
  fakeAuth.session = { ...session, user: { ...session.user, id: userId } };
}

function keep(userId: string, kind: string, value: unknown, savedAt = Date.now()) {
  Storage.setItemSync('kept-draft', JSON.stringify({ kind, userId, savedAt, value }));
}

const kept = () => Storage.getItemSync('kept-draft');
const settle = () => act(() => jest.runAllTimers());

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('a form brought back after a restart', () => {
  it('should reopen a new contact over the Contacts list, and drop it on a confirmed Discard', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    as('user-1');
    const phone = { id: 'p1', value: '+41 79 000 11 22', label: 'Mobile' };
    keep('user-1', 'contact', {
      id: null,
      first: 'Lena',
      last: 'Berg',
      display: '',
      phones: [phone],
      primaryId: 'p1',
      emails: [],
    });
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/contact/edit');
    expect(screen.getByText('Unsaved changes restored')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Lena')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('+41 79 000 11 22')).toBeOnTheScreen();
    // Still unsaved, so kept again: a second restart brings it back too.
    expect(JSON.parse(kept()!)).toMatchObject({ kind: 'contact', userId: 'user-1' });

    // Asked first, as Cancel asks.
    await fireEvent.press(screen.getByText('Discard changes'));
    expect(screen).toHavePathname('/contact/edit');
    const buttons = alert.mock.calls[0]![2] as AlertButton[];
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    await settle();

    // Back where a new contact is added from, not on the map.
    expect(screen).toHavePathname('/contacts');
    expect(kept()).toBeNull();
  });

  it('should reopen a contact’s edit over its page in the Contacts tab, not its sheet', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    as('user-6');
    const lena = {
      id: 'c1',
      userId: 'user-6',
      firstName: 'Lena',
      lastName: 'Berg',
      displayName: null,
      updatedAt: null,
      contactMethods: [],
    } as Contact;
    keep('user-6', 'contact', {
      id: 'c1',
      first: 'Lena',
      last: 'Bergmann',
      display: '',
      phones: [],
      primaryId: null,
      emails: [],
    });
    // Loaded from the cache at launch (the fake backend has no tables: a load would find none).
    const { loadContacts } = useContactsStore.getState();
    useContactsStore.setState({ contacts: [lena], hasLoaded: true, loadContacts: async () => {} });
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/contact/edit');
    expect(screen.getByDisplayValue('Bergmann')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Discard changes'));
    const buttons = alert.mock.lastCall![2] as AlertButton[];
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    await settle();

    // The contact's page in the tab, as a tap in the list opens it.
    expect(screen).toHavePathname('/contacts');
    expect(screen.getByText('Add method')).toBeOnTheScreen();
    useContactsStore.setState({ loadContacts });
  });

  it('should reopen an edited tour’s form alone, its sheet opening once the form is discarded', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    as('user-7');
    keep('user-7', 'tour', {
      ...useTourDraftStore.getState(),
      mode: 'edit',
      tourId: 't7',
      draftId: 'd7',
      draft: { ...emptyDraft(), name: 'Piz Kesch' },
      goal: { lng: 9.87, lat: 46.62 },
      returnTo: null,
      stages: [],
    });
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/tour/edit');
    expect(screen.getByDisplayValue('Piz Kesch')).toBeOnTheScreen();
    expect(useTourDraftStore.getState().returnTo).toBe('t7');

    await fireEvent.press(screen.getByText('Discard changes'));
    const buttons = alert.mock.lastCall![2] as AlertButton[];
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    await settle();

    expect(screen).toHavePathname('/tour/t7');
  });

  it('should reopen the route step a new tour was being planned in, its points with it', async () => {
    as('user-8');
    const at = (lng: number, lat: number, name: string) => ({
      location: { lng, lat },
      name,
      elevation: null,
      loading: false,
    });
    keep('user-8', 'tour', {
      ...useTourDraftStore.getState(),
      mode: 'create',
      tourId: 't8',
      draftId: 'd8',
      draft: emptyDraft(),
      goal: null,
      route: null,
      stages: [],
      // Nothing in the form yet: the points alone are worth keeping.
      dirty: false,
      stepWork: {
        at: 'plan',
        back: false,
        following: false,
        plan: {
          points: { start: at(7.8, 46.5, 'Valley'), goal: at(7.81, 46.52, 'Summit'), end: null },
          track: null,
        },
      },
    });
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/plan');
    // The draft in hand goes on, not a new one begun.
    expect(useTourDraftStore.getState()).toMatchObject({ mode: 'create', tourId: 't8' });
    expect(useMapStore.getState().editHandles?.points.map((p) => p.kind)).toEqual([
      'start',
      'goal',
    ]);
  });

  it('should reopen a new tour’s form with its values, dates included', async () => {
    as('user-2');
    keep('user-2', 'tour', {
      ...useTourDraftStore.getState(),
      mode: 'create',
      tourId: 't1',
      draftId: 'd1',
      draft: { ...emptyDraft(), name: 'Gemsstock', plannedDate: '2099-02-14T00:00:00.000Z' },
      goal: { lng: 8.6, lat: 46.6 },
      stages: [],
    });
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/tour/edit');
    expect(screen.getByText('Unsaved changes restored')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Gemsstock')).toBeOnTheScreen();
    expect(useTourDraftStore.getState().draft.plannedDate).toEqual(
      new Date('2099-02-14T00:00:00.000Z'),
    );
  });

  it('should not bring back another user’s draft, and drop it', async () => {
    as('user-3');
    keep('someone-else', 'profile', { first: 'Eve', last: 'X' });
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/');
    expect(screen.queryByText('Unsaved changes restored')).toBeNull();
    expect(kept()).toBeNull();
  });

  it('should not bring back a draft older than a day', async () => {
    as('user-4');
    keep('user-4', 'profile', { first: 'Old', last: 'Name' }, Date.now() - 25 * 60 * 60 * 1000);
    await renderRouter(routes);
    await settle();

    expect(screen).toHavePathname('/');
    expect(screen.queryByText('Unsaved changes restored')).toBeNull();
  });

  it('should keep the form in front of a new account’s welcome, which waits for the next launch', async () => {
    as('user-5');
    keep('user-5', 'contact', {
      id: null,
      first: 'Lena',
      last: '',
      display: '',
      phones: [],
      primaryId: null,
      emails: [],
    });
    await renderRouter(routes);
    await settle();
    // The profile arrives after the form opened: no name yet, the tour still due at sign-in.
    await act(async () =>
      useUserProfileStore.setState({
        profile: {
          id: 'user-5',
          firstName: null,
          lastName: null,
          locale: 'en',
          onboardingTourShowAtSignIn: true,
        } as UserProfile,
      }),
    );
    await settle();

    expect(screen).toHavePathname('/contact/edit');
    expect(screen.queryByText('Set up your profile')).toBeNull();
  });
});
