import type { TourType } from '@/features/tours/data/models/tour-type';

type Translate = (key: string) => string;

/** An example contact: what a row of the contacts list shows. */
export type DemoContact = { id: string; name: string; phone: string };
/** An example tour of the user's own: what a row of My Tours shows. */
export type DemoTour = { id: string; name: string; type: TourType; detail: string };

/**
 * The app tour's examples (#38), for a new user whose lists are still empty: built here from the
 * catalog and handed down only while the tour shows that list (the calendar tour's demo chips are
 * the model). Never written to a store, the cache or the server, and never tappable.
 */
export function demoContacts(t: Translate): DemoContact[] {
  return [
    { id: 'demo-contact-1', name: t('onboarding.demo.contact1'), phone: '+41 79 123 45 67' },
    { id: 'demo-contact-2', name: t('onboarding.demo.contact2'), phone: '+41 78 765 43 21' },
  ];
}

export function demoTour(t: Translate): DemoTour {
  return {
    id: 'demo-tour',
    name: t('onboarding.demo.tourName'),
    type: 'skitour',
    detail: t('onboarding.demo.tourDetail'),
  };
}
