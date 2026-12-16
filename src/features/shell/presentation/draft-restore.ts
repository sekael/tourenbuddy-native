import { router, usePathname, type Href } from 'expo-router';
import { useEffect } from 'react';

import { handOver, takeKeptDraft, type KeptDraft } from '@/core/drafts/drafts';
import type { KeptContact } from '@/features/contacts/presentation/contact-form-screen';
import {
  restoreTourDraft,
  type KeptTour,
} from '@/features/tours/presentation/stores/tour-draft-store';

/** Users whose kept draft was looked for this launch, and those whose form it reopened. */
let checked: string | null = null;
let restoredFor: string | null = null;

/** A kept draft reopened its form for this user this launch: the welcome waits for the next. */
export const restoredDraftFor = (userId: string | null) => !!userId && restoredFor === userId;

/**
 * Where a kept draft's form (or a tour's map step) lives, its values handed over on the way (#40).
 * Closing it leads back to where it was opened from, as it did before the restart.
 */
function reopen(kept: KeptDraft): Href | null {
  if (kept.kind === 'tour') {
    const tour = kept.value as KeptTour;
    // Alone over the map, as it comes back from the map's route step: an edited tour's sheet opens
    // when the form closes (`returnTo`). Its sheet opened under it in the same moment, iOS lost
    // the form.
    restoreTourDraft(
      tour.mode === 'create' ? tour : { ...tour, returnTo: tour.returnTo ?? tour.tourId },
    );
    // Closed in the route step or the drawing: that step, with its points; Done leads to the form.
    const work = tour.stepWork;
    if (work?.at === 'draw') return '/draw';
    if (work?.at === 'plan')
      return { pathname: '/plan', params: work.back ? { back: '1' } : { keep: '1' } };
    if (tour.mode === 'create') return '/tour/edit';
    return {
      pathname: '/tour/edit',
      params: { id: tour.tourId!, ...(tour.mode === 'suggest' ? { suggest: '1' } : {}) },
    };
  }
  handOver(kept);
  if (kept.kind === 'contact') {
    // Over the Contacts list, a contact's page on it as a tap in the list opens it (not its sheet).
    const { id } = kept.value as KeptContact;
    if (!id) {
      router.navigate('/contacts');
      return '/contact/edit';
    }
    router.navigate({ pathname: '/contacts', params: { open: `contact:${id}` } });
    return { pathname: '/contact/edit', params: { id } };
  }
  if (kept.kind === 'profile') return '/profile?open=edit';
  handOver(null);
  return null;
}

/**
 * After a restart (#40): the form the app was closed on opens again with the values it had, once
 * per launch and user, as soon as the signed-in app shows (after sign-in and the terms).
 */
export function useDraftRestore(userId: string | null) {
  const pathname = usePathname();
  useEffect(() => {
    if (!userId || checked === userId) return;
    if (pathname.startsWith('/auth') || pathname === '/accept-terms') return;
    checked = userId;
    const kept = takeKeptDraft(userId);
    const href = kept && reopen(kept);
    if (!href) return;
    restoredFor = userId;
    router.push(href);
  }, [userId, pathname]);
}
