import { useTranslation } from 'react-i18next';

import { demoTour } from '@/features/onboarding/presentation/demo-entries';
import { useTourHere } from '@/features/onboarding/presentation/tour-return';
import { ToursSheet } from '@/features/tours/presentation/tours-sheet';

/** My Tours; while the app tour shows it, an example for an empty list (#38). */
export default function ToursRoute() {
  const { t } = useTranslation();
  const tour = useTourHere('/tours');
  return <ToursSheet demo={tour ? demoTour(t as unknown as (key: string) => string) : null} />;
}
