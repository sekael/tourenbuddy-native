import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { Alert } from 'react-native';

import { todayKey } from '@/features/calendar/domain/calendar-dates';
import { openTour } from '@/features/map/presentation/open-tour';
import type { InboxNotification } from '@/features/notifications/domain/entities/inbox-notification';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

import { useInboxStore } from './stores/inbox-store';

/** The tour an entry opens. A collision names the actor's tour; it opens the recipient's own. */
export function targetTourId(entry: InboxNotification): string | null {
  const own = entry.ref.other_tour_id;
  return entry.action === 'collision' && typeof own === 'string' ? own : entry.tourId;
}

/**
 * Tours the user may open: their own and those they are a partner on. A component passes the
 * lists it renders from, so that its answer follows them.
 */
export function canOpenTour(
  tourId: string,
  { tours, friendTours }: { tours: Tour[]; friendTours: Tour[] } = useToursStore.getState(),
): boolean {
  return (
    tours.some((t) => t.id === tourId) || friendTours.some((t) => t.id === tourId && t.isPartner)
  );
}

/**
 * `canOpenTour` on the server's answer, not the store's: the friends' list may predate a lost
 * share, and at launch (a link opened the app) the own tours may still be on their way (#100).
 */
export async function mayOpenTour(tourId: string): Promise<boolean> {
  await useToursStore.getState().loadFriendTours();
  if (canOpenTour(tourId)) return true;
  await useToursStore.getState().loadTours();
  return canOpenTour(tourId);
}

/**
 * Where an entry leads (notification-inbox D7: acting happens on the subject), shared by a tap in
 * the inbox and a tapped push: the calendar for a weekly summary, friend requests or the contacts
 * for a friend request, the overlaps for a backfill, else the tour on the map, if the user may
 * still open it. A tab is reached with `dismissTo`: from the inbox sheet `navigate` would stack a
 * second set of tabs inside the sheet.
 */
export async function openInboxEntry(entry: InboxNotification, t: TFunction) {
  if (entry.action === 'weekly') {
    const today = todayKey();
    const dates = Array.isArray(entry.ref.dates) ? entry.ref.dates : [];
    const day = dates
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .find((d) => d >= today);
    router.dismissTo(day ? { pathname: '/calendar', params: { day } } : '/calendar');
    return;
  }
  if (entry.action === 'received') {
    router.dismissTo({ pathname: '/contacts', params: { open: 'requests' } });
    return;
  }
  if (entry.action === 'responded') {
    router.dismissTo('/contacts');
    return;
  }
  if (entry.action === 'backfill' && typeof entry.ref.friendship_id === 'string') {
    router.push({ pathname: '/tour-overlaps', params: { friendshipId: entry.ref.friendship_id } });
    return;
  }
  const tourId = targetTourId(entry);
  if (!tourId || entry.action === 'deleted') {
    Alert.alert(t('inbox.unavailable'));
    return;
  }
  if (await mayOpenTour(tourId)) openTour(tourId);
  else Alert.alert(t('inbox.unavailable'));
}

/** A push or email link (`…?notification=<id>`): read, then open its subject. */
export async function openNotificationLink(id: string, t: TFunction) {
  const entry = await useInboxStore.getState().find(id);
  if (!entry) {
    Alert.alert(t('inbox.unavailable'));
    return;
  }
  void useInboxStore.getState().markRead(entry.id);
  await openInboxEntry(entry, t);
}
