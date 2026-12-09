import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import { openTour } from '@/features/map/presentation/open-tour';
import type { InboxNotification } from '@/features/notifications/domain/entities/inbox-notification';
import { openInboxEntry } from '@/features/notifications/presentation/inbox-navigation';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import { useTourFiltersStore } from '@/features/tours/presentation/stores/tour-filters-store';

import i18n from '@/core/i18n';
import { LocationManager } from '@maplibre/maplibre-react-native';
import { clearMyLocation } from '@/features/map/presentation/my-location';

import { signIn } from '../support/auth';
import { hasSwiftText, swiftButtonLabelled } from '../support/swift-ui';
import { routes as appRoutes } from './routes';

// iOS map controls and routing. A slot stands in for the `NativeTabs` layout, which Jest renders
// with every tab mounted; the tab bar itself is native UI, checked in the Simulator. The map's
// controls are React Native over glass; the sheets' toolbars are SwiftUI, which Jest renders as
// inert native views carrying their props.
const routes = { ...appRoutes, '(tabs)/_layout': Slot };

type Node = ReturnType<typeof screen.container.queryAll>[number];
type Props = Record<string, unknown> & { modifiers?: { $type: string; label?: string }[] };

const nodes = (match: (props: Props) => boolean) =>
  screen.container.queryAll((node) => match(node.props as Props));

/** A SwiftUI view announced as `label` (a sheet's close button). */
const labelled = (label: string) =>
  nodes((p) => !!p.modifiers?.some((m) => m.$type === 'accessibilityLabel' && m.label === label));

async function press(node: Node) {
  await act(() => fireEvent(node, 'buttonPress'));
}

const MAP_CONTROLS = ['Search places', 'My Tours', 'Add tour', 'Map layers'];

// The tabs are for a signed-in user (`test/app/auth.test.tsx` covers signing in).
beforeEach(() => signIn());

describe('app navigation (iOS map controls)', () => {
  it('should hold the map controls in one row: search, my tours, add tour, map', async () => {
    await renderRouter(routes);

    // The round controls are React Native buttons; the capsule's two parts are SwiftUI buttons
    // in one glass pill, named by their modifiers.
    const name = (p: Props) =>
      (p.accessibilityRole === 'button'
        ? p.accessibilityLabel
        : p.modifiers?.find((m) => m.$type === 'accessibilityLabel')?.label) as string | undefined;
    const labels = nodes((p) => MAP_CONTROLS.includes(name(p) ?? ''))
      .map((node) => name(node.props as Props))
      .filter((label, i, all) => label !== all[i - 1]);
    expect(labels).toEqual(MAP_CONTROLS);
  });

  it('should credit swisstopo beside the controls, as a button to the sources', async () => {
    await renderRouter(routes);

    expect(screen.getByRole('button', { name: '© swisstopo' })).toBeOnTheScreen();
  });

  it('should leave the tours sheet without a close button, filters and add apart', async () => {
    await renderRouter(routes, { initialUrl: '/tours' });

    // Swiped down to close; the switch in the middle keeps room on both sides.
    expect(labelled('Close')).toEqual([]);
    // The toolbar's button, not the map capsule's part of the same name under the sheet.
    const placement = (label: string) =>
      labelled(label)
        .map((found) => {
          let node: Node | null = found;
          while (node && !(node.props as Props).extraProps) node = node.parent;
          return (node?.props as { extraProps?: { placement?: string } } | undefined)?.extraProps
            ?.placement;
        })
        .find(Boolean);
    expect(placement('Filters')).toBe('topBarLeading');
    expect(placement('Add tour')).toBe('topBarTrailing');
  });

  it('should open the tours list without the last search and filters, in the order picked', async () => {
    const filters = useTourFiltersStore.getState();
    filters.setSort('name');
    filters.setTab('friends');
    filters.setQuery('owned', 'Balm');
    filters.setFilters('owned', { completion: 'done' });
    filters.setFilters('friends', { completion: 'open' });

    await renderRouter(routes, { initialUrl: '/tours' });

    const opened = useTourFiltersStore.getState();
    expect(opened.tab).toBe('owned');
    expect(opened.owned.query).toBe('');
    expect(opened.owned.filters.completion).toBe('all');
    expect(opened.friends.filters.completion).toBe('all');
    expect(opened.sort).toBe('name');
  });

  it('should keep the friend picked on a contact when their tours open', async () => {
    useTourFiltersStore.getState().showFriendTours('friend-1');

    await renderRouter(routes, { initialUrl: '/tours?tab=friends' });

    const opened = useTourFiltersStore.getState();
    expect(opened.tab).toBe('friends');
    expect([...opened.friends.filters.ownerIds]).toEqual(['friend-1']);
  });

  it('should put the trail overlays on the map while a tour is planned, one tap each', async () => {
    useMapStore.setState({ overlays: [] });
    await renderRouter(routes, { initialUrl: '/plan' });

    // The map sits under the step's sheet, so the tree marks it hidden from the sheet's view.
    const chip = () =>
      screen.getByRole('button', { name: 'Hiking trails', includeHiddenElements: true });
    expect(chip()).not.toBeSelected();
    await act(() => fireEvent.press(chip()));

    expect(useMapStore.getState().overlays).toEqual(['hiking']);
    expect(chip()).toBeSelected();
    // Browsing has its own controls, not these.
    expect(
      screen.queryByRole('button', { name: 'My Tours', includeHiddenElements: true }),
    ).toBeNull();
  });

  it.each(['/calendar', '/contacts', '/profile'])(
    'should show no map controls on %s',
    async (url) => {
      await renderRouter(routes, { initialUrl: url });

      expect(screen.queryByRole('button', { name: 'Map layers' })).toBeNull();
    },
  );

  it('should open Profile as a place, not as a sheet', async () => {
    await renderRouter(routes, { initialUrl: '/profile' });

    // The title is the SwiftUI navigation bar's.
    expect(
      nodes(
        (p) =>
          !!p.modifiers?.some(
            (m) => m.$type === 'navigationTitle' && (m as { title?: string }).title === 'Profile',
          ),
      ),
    ).not.toEqual([]);
    expect(labelled('Close')).toEqual([]);
  });

  it('should open the map button as a sheet and close back to the map', async () => {
    await renderRouter(routes);

    // The round map controls are SwiftUI buttons in blue glass, as the capsule's parts.
    await press(labelled('Map layers')[0]!);
    expect(screen).toHavePathname('/map-layers');

    await press(labelled('Close')[0]);

    expect(screen).toHavePathname('/');
  });

  it('should keep one lookup sheet when the map is tapped again while it is open', async () => {
    await renderRouter(routes);
    const lookUp = (id: string) =>
      act(() => {
        useMapStore.getState().showTrails([{ overlay: 'ski', id, lines: [], route: null }], 0);
        router.push('/trail');
      });

    await lookUp('first');
    await lookUp('second');
    await press(labelled('Close')[0]);

    // One Close is back on the map, and the closed sheet kept its card while it slid away.
    expect(screen).toHavePathname('/');
    expect(useMapStore.getState().trailCard?.candidates[0]?.id).toBe('second');
  });

  it('should open a tour from a sheet over Profile on the map, the sheet closed', async () => {
    await renderRouter(routes, { initialUrl: '/profile' });
    await act(() => router.push('/inbox'));

    await act(() => openTour('t1'));

    expect(screen).toHavePathname('/tour/t1');
    expect(useMapStore.getState().selectedTourId).toBe('t1');
    // Closing it shows the map, not the inbox or Profile.
    await press(labelled('Close')[0]);
    expect(screen).toHavePathname('/');
  });

  it('should take a tour opened from the seasons back to the calendar, the map left as it was', async () => {
    await renderRouter(routes, { initialUrl: '/calendar' });

    await act(() => openTour('t1', 'seasons'));
    expect(screen).toHavePathname('/tour/t1');

    await press(labelled('Back to the seasons')[0]);
    expect(screen).toHavePathname('/calendar');
    expect(useMapStore.getState().selectedTourId).toBeNull();
  });

  it('should open friend requests from the inbox in the Contacts tab, ready to open again', async () => {
    const app = await renderRouter(routes, { initialUrl: '/profile' });
    const received = { action: 'received', ref: {}, tourId: null } as unknown as InboxNotification;
    await act(() => router.push('/inbox'));

    await act(() => openInboxEntry(received, i18n.t));

    // The inbox sheet closed, not a second set of tabs inside it.
    expect(screen).toHavePathname('/contacts');
    expect(app.getRouterState()!.routes[0]!.state!.routes.map((r) => r.name)).toEqual(['(tabs)']);
    // The requests page (asking an unverified user to verify), its request used up: the tab
    // stays mounted, and the next notification's request must differ from what it last saw.
    expect(nodes((p) => p.title === 'Verify your phone to connect with other users.')).toHaveLength(
      1,
    );
    expect(screen).toHaveSearchParams({});
  });

  it('should open the profile edit page over the friend requests from "Verify phone number"', async () => {
    await renderRouter(routes, { initialUrl: '/contacts?open=requests' });

    await press(swiftButtonLabelled('Verify phone number'));

    // In the Contacts tab, over the requests (back returns to them), not the Profile tab.
    expect(screen).toHavePathname('/contacts');
    expect(hasSwiftText('Add phone number')).toBe(true);
  });

  it("should open the app tour's phone row on the profile edit page, the link used up", async () => {
    await renderRouter(routes, { initialUrl: '/profile?open=edit' });

    expect(hasSwiftText('Add phone number')).toBe(true);
    // The tab stays mounted (`NativeTabs`): the same link next time must differ from this one.
    expect(screen).toHaveSearchParams({});
  });

  it('should offer no way back to the calendar on a tour opened on the map', async () => {
    await renderRouter(routes);

    await act(() => openTour('t1'));

    expect(labelled('Back to the calendar')).toEqual([]);
    expect(labelled('Back to the seasons')).toEqual([]);
  });
});

describe('my location on the map (iOS)', () => {
  const device = LocationManager as unknown as {
    emit: (fix: { coords: { longitude: number; latitude: number }; timestamp: number }) => void;
  };
  const here = { coords: { longitude: 7.909, latitude: 46.5935 }, timestamp: Date.now() / 1000 };
  const puck = () => screen.queryByTestId('maplibre-GeoJSONSource-my-location');
  /** The button's state, as VoiceOver reads it after its name. */
  const value = () =>
    (labelled('My location')[0]!.props as Props).modifiers!.find(
      (m) => m.$type === 'accessibilityValue',
    ) as { value?: string } | undefined;

  afterEach(() => clearMyLocation());

  it('should show the position from its button, fly there, and hide it on the next press', async () => {
    await renderRouter(routes);
    expect(puck()).toBeNull();
    expect(value()?.value).toBe('Off');

    await press(labelled('My location')[0]!);
    await act(async () => device.emit(here));

    expect(puck()).not.toBeNull();
    expect(value()?.value).toBe("Shown, away from the map's middle");
    // The map flew there; it reports where it settled, and the button says the map is on it.
    await act(async () => useMapStore.getState().setView([7.909, 46.5935], 14));
    expect(value()?.value).toBe("Shown in the map's middle");

    await press(labelled('My location')[0]!);
    expect(puck()).toBeNull();
    expect(value()?.value).toBe('Off');
  });

  it('should hide the button while a track is drawn, the dot staying on the map', async () => {
    await renderRouter(routes);
    await press(labelled('My location')[0]!);
    await act(async () => device.emit(here));

    await act(async () => useMapStore.setState({ mode: 'draw' }));

    expect(labelled('My location')).toEqual([]);
    expect(puck()).not.toBeNull();
    await act(async () => useMapStore.setState({ mode: 'browse' }));
  });
});
