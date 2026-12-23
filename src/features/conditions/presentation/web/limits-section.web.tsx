import { useId, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { useFormatter } from '@/core/web/use-formatter.web';
import {
  TOUR_TYPE_I18N_KEYS,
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
} from '../../domain/limits';
import {
  endLabel,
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
  type LimitSpec,
} from '../limits-text';
import { saveLimitOverrides, useLimitOverrides } from '../use-limits';
import styles from './limits-section.module.css';

const c = classes(styles);

/**
 * Profile → Recommendations on the web (#88, owner 2026-12-18): pick an activity, then per factor
 * when a day turns mixed and when poor, on a slider in that status's colour or typed (O-13); an
 * empty field, or the slider's far end, is never.
 */
export function RecommendationLimitsSection() {
  const { t } = useTranslation();
  const fmt = useFormatter();
  const overrides = useLimitOverrides();
  const [type, setType] = useState<TourType>('skitour');
  // What "Restore defaults" replaced, until another change: it resets without asking (owner,
  // 2026-12-18), so it can be taken back (round 1 of the follow-up, F-G1-reset-no-confirm).
  const [undo, setUndo] = useState<{ type: TourType; limits: Limits } | null>(null);
  const limits = limitsOf(type, overrides);
  const save = (key: LimitKey, limit: Limit) => {
    setUndo(null);
    void saveLimitOverrides(withLimit(overrides, type, key, limit));
  };
  const name = (value: TourType) =>
    t(`tours.type.${TOUR_TYPE_I18N_KEYS[value]}` as 'tours.type.hiking');

  return (
    <div className={c('limits')}>
      <p className={c('hint')}>{t('conditions.limits.intro')}</p>
      <label className={c('activity')}>
        <span className={c('label')}>{t('conditions.limits.activities')}</span>
        <span className={c('select-wrap')}>
          <select
            className={c('select')}
            value={type}
            onChange={(e) => setType(e.target.value as TourType)}
          >
            {TOUR_TYPE_VALUES.map((value) => (
              <option key={value} value={value}>
                {isCustom(value, overrides)
                  ? `${name(value)} (${t('conditions.limits.custom')})`
                  : name(value)}
              </option>
            ))}
          </select>
          <BaseIcon name="expand_more" size="sm" className={c('chevron')} />
        </span>
      </label>
      {limitKeysOf(type).map((key) => {
        const spec = specOf(type, key);
        const under = isUnder(type, key);
        const current = limits[key]!;
        const footer = factorFooter(t, fmt, type, key, current);
        return (
          <fieldset key={`${type}-${key}`} className={c('factor')}>
            <legend className={c('legend')}>{factorTitle(t, type, key)}</legend>
            {spec.ends.map((end) =>
              spec.unit === 'level' ? (
                <label key={end} className={c('field')}>
                  <span className={c('label')}>{endLabel(t, type, key, end)}</span>
                  <span className={c('select-wrap')}>
                    <select
                      className={c('select')}
                      value={current[end] ?? ''}
                      onChange={(e) =>
                        save(
                          key,
                          withEnd(
                            current,
                            end,
                            e.target.value ? Number(e.target.value) : null,
                            under,
                          ),
                        )
                      }
                    >
                      {[1, 2, 3, 4, 5].map((level) => (
                        <option key={level} value={level}>
                          {limitValue(t, fmt, spec, level)}
                        </option>
                      ))}
                      <option value="">{t('conditions.limits.never')}</option>
                    </select>
                    <BaseIcon name="expand_more" size="sm" className={c('chevron')} />
                  </span>
                </label>
              ) : (
                <LimitControl
                  key={end}
                  label={endLabel(t, type, key, end)}
                  end={end}
                  spec={spec}
                  under={under}
                  value={current[end]}
                  unit={t(`conditions.limits.unit.${spec.unit}` as 'conditions.limits.unit.kmh', {
                    value: '',
                  }).trim()}
                  never={t('conditions.limits.never')}
                  hint={rejectedHint(t, fmt, spec, under)}
                  onCommit={(value) => save(key, withEnd(current, end, value, under))}
                />
              ),
            )}
            {footer ? <p className={c('hint')}>{footer}</p> : null}
          </fieldset>
        );
      })}
      {isCustom(type, overrides) ? (
        <BaseButton
          variant="text"
          onClick={() => {
            setUndo(overrides[type] ? { type, limits: overrides[type] } : null);
            void saveLimitOverrides(withoutActivity(overrides, type));
          }}
        >
          <BaseIcon name="replay" />
          {t('conditions.limits.reset')}
        </BaseButton>
      ) : undo?.type === type ? (
        <BaseButton
          variant="text"
          onClick={() => {
            setUndo(null);
            void saveLimitOverrides({ ...overrides, [type]: undo.limits });
          }}
        >
          <BaseIcon name="undo" />
          {t('conditions.limits.undoReset')}
        </BaseButton>
      ) : null}
    </div>
  );
}

/**
 * One end of a limit: its number typed, saved when left (a half-typed "4" of "45" is not a limit),
 * and a slider under it, saved when let go; its far end is never.
 */
function LimitControl({
  label,
  end,
  spec,
  under,
  value,
  unit,
  never,
  hint,
  onCommit,
}: {
  label: string;
  end: End;
  spec: LimitSpec;
  under: boolean;
  value: number | null;
  unit: string;
  never: string;
  /** Said after a rejected entry: "Not saved: enter 5 to 150 km/h." */
  hint: string;
  onCommit: (value: number | null) => void;
}) {
  const hintId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  // Typed outside the range or not a number: the field keeps its value and says what fits, until
  // another value stands (slider, restore) or a new entry starts (round 19, F-G10-limit-hint-stale).
  const [rejectedAt, setRejectedAt] = useState<{ value: number | null } | null>(null);
  const [sliding, setSliding] = useState<number | null>(null);
  const rejected = rejectedAt?.value === value && sliding == null;
  const range = stepRange(spec, under);
  const shown = sliding != null ? fromStep(spec, under, sliding) : value;
  const position = sliding ?? toStep(spec, under, value);
  const fill = `${((position - range.min) / (range.max - range.min)) * 100}%`;
  const commit = () => {
    if (draft == null) return;
    const next = parseLimit(spec, under, draft, never);
    setDraft(null);
    setRejectedAt(next === undefined ? { value } : null);
    if (next !== undefined) onCommit(next);
  };
  const letGo = () => {
    if (sliding == null) return;
    setSliding(null);
    const next = fromStep(spec, under, sliding);
    if (next !== value) onCommit(next);
  };
  return (
    <div className={c('end')}>
      <label className={c('field')}>
        <span className={c('label')}>{label}</span>
        <span className={c('input-wrap')}>
          <input
            className={c('input')}
            type="text"
            inputMode={spec.min < 0 ? 'text' : spec.step < 1 ? 'decimal' : 'numeric'}
            placeholder={never}
            aria-invalid={rejected || undefined}
            aria-describedby={rejected ? hintId : undefined}
            value={draft ?? (shown == null ? '' : String(shown))}
            onChange={(e) => {
              setDraft(e.target.value);
              setRejectedAt(null);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
          />
          <span className={c('unit')}>{unit}</span>
        </span>
      </label>
      {rejected ? (
        <p id={hintId} className={c('rejected')} role="alert">
          {hint}
        </p>
      ) : null}
      <input
        className={c('range', shown == null ? 'range--never' : `range--${end}`)}
        type="range"
        aria-label={label}
        aria-valuetext={shown == null ? never : `${shown} ${unit}`}
        style={{ '--fill': fill } as CSSProperties}
        min={range.min}
        max={range.max}
        step={spec.step}
        value={position}
        onChange={(e) => {
          setSliding(Number(e.target.value));
          setRejectedAt(null);
        }}
        onPointerUp={letGo}
        onKeyUp={letGo}
        onBlur={letGo}
      />
    </div>
  );
}
