import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';

import { connectivity } from '@/core/offline/online';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { BaseIconButton } from '@/core/web/base-icon-button.web';
import { classes } from '@/core/web/classes';
import { useFormatter } from '@/core/web/use-formatter.web';
import type { Tour } from '@/features/tours/domain/entities/tour';

import {
  METEOSWISS_WEATHER,
  meteoSwissLocalUrl,
  OPEN_METEO,
  pick,
  SLF_BULLETIN,
  SLF_SNOW_MAPS,
} from '../../data/report-links';
import { recommendedOnDay, type DayAssessment, type Verdict } from '../../domain/conditions';
import {
  activityNames,
  areaName,
  dayChip,
  dayLabel,
  factorLines,
  formatDay,
  localForecastTitle,
  overviewRow,
  reasonLine,
  reportsFor,
  sourcesText,
  unbroken,
} from '../factor-text';
import {
  areaOf,
  useConditionsStore,
  useTourConditions,
  type ConditionsView,
} from '../stores/conditions-store';
import { useLocality } from '../use-locality';
import { useRecommendations } from '../use-recommendations';
import styles from './conditions.module.css';

const c = classes(styles);

/** Loading, or failed with a retry: the same in the tour sheet and the list's views. */
function PendingState({ view }: { view: ConditionsView }) {
  const { t } = useTranslation();
  // The connection is named only when it is the cause (round 18, F-G10-unavailable-blames-connection).
  const online = useStore(connectivity, (s) => s.online);
  if (view.state === 'error') {
    return (
      <>
        <p className={c('state')} role="alert">
          <BaseIcon name="cloud_off" size="sm" className={c('tone-neutral')} />
          <span>
            {t('conditions.error')}.{' '}
            {t(online ? 'conditions.errorDetail' : 'conditions.errorOffline')}
          </span>
        </p>
        <BaseButton
          variant="secondary"
          size="sm"
          className={c('retry')}
          onClick={() => void view.retry()}
        >
          <BaseIcon name="replay" size="sm" />
          {t('conditions.retry')}
        </BaseButton>
      </>
    );
  }
  return (
    <p className={c('state')} role="status" aria-busy="true">
      <BaseIcon name="schedule" size="sm" />
      {t('conditions.loading')}
    </p>
  );
}

function DayPicker({
  days,
  value,
  today,
  onChange,
}: {
  days: { day: string; verdict: Verdict }[];
  value: string;
  today: string;
  onChange: (day: string) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatter();
  return (
    <div className={c('days')} role="group" aria-label={t('conditions.days')}>
      {days.map((d) => (
        <button
          key={d.day}
          type="button"
          className={c('day')}
          aria-pressed={d.day === value}
          aria-label={`${dayLabel(t, fmt, d.day, today)}: ${t(`conditions.verdictShort.${d.verdict}`)}`}
          onClick={() => onChange(d.day)}
        >
          <span className={c('chip-dot', `status--${d.verdict}`)} aria-hidden="true" />
          {dayChip(t, fmt, d.day, today)}
        </button>
      ))}
    </div>
  );
}

/** A score out of 100 (O-21, O-22): a ring in its status colour filled to it, the number inside. */
function ScoreRing({ score, label }: { score: number; label?: string }) {
  return (
    <span
      className={c('score', { 'score--wide': score >= 100 })}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className={c('score-track')} cx="18" cy="18" r="15" />
        {score > 0 ? (
          <circle
            className={c('score-fill')}
            cx="18"
            cy="18"
            r="15"
            pathLength={100}
            strokeDasharray={`${score} 100`}
          />
        ) : null}
      </svg>
      {score}
    </span>
  );
}

function Link({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      <BaseIcon name="open_in_new" size="sm" />
      {children}
    </a>
  );
}

function Note({
  view,
  bulletin = true,
  extra,
}: {
  view: ConditionsView;
  bulletin?: boolean;
  extra?: string | null;
}) {
  const { t } = useTranslation();
  const fmt = useFormatter();
  return (
    <p className={c('note')}>
      {[
        extra,
        sourcesText(t, fmt, view.forecastAt, bulletin ? view.bulletin : null, view.stale),
        t('conditions.disclaimer'),
      ]
        .filter(Boolean)
        .join('\n\n')}
    </p>
  );
}

/** A tour's conditions in its sheet (#88), as the native detail's section. Nothing for a done tour. */
export function ConditionsPanel({ tour }: { tour: Tour }) {
  const { t, i18n } = useTranslation();
  const fmt = useFormatter();
  const tours = useMemo(() => [tour], [tour]);
  const view = useTourConditions(tours);
  const conditions = view.conditions.get(tour.id);
  const locality = useLocality(tour);
  const [picked, setPicked] = useState<string | null>(() => useConditionsStore.getState().focusDay);
  // The day view's day holds for this opening only.
  useEffect(() => useConditionsStore.setState({ focusDay: null }), []);

  if (!conditions || conditions.kind === 'none') return null;

  let body;
  if (conditions.kind === 'pending') {
    body = <PendingState view={view} />;
  } else {
    const { days, planned } = conditions;
    const today = days[0]!.day;
    const shown: DayAssessment =
      days.find((d) => d.day === picked) ?? days.find((d) => d.day === planned[0]) ?? days[0]!;
    const area = areaOf(tour);
    const lang = i18n.language;
    const reports = reportsFor(tour, shown.factors);
    const subtitle = [
      planned.includes(shown.day)
        ? t('conditions.planned', { day: dayLabel(t, fmt, shown.day, today) })
        : dayLabel(t, fmt, shown.day, today),
      area ? areaName(t, area) : null,
      tour.elevation != null
        ? t('conditions.atGoal', { height: fmt.formatElevation(tour.elevation) })
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
    body = (
      <>
        <div className={c('status verdict-head', `status--${shown.verdict}`)}>
          <div>
            <p className={c('row-title row-title--verdict')}>
              {t(`conditions.verdict.${shown.verdict}`)}
            </p>
            <p className={c('row-detail')}>{reasonLine(shown, t, fmt)}</p>
            <p className={c('row-detail')}>{subtitle}</p>
          </div>
          <ScoreRing
            score={shown.score}
            label={t('conditions.score.a11y', { score: shown.score })}
          />
        </div>
        <DayPicker days={days} value={shown.day} today={today} onChange={setPicked} />
        <ul className={c('rows')}>
          {conditions.plannedLater ? (
            <li className={c('row')}>
              <BaseIcon name="schedule" className={c('row-icon tone-neutral')} />
              <div>
                <p className={c('row-title')}>
                  {t('conditions.plannedLater', { day: formatDay(fmt, conditions.plannedLater) })}
                </p>
                <p className={c('row-detail')}>{t('conditions.tooFarDetail')}</p>
              </div>
            </li>
          ) : null}
          {factorLines(shown.factors, t, fmt, shown).map((line) =>
            line.danger ? (
              // The danger level as SLF shows it (FR-17): its colour, its name, the core zone in full.
              <li key={line.key} className={c('danger')}>
                <span
                  className={c('danger-level', `danger-level--${line.danger.level}`)}
                  aria-label={t('conditions.avalanche.levelA11y', {
                    level: line.danger.text,
                    label: line.danger.label,
                  })}
                >
                  {line.danger.text}
                </span>
                <div>
                  <p className={c('row-title row-title--verdict')}>
                    {t('conditions.avalanche.headline', { label: line.danger.label })}
                  </p>
                  {line.danger.coreZones.map((zone) => (
                    <p key={zone} className={c('row-title')}>
                      {zone}
                    </p>
                  ))}
                  <p className={c('row-detail')}>{line.danger.small}</p>
                  <p className={c('row-source')}>{line.source}</p>
                </div>
              </li>
            ) : (
              <li key={line.key} className={c('row')}>
                <BaseIcon name={line.icon} className={c('row-icon', `tone-${line.severity}`)} />
                <div>
                  <p className={c('row-title')}>{line.title}</p>
                  {line.detail ? <p className={c('row-detail')}>{line.detail}</p> : null}
                  <p className={c('row-source')}>{line.source}</p>
                </div>
              </li>
            ),
          )}
        </ul>
        <div className={c('links')}>
          {locality === undefined ? (
            // Its place is looked up: a placeholder, so the link appears once, named.
            <span className={c('link-pending')} aria-hidden="true" />
          ) : (
            <Link
              href={locality ? meteoSwissLocalUrl(locality, lang) : pick(METEOSWISS_WEATHER, lang)}
            >
              {localForecastTitle(t, fmt, locality)}
            </Link>
          )}
          {reports.bulletin ? (
            <Link href={pick(SLF_BULLETIN, lang)}>
              {reports.region
                ? t('conditions.links.slfBulletinRegion', { region: reports.region })
                : t('conditions.links.slfBulletin')}
            </Link>
          ) : null}
          {reports.snowMaps ? (
            <Link href={pick(SLF_SNOW_MAPS, lang)}>{t('conditions.links.slfSnowMaps')}</Link>
          ) : null}
          <Link href={OPEN_METEO}>{unbroken(t('conditions.links.openMeteo'))}</Link>
        </div>
        <Note view={view} bulletin={reports.bulletin} />
      </>
    );
  }

  return (
    <section className={c('panel')} aria-label={t('conditions.title')}>
      <h3 className={c('heading')}>{t('conditions.title')}</h3>
      {body}
    </section>
  );
}

/**
 * The overview above the list (owner, 2026-12-17): where to go today and tomorrow among the tours
 * the list shows (its filters applied).
 */
export function WhereToGo({
  tours: listed,
  onOpenDay,
}: {
  tours: readonly Tour[];
  onOpenDay: (day?: string) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatter();
  const { tours, entries, view, days } = useRecommendations(listed);
  if (tours.length === 0) return null;
  const today = days[0]?.day ?? '';

  return (
    <section className={c('overview')} aria-label={t('conditions.overview.title')}>
      <h3 className={c('heading')}>{t('conditions.overview.title')}</h3>
      {days.slice(0, 2).map(({ day }) => {
        const row = overviewRow(t, fmt, recommendedOnDay(entries, day), day, today);
        return (
          <button
            key={day}
            type="button"
            className={c('tour status', `status--${row.verdict}`)}
            onClick={() => onOpenDay(day)}
          >
            <span>
              <span className={c('tour-name')}>{row.title}</span>
              <span className={c('row-detail')}>{row.subtitle}</span>
            </span>
          </button>
        );
      })}
      {days.length < 2 && view.state !== 'ready' ? <PendingState view={view} /> : null}
      <button type="button" className={c('more')} onClick={() => onOpenDay()}>
        <BaseIcon name="partly_cloudy_day" size="sm" />
        {t('conditions.overview.more')}
        <BaseIcon name="chevron_right" size="sm" />
      </button>
      <p className={c('note')}>
        {[sourcesText(t, fmt, view.forecastAt, null, view.stale), t('conditions.disclaimerShort')]
          .filter(Boolean)
          .join('\n')}
      </p>
    </section>
  );
}

/**
 * Where to go on a day (#88) in place of the list's rows: the days to pick from, the areas best
 * first, each with the user's tours there; a row opens the tour on that day.
 */
export function RecommendationsView({
  tours: listed,
  initialDay,
  onBack,
  onSelectTour,
}: {
  tours: readonly Tour[];
  initialDay?: string;
  onBack: () => void;
  onSelectTour: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { t: tw } = useTranslation('web');
  const fmt = useFormatter();
  const { tours, entries, view, days } = useRecommendations(listed);
  const [picked, setPicked] = useState<string | null>(initialDay ?? null);
  const today = days[0]?.day ?? '';
  const day = days.find((d) => d.day === picked)?.day ?? today;
  const top = useMemo(() => (day ? recommendedOnDay(entries, day) : []), [entries, day]);
  const lang = i18n.language;
  // The bulletin concerns the day only where a recommended tour has an avalanche line (MTB-3).
  const avalancheToday = top.some((r) =>
    r.assessment.factors.some((f) => f.kind.startsWith('avalanche')),
  );
  // It takes the list's place in the same scroller: open at its top, with the day chips, not where
  // the list was scrolled to (round 19, F-G2-dayview-opens-scrolled). In braces: newer browsers
  // return a promise from `scrollIntoView`, which an effect must not return.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <div ref={root} className={c('view')}>
      <header className={c('view-header')}>
        <BaseIconButton
          name="arrow_back"
          label={tw('core.drawer.back')}
          size="sm"
          onClick={onBack}
        />
        <h2 className={c('view-title')}>{t('conditions.list.title')}</h2>
      </header>
      {tours.length === 0 ? (
        <p className={c('note')}>
          {t('conditions.list.emptyTitle')}. {t('conditions.list.emptyDescription')}
        </p>
      ) : days.length === 0 ? (
        <PendingState view={view} />
      ) : (
        <>
          <DayPicker days={days} value={day} today={today} onChange={setPicked} />
          {top.length === 0 ? (
            // Nothing suits the day: no list, only the word (owner, 2026-12-18).
            <p className={c('state')}>
              {t('conditions.list.none')}: {t('conditions.overview.notSuited')}
            </p>
          ) : (
            <section className={c('panel')}>
              <h3 className={c('heading')}>{t('conditions.list.top')}</h3>
              <ul className={c('rows')}>
                {top.map(({ tour, assessment, area }) => {
                  const planned =
                    tour.plannedDate && tour.plannedDate.toISOString().slice(0, 10) === day
                      ? t('conditions.plannedTag')
                      : null;
                  const where = [areaName(t, area, tour), activityNames(t, [tour]), planned]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={tour.id}>
                      <button
                        type="button"
                        className={c('tour status', `status--${assessment.verdict}`)}
                        aria-label={[
                          tour.name ?? t('tours.infoSheet.unnamedTour'),
                          t(`conditions.verdictShort.${assessment.verdict}`),
                          t('conditions.score.a11y', { score: assessment.score }),
                          where,
                        ].join(', ')}
                        onClick={() => {
                          // The tour's sheet opens on the day picked here.
                          useConditionsStore.setState({ focusDay: day });
                          onSelectTour(tour.id);
                        }}
                      >
                        <span>
                          <span className={c('tour-name')}>
                            {tour.name ?? t('tours.infoSheet.unnamedTour')}
                          </span>
                          <span className={c('row-detail')}>
                            {[where, reasonLine(assessment, t, fmt)].filter(Boolean).join('\n')}
                          </span>
                        </span>
                        <ScoreRing score={assessment.score} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {view.state !== 'ready' ? <PendingState view={view} /> : null}
          <div className={c('links')}>
            <Link href={pick(METEOSWISS_WEATHER, lang)}>
              {unbroken(t('conditions.links.meteoSwiss'))}
            </Link>
            {avalancheToday ? (
              <Link href={pick(SLF_BULLETIN, lang)}>{t('conditions.links.slfBulletin')}</Link>
            ) : null}
            <Link href={pick(SLF_SNOW_MAPS, lang)}>{t('conditions.links.slfSnowMaps')}</Link>
          </div>
          <Note view={view} bulletin={avalancheToday} />
        </>
      )}
    </div>
  );
}
