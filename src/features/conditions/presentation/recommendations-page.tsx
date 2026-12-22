import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { EmptyState, ListRow, ListSection } from '@/core/adaptive/list';
import { Page } from '@/core/adaptive/screen';
import { useFormatter } from '@/core/i18n/format';
import type { Tour } from '@/features/tours/domain/entities/tour';

import { METEOSWISS_WEATHER, pick, SLF_BULLETIN, SLF_SNOW_MAPS } from '../data/report-links';
import { recommendedOnDay } from '../domain/conditions';
import { DayPills, PendingRows, scoreRing, verdictColor } from './conditions-section';
import {
  activityNames,
  areaName,
  overviewRow,
  reasonLine,
  sourcesText,
  unbroken,
} from './factor-text';
import { useConditionsStore } from './stores/conditions-store';
import { useRecommendations } from './use-recommendations';

/**
 * The recommendations for a day (#88), pushed from My Tours' overview: the days of the forecast to
 * pick from, then the tours worth a closer look that day, best suited first, at most five (owner,
 * 2026-12-18), each with its status as a dot. Poor tours are left out: they keep their status in My
 * Tours. A tour opens its detail on that day with every factor and the official reports.
 */
export function RecommendationsPage({
  tours: listed,
  initialDay,
  onOpenTour,
}: {
  tours: readonly Tour[];
  initialDay?: string;
  onOpenTour: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const fmt = useFormatter();
  const { tours, entries, view, days } = useRecommendations(listed);
  const [picked, setPicked] = useState<string | null>(initialDay ?? null);
  const today = days[0]?.day ?? '';
  const day = days.find((d) => d.day === picked)?.day ?? today;
  const top = useMemo(() => (day ? recommendedOnDay(entries, day) : []), [entries, day]);
  const lang = i18n.language;
  // The bulletin concerns the day only where a recommended tour has an avalanche line (MTB-3).
  const avalanche = top.some((r) =>
    r.assessment.factors.some((f) => f.kind.startsWith('avalanche')),
  );
  const footer = [
    sourcesText(t, fmt, view.forecastAt, avalanche ? view.bulletin : null, view.stale),
    t('conditions.disclaimer'),
  ]
    .filter(Boolean)
    .join('\n\n');

  return (
    <Page title={t('conditions.list.title')} onRefresh={view.retry}>
      {tours.length === 0 ? (
        <EmptyState
          icon="partly_cloudy_day"
          title={t('conditions.list.emptyTitle')}
          description={t('conditions.list.emptyDescription')}
          actionLabel={t('tours.list.addTourAriaLabel')}
          onAction={() => router.replace('/plan')}
        />
      ) : days.length === 0 ? (
        <ListSection>
          <PendingRows view={view} />
        </ListSection>
      ) : (
        <>
          <ListSection>
            <DayPills days={days} value={day} today={today} onChange={setPicked} />
          </ListSection>
          {top.length === 0 ? (
            // Nothing suits the day: no list, only the word (owner, 2026-12-18).
            <ListSection>
              <ListRow
                title={t('conditions.list.none')}
                subtitle={t('conditions.overview.notSuited')}
              />
            </ListSection>
          ) : (
            <ListSection title={t('conditions.list.top')}>
              {top.map(({ tour, assessment, area }) => {
                const name = tour.name ?? t('tours.infoSheet.unnamedTour');
                const planned =
                  tour.plannedDate && tour.plannedDate.toISOString().slice(0, 10) === day
                    ? t('conditions.plannedTag')
                    : null;
                const where = [areaName(t, area, tour), activityNames(t, [tour]), planned]
                  .filter(Boolean)
                  .join(' · ');
                const reason = reasonLine(assessment, t, fmt);
                return (
                  <ListRow
                    key={tour.id}
                    title={name}
                    subtitle={[where, reason].filter(Boolean).join('\n')}
                    accent={verdictColor[assessment.verdict]}
                    score={scoreRing(t, assessment)}
                    accessibilityLabel={[
                      name,
                      t(`conditions.verdictShort.${assessment.verdict}`),
                      t('conditions.score.a11y', { score: assessment.score }),
                      where,
                      reason,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    onPress={() => {
                      // The detail opens on the day picked here.
                      useConditionsStore.setState({ focusDay: day });
                      onOpenTour(tour.id);
                    }}
                  />
                );
              })}
            </ListSection>
          )}
          {view.state !== 'ready' ? (
            <ListSection>
              <PendingRows view={view} />
            </ListSection>
          ) : null}
          <ListSection title={t('conditions.links.title')} footer={footer}>
            <ListRow
              title={unbroken(t('conditions.links.meteoSwiss'))}
              icon="open_in_new"
              onPress={() => void Linking.openURL(pick(METEOSWISS_WEATHER, lang))}
              chevron={false}
            />
            {avalanche ? (
              <ListRow
                title={t('conditions.links.slfBulletin')}
                icon="open_in_new"
                onPress={() => void Linking.openURL(pick(SLF_BULLETIN, lang))}
                chevron={false}
              />
            ) : null}
            <ListRow
              title={t('conditions.links.slfSnowMaps')}
              icon="open_in_new"
              onPress={() => void Linking.openURL(pick(SLF_SNOW_MAPS, lang))}
              chevron={false}
            />
          </ListSection>
        </>
      )}
    </Page>
  );
}

/**
 * The overview at the top of My Tours (owner, 2026-12-17): where to go today and tomorrow among the
 * tours the list shows (its filters applied), from each day's recommendations; a row opens that
 * day, the last one every day.
 */
export function WhereToGoSection({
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
    <ListSection
      title={t('conditions.overview.title')}
      footer={[
        sourcesText(t, fmt, view.forecastAt, null, view.stale),
        t('conditions.disclaimerShort'),
      ]
        .filter(Boolean)
        .join('\n')}
    >
      {days.slice(0, 2).map(({ day }) => {
        const row = overviewRow(t, fmt, recommendedOnDay(entries, day), day, today);
        return (
          <ListRow
            key={day}
            title={row.title}
            subtitle={row.subtitle}
            accent={verdictColor[row.verdict]}
            onPress={() => onOpenDay(day)}
          />
        );
      })}
      {days.length < 2 && view.state !== 'ready' ? <PendingRows view={view} /> : null}
      <ListRow
        title={t('conditions.overview.more')}
        icon="partly_cloudy_day"
        onPress={() => onOpenDay()}
      />
    </ListSection>
  );
}
