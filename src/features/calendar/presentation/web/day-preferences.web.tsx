import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { AdaptiveOverlay } from '@/core/web/adaptive-overlay.web';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import {
  TOUR_TYPE_COLORS,
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_ICONS,
  TOUR_TYPE_VALUES,
  type TourType,
} from '@/features/tours/data/models/tour-type';

import styles from './day-preferences.module.css';

const c = classes(styles);

function useTypeLabel() {
  const { t } = useTranslation('web');
  const tk = t as unknown as (key: string) => string;
  return (type: TourType) => tk(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}`);
}

/**
 * On a free day while availability is edited (#34): the activities picked for it, or an invitation
 * to pick some. Its own button: a press never marks or clears the day under it.
 */
export function PreferenceButton({
  types,
  onOpen,
}: {
  types: readonly TourType[];
  onOpen: () => void;
}) {
  const { t } = useTranslation('web');
  const label = useTypeLabel();
  const named = types.map(label).join(', ');
  return (
    <button
      type="button"
      className={c('pref-button')}
      aria-label={
        types.length
          ? t('calendar.availability.wouldLike', { types: named })
          : t('calendar.availability.pickPreferences')
      }
      // The day cell marks on pointer down (drag to select): the button keeps it to itself.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      {types.length ? (
        types.map((type) => (
          <BaseIcon
            key={type}
            name={TOUR_TYPE_ICONS[type]}
            size="xs"
            style={{ color: TOUR_TYPE_COLORS[type] }}
          />
        ))
      ) : (
        <>
          <BaseIcon name="add" size="xs" />
          <span className={c('pref-button-label')}>
            {t('calendar.availability.preferencesLabel')}
          </span>
        </>
      )}
    </button>
  );
}

/** A free day's activities to pick from, any number; each tap applies to the edit at once. */
export function PreferenceSheet({
  title,
  types,
  onToggle,
  onClose,
}: {
  title: string;
  types: readonly TourType[];
  onToggle: (type: TourType) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('web');
  const label = useTypeLabel();
  return (
    <AdaptiveOverlay title={title} onClose={onClose}>
      <div className={c('sheet-body')}>
        <p className={c('hint')}>{t('calendar.availability.preferencesHint')}</p>
        <div
          className={c('type-chips')}
          role="group"
          aria-label={t('calendar.availability.preferencesLabel')}
        >
          {TOUR_TYPE_VALUES.map((type) => {
            const on = types.includes(type);
            return (
              <button
                key={type}
                type="button"
                className={c('type-chip', { selected: on })}
                aria-pressed={on}
                style={{ '--chip-type': TOUR_TYPE_COLORS[type] } as CSSProperties}
                onClick={() => onToggle(type)}
              >
                <BaseIcon name={TOUR_TYPE_ICONS[type]} className={c('type-icon')} />
                <span>{label(type)}</span>
              </button>
            );
          })}
        </div>
        <div className={c('actions')}>
          <BaseButton variant="primary" size="sm" onClick={onClose}>
            {t('calendar.availability.preferencesDone')}
          </BaseButton>
        </div>
      </div>
    </AdaptiveOverlay>
  );
}

/** Someone's activities for a day, read only: each glyph in its colour, with its name. */
export function PreferenceList({ types }: { types: readonly TourType[] }) {
  const label = useTypeLabel();
  return (
    <span className={c('pref-list')}>
      {types.map((type) => (
        <span key={type} className={c('pref-item')}>
          <BaseIcon
            name={TOUR_TYPE_ICONS[type]}
            size="xs"
            style={{ color: TOUR_TYPE_COLORS[type] }}
          />
          {label(type)}
        </span>
      ))}
    </span>
  );
}
