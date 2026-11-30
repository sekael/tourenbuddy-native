import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { classes } from '@/core/web/classes';

import styles from './calendar-nav.module.css';

const c = classes(styles);
export type CalendarView = 'planned' | 'seasons';

const ITEMS: { view: CalendarView; label: 'calendar.nav.planned' | 'calendar.nav.seasons' }[] = [
  { view: 'planned', label: 'calendar.nav.planned' },
  { view: 'seasons', label: 'calendar.nav.seasons' },
];

/**
 * Planned · Seasons as the app's segmented control under the title (polish-web): the app's
 * navigation took the bottom bar and the rail, so the calendar keeps none of its own. Planned
 * pressed again jumps to today (the caller's `onSelect`).
 */
export function CalendarNav({
  active,
  onSelect,
}: {
  active: CalendarView;
  onSelect: (view: CalendarView) => void;
}) {
  const { t } = useTranslation('web');
  return (
    <div
      className={c('segments')}
      role="group"
      aria-label={t('calendar.title')}
      data-tab-indicator
      style={
        {
          '--tab-index': ITEMS.findIndex((i) => i.view === active),
          '--tab-count': ITEMS.length,
        } as CSSProperties
      }
    >
      {ITEMS.map(({ view, label }) => (
        <button
          key={view}
          type="button"
          aria-pressed={active === view}
          data-tour={view === 'seasons' ? 'nav-seasons' : 'nav-planned'}
          onClick={() => onSelect(view)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
}
