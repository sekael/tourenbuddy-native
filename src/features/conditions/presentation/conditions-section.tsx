import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useStore } from 'zustand';

import { Icon } from '@/core/adaptive/icon';
import { ContentRow, ListRow, ListSection } from '@/core/adaptive/list';
import { Pills } from '@/core/adaptive/pills';
import { ScoreRing } from '@/core/adaptive/score-ring';
import { Text } from '@/core/adaptive/text';
import { useFormatter } from '@/core/i18n/format';
import { connectivity } from '@/core/offline/online';
import { color, radius, space, strong } from '@/core/theme/tokens';
import type { Tour } from '@/features/tours/domain/entities/tour';

import {
  METEOSWISS_WEATHER,
  meteoSwissLocalUrl,
  OPEN_METEO,
  pick,
  SLF_BULLETIN,
  SLF_SNOW_MAPS,
} from '../data/report-links';
import type { DangerLevel, DayAssessment, Severity, Verdict } from '../domain/conditions';
import {
  dayChip,
  dayLabel,
  factorLines,
  formatDay,
  localForecastTitle,
  reportsFor,
  sourcesText,
  unbroken,
  type FactorLine,
} from './factor-text';
import type { ConditionsView } from './stores/conditions-store';
import { useLocality } from './use-locality';
import type { TourReport } from './use-tour-report';

export const verdictColor: Record<Verdict, string> = {
  good: color.statusGood,
  mixed: color.statusMixed,
  poor: color.statusPoor,
};

/** A day's score as the user sees it (O-21, O-22): a ring in its verdict's colour, read as "of 100". */
export const scoreRing = (t: TFunction, { verdict, score }: DayAssessment) => ({
  value: score,
  color: verdictColor[verdict],
  label: t('conditions.score.a11y', { score }),
});

/**
 * A condition's icon in the colour of the status it gives the day, as the tour's dot (owner,
 * 2026-12-18, O-9): what is only said (info) leaves the day good.
 */
export const severityColor: Record<Severity, string> = {
  good: color.statusGood,
  info: color.statusGood,
  caution: color.statusMixed,
  bad: color.statusPoor,
};

/** SLF's colour for each danger level. */
const DANGER: Record<DangerLevel, string> = {
  1: color.danger1,
  2: color.danger2,
  3: color.danger3,
  4: color.danger4,
  5: color.danger5,
};

/** Loading, or failed with Retry: the same wherever conditions show. */
export function PendingRows({ view }: { view: ConditionsView }) {
  const { t } = useTranslation();
  // The connection is named only when it is the cause (round 18, F-G10-unavailable-blames-connection).
  const online = useStore(connectivity, (s) => s.online);
  if (view.state === 'error')
    return (
      <>
        <ListRow
          title={t('conditions.error')}
          subtitle={t(online ? 'conditions.errorDetail' : 'conditions.errorOffline')}
          icon="cloud_off"
          iconColor={color.error}
        />
        <ListRow
          title={t('conditions.retry')}
          icon="replay"
          onPress={() => void view.retry()}
          chevron={false}
        />
      </>
    );
  return (
    <ContentRow accessibilityLabel={t('conditions.loading')}>
      <View style={styles.loading} role="progressbar" aria-busy>
        <ActivityIndicator color={color.onSurfaceVariant} />
        <Text variant="caption" style={styles.muted}>
          {t('conditions.loading')}
        </Text>
      </View>
    </ContentRow>
  );
}

/** The 7 days to pick from, each with its verdict's mark. */
export function DayPills({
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
    <ContentRow>
      <Pills
        accessibilityLabel={t('conditions.days')}
        options={days.map((d) => ({
          value: d.day,
          label: dayChip(t, fmt, d.day, today),
          accent: verdictColor[d.verdict],
        }))}
        selected={[value]}
        onToggle={onChange}
      />
    </ContentRow>
  );
}

/**
 * The avalanche danger as SLF shows it (FR-17): the level in SLF's colour, the level's name, where
 * it applies in full, then region and problems in small print.
 */
function DangerRow({
  danger,
  source,
}: {
  danger: NonNullable<FactorLine['danger']>;
  source: string;
}) {
  const { t } = useTranslation();
  return (
    <ContentRow
      accessibilityLabel={[
        t('conditions.avalanche.levelA11y', { level: danger.text, label: danger.label }),
        ...danger.coreZones,
        danger.small,
        source,
      ].join('. ')}
    >
      {/* A column, so SLF's sentences wrap at the row's width (AC-19). */}
      <View style={styles.danger}>
        <View style={styles.dangerHead}>
          <View style={[styles.level, { backgroundColor: DANGER[danger.level] }]}>
            <Text variant="label" style={{ color: color.onDanger }}>
              {danger.text}
            </Text>
          </View>
          <Text variant="label" style={styles.dangerTitle}>
            {t('conditions.avalanche.headline', { label: danger.label })}
          </Text>
        </View>
        {danger.coreZones.map((zone) => (
          <Text key={zone}>{zone}</Text>
        ))}
        <Text variant="caption" style={styles.muted}>
          {danger.small}
        </Text>
        <Text variant="note" style={styles.muted}>
          {source}
        </Text>
      </View>
    </ContentRow>
  );
}

/** Verify before opening: MeteoSwiss's page names are a guess (`meteoSwissSlug`). */
async function openMeteoSwiss(url: string | null, language: string) {
  const fallback = pick(METEOSWISS_WEATHER, language);
  if (!url) return Linking.openURL(fallback);
  const ok = await fetch(url, { method: 'HEAD' })
    .then((r) => r.ok)
    .catch(() => true);
  return Linking.openURL(ok ? url : fallback);
}

/**
 * The conditions in a line at the detail's top, in sight with the sheet low (owner, 2026-12-23):
 * the score, the verdict in words and the day picked on the chips below. Nothing for a done tour.
 */
export function ConditionsSummary({ report: { view, conditions, shown } }: { report: TourReport }) {
  const { t } = useTranslation();
  const fmt = useFormatter();
  if (!conditions || conditions.kind === 'none') return null;
  if (conditions.kind === 'pending' || !shown) {
    const failed = view.state === 'error';
    const line = (
      <>
        <View style={styles.summaryMark}>
          {failed ? (
            <Icon name="replay" color={color.primary} />
          ) : (
            <ActivityIndicator color={color.onSurfaceVariant} />
          )}
        </View>
        <View style={styles.summaryText}>
          <Text style={styles.summaryTitle}>{t('conditions.title')}</Text>
          <Text variant="caption" style={styles.muted}>
            {t(failed ? 'conditions.error' : 'conditions.loading')}
          </Text>
          {failed ? (
            <Text variant="caption" style={styles.summaryRetry}>
              {t('conditions.retry')}
            </Text>
          ) : null}
        </View>
      </>
    );
    return failed ? (
      <Pressable
        style={styles.summary}
        role="button"
        aria-label={`${t('conditions.title')}, ${t('conditions.error')}, ${t('conditions.retry')}`}
        onPress={() => void view.retry()}
      >
        {line}
      </Pressable>
    ) : (
      <View
        style={styles.summary}
        accessible
        role="progressbar"
        aria-label={`${t('conditions.title')}, ${t('conditions.loading')}`}
      >
        {line}
      </View>
    );
  }
  const verdict = t(`conditions.verdict.${shown.verdict}`);
  const day = dayLabel(t, fmt, shown.day, conditions.days[0]!.day);
  const score = scoreRing(t, shown);
  return (
    <View style={styles.summary} accessible aria-label={[verdict, score.label, day].join(', ')}>
      <ScoreRing {...score} />
      <View style={styles.summaryText}>
        <Text style={styles.summaryTitle}>{verdict}</Text>
        <Text variant="caption" style={styles.muted}>
          {day}
        </Text>
      </View>
    </View>
  );
}

/**
 * A tour's conditions on its detail (#88): the verdict for the report's day, the next 7 days to
 * pick from, every factor behind it with its numbers, the official reports for the place, where the
 * numbers come from, and that it is an estimate. Nothing for a done tour.
 */
export function ConditionsSection({ tour, report }: { tour: Tour; report: TourReport }) {
  const { t, i18n } = useTranslation();
  const fmt = useFormatter();
  const { view, conditions, shown, pickDay } = report;
  // The native row names MeteoSwiss until the place is known.
  const locality = useLocality(tour) ?? null;

  if (!conditions || conditions.kind === 'none') return null;
  const title = t('conditions.title');
  if (conditions.kind === 'pending' || !shown)
    return (
      <ListSection title={title}>
        <PendingRows view={view} />
      </ListSection>
    );

  const { days } = conditions;
  const today = days[0]!.day;
  const lang = i18n.language;
  const reports = reportsFor(tour, shown.factors);

  return (
    <ListSection
      title={title}
      footer={[
        sourcesText(t, fmt, view.forecastAt, reports.bulletin ? view.bulletin : null, view.stale),
        t('conditions.disclaimer'),
      ]
        .filter(Boolean)
        .join('\n\n')}
    >
      {/* The verdict and its score alone, no dot beside the ring (owner, 2026-12-23): day and
          reasons stand right below. */}
      <ListRow
        title={t(`conditions.verdict.${shown.verdict}`)}
        score={scoreRing(t, shown)}
        accessibilityLabel={[
          t(`conditions.verdict.${shown.verdict}`),
          t('conditions.score.a11y', { score: shown.score }),
        ].join(', ')}
      />
      <DayPills days={days} value={shown.day} today={today} onChange={pickDay} />
      {conditions.plannedLater ? (
        <ListRow
          title={t('conditions.plannedLater', { day: formatDay(fmt, conditions.plannedLater) })}
          subtitle={t('conditions.tooFarDetail')}
          icon="schedule"
          iconColor={color.onSurfaceVariant}
        />
      ) : null}
      {factorLines(shown.factors, t, fmt, shown).map((line) =>
        line.danger ? (
          <DangerRow key={line.key} danger={line.danger} source={line.source} />
        ) : (
          <ListRow
            key={line.key}
            title={line.title}
            subtitle={line.detail}
            note={line.source}
            icon={line.icon}
            iconColor={severityColor[line.severity]}
          />
        ),
      )}
      <ListRow
        title={localForecastTitle(t, fmt, locality)}
        icon="open_in_new"
        onPress={() =>
          void openMeteoSwiss(locality ? meteoSwissLocalUrl(locality, lang) : null, lang)
        }
        chevron={false}
      />
      {reports.bulletin ? (
        <ListRow
          title={
            reports.region
              ? t('conditions.links.slfBulletinRegion', { region: reports.region })
              : t('conditions.links.slfBulletin')
          }
          icon="open_in_new"
          onPress={() => void Linking.openURL(pick(SLF_BULLETIN, lang))}
          chevron={false}
        />
      ) : null}
      {reports.snowMaps ? (
        <ListRow
          title={t('conditions.links.slfSnowMaps')}
          icon="open_in_new"
          onPress={() => void Linking.openURL(pick(SLF_SNOW_MAPS, lang))}
          chevron={false}
        />
      ) : null}
      <ListRow
        title={unbroken(t('conditions.links.openMeteo'))}
        icon="open_in_new"
        onPress={() => void Linking.openURL(OPEN_METEO)}
        chevron={false}
      />
    </ListSection>
  );
}

const styles = StyleSheet.create({
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.xs,
  },
  muted: { color: color.onSurfaceVariant },
  // The ring under the hero's activities, the words under its facts.
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summaryMark: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  summaryText: { flex: 1 },
  summaryRetry: { ...strong, color: color.primary },
  summaryTitle: { ...strong, color: color.onSurface },
  danger: { gap: space.xxs, paddingVertical: space.xs },
  dangerHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dangerTitle: { flexShrink: 1 },
  level: {
    minWidth: 40,
    height: 40,
    paddingHorizontal: space.xxs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: color.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
