import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { IconName } from '@/core/adaptive/icons';
import { ListRow, ListSection, PickerRow, SliderRow } from '@/core/adaptive/list';
import { Page } from '@/core/adaptive/screen';
import { useFormatter } from '@/core/i18n/format';
import { color } from '@/core/theme/tokens';
import {
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_ICONS,
  TOUR_TYPE_VALUES,
  type TourType,
} from '@/features/tours/data/models/tour-type';

import {
  isCustom,
  isUnder,
  limitsOf,
  withEnd,
  withLimit,
  withoutActivity,
  type Limit,
  type LimitKey,
  type Limits,
} from '../domain/limits';
import {
  endLabel,
  entryHint,
  factorFooter,
  factorTitle,
  fromStep,
  limitKeysOf,
  limitValue,
  parseLimit,
  rejectedHint,
  specOf,
  stepRange,
  toStep,
  type End,
} from './limits-text';
import { saveLimitOverrides, useLimitOverrides } from './use-limits';

const activityName = (t: TFunction, type: TourType): string =>
  t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking');

/**
 * Profile → Recommendations (#88, owner 2026-12-18): the activities, each with the limits it is
 * judged by, the user's own or the defaults.
 */
export function RecommendationLimitsPage({ onOpen }: { onOpen: (type: TourType) => void }) {
  const { t } = useTranslation();
  const overrides = useLimitOverrides();
  return (
    <Page title={t('conditions.limits.title')}>
      <ListSection title={t('conditions.limits.activities')} footer={t('conditions.limits.intro')}>
        {TOUR_TYPE_VALUES.map((type) => (
          <ListRow
            key={type}
            title={activityName(t, type)}
            icon={TOUR_TYPE_ICONS[type] as IconName}
            value={
              isCustom(type, overrides)
                ? t('conditions.limits.custom')
                : t('conditions.limits.standard')
            }
            onPress={() => onOpen(type)}
          />
        ))}
      </ListSection>
    </Page>
  );
}

/** Each end's slider in the colour of the status it sets: mixed amber, poor red. */
const END_TINT: Record<End, string> = { caution: color.statusMixed, bad: color.statusPoor };

/**
 * One activity's limits: per factor when a day turns mixed and when poor, each on a slider in that
 * status's colour, its value typed in as well (owner, 2026-12-18, O-13); and back to defaults.
 */
export function ActivityLimitsPage({ type }: { type: TourType }) {
  const { t } = useTranslation();
  const fmt = useFormatter();
  const overrides = useLimitOverrides();
  const limits = limitsOf(type, overrides);
  // What "Restore defaults" replaced, until another change: it resets without asking (owner,
  // 2026-12-18), so it can be taken back (round 1 of the follow-up, F-G1-reset-no-confirm).
  const [undo, setUndo] = useState<Limits | null>(null);
  // The save's promise: iOS holds the slider at its new value until the server has it.
  const save = (key: LimitKey, limit: Limit) => {
    setUndo(null);
    return saveLimitOverrides(withLimit(overrides, type, key, limit));
  };

  return (
    // A form: Android types a value in place, and the list then ends at the keyboard with the field
    // above it (round 9, F-G19-keyboard-covers-field).
    <Page form title={activityName(t, type)}>
      {limitKeysOf(type).map((key) => {
        const spec = specOf(type, key);
        const under = isUnder(type, key);
        const current = limits[key]!;
        const range = stepRange(spec, under);
        return (
          <ListSection
            key={key}
            title={factorTitle(t, type, key)}
            footer={factorFooter(t, fmt, type, key, current) || undefined}
          >
            {spec.ends.map((end) =>
              spec.unit === 'level' ? (
                <PickerRow<number>
                  key={end}
                  title={endLabel(t, type, key, end)}
                  value={toStep(spec, under, current[end])}
                  options={[1, 2, 3, 4, 5, 6].map((step) => ({
                    value: step,
                    label: limitValue(t, fmt, spec, fromStep(spec, under, step)),
                  }))}
                  onChange={(step) =>
                    void save(key, withEnd(current, end, fromStep(spec, under, step), under))
                  }
                />
              ) : (
                <SliderRow
                  key={end}
                  title={endLabel(t, type, key, end)}
                  value={toStep(spec, under, current[end])}
                  min={range.min}
                  max={range.max}
                  step={spec.step}
                  // At never the track turns grey: nothing of it is mixed or poor.
                  tint={current[end] == null ? color.outlineVariant : END_TINT[end]}
                  format={(step) => limitValue(t, fmt, spec, fromStep(spec, under, step))}
                  onChange={(step) =>
                    save(key, withEnd(current, end, fromStep(spec, under, step), under))
                  }
                  entry={{
                    title: factorTitle(t, type, key),
                    text: current[end] == null ? '' : String(current[end]),
                    hint: entryHint(t, fmt, spec, under, endLabel(t, type, key, end), current[end]),
                    never: t('conditions.limits.neverButton'),
                    signed: spec.min < 0,
                    decimal: spec.step < 1,
                    rejected: rejectedHint(t, fmt, spec, under),
                    onSubmit: (text) => {
                      const value = parseLimit(spec, under, text, t('conditions.limits.never'));
                      if (value === undefined) return false;
                      void save(key, withEnd(current, end, value, under));
                    },
                  }}
                />
              ),
            )}
          </ListSection>
        );
      })}
      {isCustom(type, overrides) ? (
        <ListSection>
          <ListRow
            title={t('conditions.limits.reset')}
            icon="replay"
            chevron={false}
            onPress={() => {
              setUndo(overrides[type] ?? null);
              void saveLimitOverrides(withoutActivity(overrides, type));
            }}
          />
        </ListSection>
      ) : undo ? (
        <ListSection>
          <ListRow
            title={t('conditions.limits.undoReset')}
            icon="undo"
            chevron={false}
            onPress={() => {
              setUndo(null);
              void saveLimitOverrides({ ...overrides, [type]: undo });
            }}
          />
        </ListSection>
      ) : null}
    </Page>
  );
}
