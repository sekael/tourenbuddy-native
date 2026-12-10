import { act, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { signIn } from '../support/auth';
import { routes } from './routes';

// Device locales as an external store, so the test can change them the way the OS does.
jest.mock('expo-localization', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  let locales = [{ languageTag: 'en-US' }];
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    getLocales: () => locales,
    useLocales: () => useSyncExternalStore(subscribe, () => locales),
    setDeviceLocales: (next: typeof locales) => {
      locales = next;
      listeners.forEach((l) => l());
    },
  };
});

const { setDeviceLocales } = jest.requireMock('expo-localization');

// The tabs are for a signed-in user (`test/app/auth.test.tsx` covers signing in).
beforeEach(() => signIn());

describe('shell', () => {
  it('should switch to German, tab bar included, when the device language changes while running', async () => {
    // The tab bar is native: each tab screen hands its label to it as `title`.
    const tabs = () =>
      screen.container.queryAll((node) => typeof node.props.screenKey === 'string');
    const tabLabels = () => tabs().map((node) => node.props.title);
    // What VoiceOver and TalkBack say, set with the label: left alone, iOS kept the launch language.
    const spokenNames = () => tabs().map((node) => node.props.tabBarItemAccessibilityLabel);
    await renderRouter(routes);
    expect(tabLabels()).toEqual(['Map', 'Calendar', 'Contacts', 'Profile']);
    expect(spokenNames()).toEqual(['Map', 'Calendar', 'Contacts', 'Profile']);

    await act(() => setDeviceLocales([{ languageTag: 'de-AT' }, { languageTag: 'en-US' }]));

    expect(tabLabels()).toEqual(['Karte', 'Kalender', 'Kontakte', 'Profil']);
    expect(spokenNames()).toEqual(['Karte', 'Kalender', 'Kontakte', 'Profil']);
  });
});
