import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from 'react-native';

import { Icon } from '@/core/adaptive/icon';
import type { IconName } from '@/core/adaptive/icons';
import { ContentRow, EmptyState, ListRow, ListSection, ToggleRow } from '@/core/adaptive/list';
import { usePageOnTop } from '@/core/adaptive/page-on-top';
import { Page } from '@/core/adaptive/screen';
import { Text } from '@/core/adaptive/text';
import { useFormatter } from '@/core/i18n/format';
import { color, radius, space, strong } from '@/core/theme/tokens';
import { resolveContactName } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { resolveFriendName } from '@/features/friendships/domain/resolve-friend-name';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useFriendDisplayName } from '@/features/friendships/presentation/use-friend-display-name';
import { trackProfile } from '@/features/map/domain/profile-cursor';
import { routeShares } from '@/features/map/domain/track-bands';
import { ElevationProfile } from '@/features/map/presentation/elevation-profile';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import type { Season } from '@/features/tours/data/models/season';
import {
  TOUR_TYPE_COLORS,
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_ICONS,
  type TourType,
} from '@/features/tours/data/models/tour-type';
import { isSameGoal } from '@/features/tours/domain/distance';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { landsByAir, legsApart, routeOrder } from '@/features/tours/domain/legs';
import { outingKey, outingSegments } from '@/features/tours/domain/outing';
import { progressNearest, tourMinutes, trackLines } from '@/features/tours/domain/route-metrics';
import { usePace } from '@/features/user/presentation/stores/user-profile-store';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import {
  ConditionsSection,
  ConditionsSummary,
} from '@/features/conditions/presentation/conditions-section';
import { useTourReport } from '@/features/conditions/presentation/use-tour-report';

import { ActivityDisc } from './activity-disc';
import { AttachmentsSection } from './attachments-section';
import { LinkedToursSection, useLinksFirst } from './linked-tours-section';
import { OutingNavigator } from './outing-navigator';
import { PartnerMessageRow } from './partner-message-row';
import { useRouteNumbers } from './route-numbers';
import { shareTourGpx } from './share-gpx';
import { useTourSuggestionsStore } from './stores/tour-suggestions-store';
import { useToursStore } from './stores/tours-store';
import { confirmDeleteTour } from './tours-sheet';

const useSessionUserId = () => useAuthStore((s) => s.user?.id ?? null);

const SEASON_ICONS: Record<Season, IconName> = {
  winter: 'ac_unit',
  spring: 'local_florist',
  summer: 'wb_sunny',
  autumn: 'eco',
};

const typeLabel = (t: TFunction, type: TourType) =>
  t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking');

/** Finds a tour among the user's own and friends' tours. */
export function useTour(id: string): Tour | null {
  return useToursStore(
    (s) => s.tours.find((t) => t.id === id) ?? s.friendTours.find((t) => t.id === id) ?? null,
  );
}

/**
 * A tour's detail (tour-detail): the hero (activities, height, date, route numbers, owner), the
 * owner's switches (completed, visible to friends), the facts as rows (activities and grade,
 * seasons, start, end, track), partners, texts with tappable links, attachments, linked tours,
 * suggestions, the outing it belongs to, and Edit / Delete. Opening it frames the tour on the map
 * above the sheet; leaving it lets the map go back to all tours.
 */
export function TourDetailPage({
  id: openedId,
  onGone,
  onOpenOuting,
  onOpenTour,
  onClose,
  back,
}: {
  id: string;
  /** The tour is gone (deleted here or elsewhere): leave the page. */
  onGone: () => void;
  onOpenOuting: (key: string) => void;
  /** Another tour from this one (a linked tour). */
  onOpenTour: (id: string) => void;
  /** As a sheet's root: its close button. */
  onClose?: () => void;
  /** As a sheet's root opened from elsewhere (the calendar): the way back there. */
  back?: { label: string; onPress: () => void };
}) {
  const { t } = useTranslation();
  const { formatDate, formatDateRange, formatElevation } = useFormatter();
  // A segment steps to the one before or after it in place, as in the PWA.
  const [id, setId] = useState(openedId);
  const tour = useTour(id);
  const tours = useToursStore((s) => s.tours);
  const friendTours = useToursStore((s) => s.friendTours);
  const contacts = useContactsStore((s) => s.contacts);
  const phoneMap = useFriendshipsStore((s) => s.userIdToPhoneMap);
  const pace = usePace();
  const owner = useFriendDisplayName(tour?.isFriendTour ? tour.userId : null);
  const pendingCount = useTourSuggestionsStore((s) => s.pendingCountByTour[id] ?? 0);
  const linksFirst = useLinksFirst(id);
  const me = useSessionUserId();
  const myPending = useTourSuggestionsStore(
    (s) =>
      s.suggestions.filter((x) => x.tourId === id && x.status === 'pending' && x.suggesterId === me)
        .length,
  );

  // The map shows this tour while its page is the one showing: a page pushed over it takes the
  // map, and Back gives it back.
  const onTop = usePageOnTop();
  useEffect(() => {
    if (!onTop) return;
    useMapStore.getState().selectTour(id);
    return () => {
      if (useMapStore.getState().selectedTourId === id) useMapStore.getState().selectTour(null);
    };
  }, [id, onTop]);

  const { metrics, numbers, track, loading } = useRouteNumbers(tour, (m) =>
    tour ? tourMinutes(m, tour, pace) : null,
  );
  // The track's profile, in its ways' colours as on the map; only when it has heights.
  const profile = useMemo(() => {
    if (!tour || !track) return null;
    const lines = trackLines(track).filter((line) => line.length > 1);
    const shape = trackProfile(lines);
    if (!shape) return null;
    const at = tour.legs && lines.length === 1 ? progressNearest(lines[0]!, tour.goal) : null;
    // The cursor's dot in the activities' own colours: brighter than the line it sits on.
    return {
      ...shape,
      bands: routeShares(tour, at),
      marks: routeShares(tour, at, TOUR_TYPE_COLORS),
    };
  }, [tour, track]);
  const report = useTourReport(tour);
  // The profile's cursor shows on the map only while a finger is on it.
  useEffect(() => () => useMapStore.setState({ trackCursor: null }), []);

  const backAction = back
    ? [{ id: 'back', icon: 'arrow_back' as const, leading: true, ...back }]
    : [];

  if (!tour) {
    return (
      <Page title={t('tours.infoSheet.unnamedTour')} onClose={onClose} actions={backAction}>
        <EmptyState
          icon="search_off"
          title={t('tours.infoSheet.gone')}
          actionLabel={t('tours.infoSheet.backToTours')}
          onAction={onGone}
        />
      </Page>
    );
  }

  const isOwner = !tour.isFriendTour;
  const name = tour.name ?? t('tours.infoSheet.unnamedTour');
  const date = tour.plannedDate
    ? tour.endDate && tour.endDate.getTime() !== tour.plannedDate.getTime()
      ? formatDateRange(tour.plannedDate, tour.endDate, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : formatDate(tour.plannedDate, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
    : null;
  const when = [date, tour.startTime ?? null].filter(Boolean).join(' · ');

  const oneWay = !!tour.startPoint && !tour.endPoint;
  const roundTrip =
    !!tour.startPoint && !!tour.endPoint && isSameGoal(tour.startPoint, tour.endPoint);
  const landing = landsByAir(tour);
  const coords = (p: { lng: number; lat: number }) =>
    `${p.lat.toFixed(4)}°N, ${p.lng.toFixed(4)}°E`;
  const endValue = oneWay
    ? landing
      ? t('tours.infoSheet.landingOpen')
      : t('tours.infoSheet.oneWayToGoalIndicator')
    : roundTrip
      ? t('tours.infoSheet.roundTrip')
      : (tour.endPointName ?? (tour.endPoint ? coords(tour.endPoint) : ''));
  const endElevation = oneWay || roundTrip || !tour.endPointName ? null : tour.endPointElevation;
  const legs = legsApart(tour.legs);
  const typeGroups = legs
    ? [
        { way: 'up' as const, types: legs.ascent },
        { way: 'down' as const, types: legs.descent },
      ]
    : [{ way: null, types: tour.tourTypes }];

  const partners = isOwner
    ? tour.partnerIds
        .map((pid) => contacts.find((c) => c.id === pid))
        .filter((c) => c !== undefined)
    : [];
  const findContactByPhone = (phone: string) =>
    useContactsStore.getState().findContactByMethodValue('phone', phone);
  const friendPartners = !isOwner
    ? (tour.partnerNames ?? []).map((p) => ({
        id: p.userId,
        name:
          p.userId === me
            ? t('tours.infoSheet.partnerSelf')
            : (resolveFriendName(p.userId, phoneMap, findContactByPhone) ??
              [p.firstName, p.lastName].filter(Boolean).join(' ')),
      }))
    : [];
  const hiddenPartners = !isOwner ? (tour.unresolvedPartnerCount ?? 0) : 0;

  const key = outingKey(tour);
  const segments = outingSegments(isOwner ? tours : friendTours, key);
  const segmentIndex = segments.findIndex((s) => s.id === tour.id);
  const canSplit =
    isOwner &&
    segments.length === 0 &&
    !!tour.plannedDate &&
    !!tour.endDate &&
    tour.endDate > tour.plannedDate;

  // A switch the server refuses springs back (the store) and says so. Nothing caught it before:
  // it sprang back without a word (#100).
  const saveFailed = () => Alert.alert(t('tours.infoSheet.saveFailed'));
  const setCompleted = (completed: boolean) => {
    void useToursStore.getState().setCompleted(tour.id, completed).catch(saveFailed);
    if (completed) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  // What the tour is, as the PWA's chips: activities (the way up and down apart) with the grade,
  // and the seasons.
  const seasonNames = tour.seasons?.map((s) => t(`tours.season.${s}`)).join(', ');
  const chips: {
    key: string;
    icon: IconName;
    tint: string;
    label: string;
    grade?: string | null;
    a11y: string;
  }[] = [
    ...typeGroups.flatMap((group) =>
      group.types.map((type, i) => {
        const way =
          group.way === 'up'
            ? t('tours.infoSheet.wayUp')
            : group.way === 'down'
              ? t('tours.infoSheet.wayDown')
              : null;
        const grade = i === 0 && group.way !== 'down' ? tour.grade : null;
        return {
          key: `${group.way ?? 'all'}-${type}`,
          icon: TOUR_TYPE_ICONS[type] as IconName,
          tint: TOUR_TYPE_COLORS[type],
          label: `${group.way === 'up' ? '↑ ' : group.way === 'down' ? '↓ ' : ''}${typeLabel(t, type)}`,
          grade,
          a11y: [way, typeLabel(t, type), grade].filter(Boolean).join(', '),
        };
      }),
    ),
    ...(tour.tourTypes.length === 0 && tour.grade
      ? [
          {
            key: 'grade',
            icon: 'tour' as const,
            tint: color.primary,
            label: t('tours.filters.gradeLabel'),
            grade: tour.grade,
            a11y: `${t('tours.filters.gradeLabel')}: ${tour.grade}`,
          },
        ]
      : []),
    ...(seasonNames
      ? [
          {
            key: 'seasons',
            icon: SEASON_ICONS[tour.seasons![0]!],
            tint: color.primary,
            label: seasonNames,
            a11y: `${t('tours.infoSheet.iconTooltipSeasons')}: ${seasonNames}`,
          },
        ]
      : []),
  ];

  // The PWA's hero: the activities left, the name (in full, never cut as in the bar) and the facts
  // beside them.
  const activities = routeOrder(tour);
  const discSize = activities.length > 2 ? 52 : activities.length > 1 ? 48 : 40;
  const hero = (
    <View style={styles.heroBlock}>
      <View style={styles.hero}>
        <View>
          {/* All activities in one disc, as the map's marker; done and private on its edge. */}
          <ActivityDisc types={activities} size={discSize} />
          {tour.completed ? (
            <View
              style={[styles.badge, styles.badgeDone, { top: discSize - 16 }]}
              accessible
              aria-label={t('tours.infoSheet.completedBtn')}
            >
              <Icon name="check" color={color.onContrast} size={12} />
            </View>
          ) : null}
          {tour.visibility === 'private' ? (
            <View
              style={[styles.badge, styles.badgePrivate]}
              accessible
              aria-label={t('tours.form.visibilityPrivate')}
            >
              <Icon name="lock" color={color.onContrast} size={11} />
            </View>
          ) : null}
        </View>
        <View style={styles.facts}>
          <Text variant="title" role="heading" selectable>
            {name}
          </Text>
          {tour.elevation != null ? (
            <View style={styles.line}>
              <Icon name="landscape" size={18} color={color.onSurface} />
              <Text style={styles.elevation}>{formatElevation(tour.elevation)}</Text>
            </View>
          ) : null}
          {when ? <Text style={styles.headline}>{when}</Text> : null}
          {numbers ? (
            <Text style={styles.numbers} aria-label={numbers.label}>
              {numbers.text}
            </Text>
          ) : null}
          {tour.isFriendTour ? (
            <Text style={styles.meta}>
              {owner.isResolved
                ? t('tours.infoSheet.createdByLabel', { name: owner.displayName ?? '' })
                : ' '}
            </Text>
          ) : null}
        </View>
      </View>
      <ConditionsSummary report={report} />
      {chips.length ? (
        // A row of its own, as wide as the card: the chips wrap there.
        <View style={styles.chips}>
          {chips.map((chip) => (
            <View key={chip.key} style={styles.chip} accessible aria-label={chip.a11y}>
              <Icon name={chip.icon} size={16} color={chip.tint} />
              <Text variant="caption" style={styles.chipLabel} numberOfLines={1}>
                {chip.label}
              </Text>
              {chip.grade ? (
                <Text variant="caption" style={styles.grade}>
                  {chip.grade}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {loading ? (
        // Where the numbers and the profile will be: a long recorded track takes a moment.
        <View style={styles.line} accessible role="progressbar" aria-busy>
          <ActivityIndicator color={color.onSurfaceVariant} />
          <Text variant="caption" style={styles.loading}>
            {t('tours.infoSheet.trackLoading')}
          </Text>
        </View>
      ) : null}
      {profile ? (
        // At the sheet's top, so the map shows the place a finger on it points at.
        <ElevationProfile
          line={profile.line}
          heights={profile.heights}
          bands={profile.bands}
          marks={profile.marks}
          onScrub={(spot) => useMapStore.setState({ trackCursor: spot })}
        />
      ) : null}
    </View>
  );

  // A link request that waits is the first thing on the page; otherwise the links follow the
  // conditions (`useLinksFirst`).
  const links = <LinkedToursSection tour={tour} onOpenTour={onOpenTour} />;

  return (
    <Page
      title={name}
      titleInHeader
      onClose={onClose}
      header={
        segments.length > 0 ? (
          // A stage starts with where it sits in its outing, in reach with the sheet low.
          <View style={styles.heroBlock}>
            <OutingNavigator
              segments={segments}
              index={segmentIndex}
              onOpenOuting={() => onOpenOuting(key!)}
              onStep={setId}
            />
            {hero}
          </View>
        ) : (
          hero
        )
      }
      // The track is shared from its row under Route; the bar says in a word what it does.
      actions={[
        ...backAction,
        ...(isOwner
          ? [
              {
                id: 'edit',
                label: t('tours.infoSheet.editBtn'),
                icon: 'edit' as const,
                titled: true,
                onPress: () => router.push({ pathname: '/tour/edit', params: { id: tour.id } }),
              },
            ]
          : []),
      ]}
    >
      {linksFirst ? links : null}
      {isOwner ? (
        // As in the PWA, the switch makes the tour private (friends see it unless). Who sees a
        // private tour is the section's footer, where it wraps in full.
        <ListSection
          footer={tour.visibility === 'private' ? t('tours.form.visibilityPrivateHint') : undefined}
        >
          <ToggleRow
            title={t('tours.infoSheet.completedBtn')}
            icon={tour.completed ? 'check_circle' : 'radio_button_unchecked'}
            value={!!tour.completed}
            onValueChange={setCompleted}
          />
          <ToggleRow
            title={t('tours.form.visibilityPrivate')}
            icon="lock"
            value={tour.visibility === 'private'}
            onValueChange={(hidden) =>
              void useToursStore
                .getState()
                .setVisibility(tour.id, hidden ? 'private' : 'friends')
                .catch(saveFailed)
            }
          />
        </ListSection>
      ) : tour.completed ? (
        <ListSection>
          <ListRow
            title={t('tours.infoSheet.completedBtn')}
            icon={tour.completed ? 'check_circle' : 'radio_button_unchecked'}
            iconColor={color.success}
          />
        </ListSection>
      ) : null}

      <ConditionsSection tour={tour} report={report} />

      {linksFirst ? null : links}

      {tour.startPoint || tour.endPoint || tour.gpxFilepath ? (
        <ListSection>
          {tour.startPoint ? (
            <ListRow
              title={tour.startPointName ?? coords(tour.startPoint)}
              subtitle={t('tours.infoSheet.startShort')}
              value={
                tour.startPointName && tour.startPointElevation != null
                  ? formatElevation(tour.startPointElevation)
                  : undefined
              }
              icon="trip_origin"
            />
          ) : null}
          {tour.startPoint || tour.endPoint ? (
            // The route as planned: Start, Ziel, Ende; a one-way tour simply ends at the goal.
            <ListRow
              title={tour.goalName ?? coords(tour.goal)}
              subtitle={t('tours.form.goalLabel')}
              value={tour.elevation != null ? formatElevation(tour.elevation) : undefined}
              // A peak, not a flag: the end's chequered flag read the same (owner, 2026-12-03).
              icon="landscape"
            />
          ) : null}
          {tour.endPoint || (oneWay && landing) ? (
            <ListRow
              title={endValue}
              subtitle={landing ? t('tours.infoSheet.landingShort') : t('tours.infoSheet.endShort')}
              value={endElevation != null ? formatElevation(endElevation) : undefined}
              icon="sports_score"
            />
          ) : null}
          {tour.gpxFilepath ? (
            <ListRow
              title={t('tours.infoSheet.gpxTrackAvailable')}
              subtitle={metrics.distance ? numbers?.text : undefined}
              icon="route"
              onPress={() => void shareTourGpx(tour)}
              chevron={false}
              contextActions={[
                {
                  label: t('tours.infoSheet.downloadGpxBtn'),
                  icon: 'download',
                  onPress: () => void shareTourGpx(tour),
                },
              ]}
            />
          ) : null}
        </ListSection>
      ) : null}

      {partners.length > 0 || friendPartners.length > 0 || hiddenPartners > 0 ? (
        <ListSection title={t('tours.infoSheet.iconTooltipPartners')}>
          {partners.map((contact) => (
            <ListRow
              key={contact.id}
              title={resolveContactName(contact)}
              icon="person"
              onPress={() => router.push({ pathname: '/contact/[id]', params: { id: contact.id } })}
            />
          ))}
          {friendPartners.map((p) => (
            <ListRow key={p.id} title={p.name || t('tours.suggestions.aPartner')} icon="person" />
          ))}
          {hiddenPartners > 0 ? (
            <ListRow
              title={t('tours.infoSheet.morePartners', { count: hiddenPartners })}
              icon="group"
            />
          ) : null}
          {/* `partners` are the owner's contacts: a friend's tour lists names without numbers. */}
          <PartnerMessageRow partners={partners} text={[name, date].filter(Boolean).join(' · ')} />
        </ListSection>
      ) : null}

      <TextSection title={t('tours.form.descriptionLabel')} text={tour.description} />
      <TextSection title={t('tours.form.equipmentLabel')} text={tour.equipment} />
      <TextSection title={t('tours.form.notesLabel')} text={tour.notes} />

      <AttachmentsSection tourId={tour.id} editable={isOwner} />

      {isOwner && pendingCount > 0 ? (
        <ListSection>
          <ListRow
            title={t('tours.suggestions.pendingCount', { count: pendingCount })}
            icon="feedback"
            badge={pendingCount}
            onPress={() => router.push({ pathname: '/tour/suggestions', params: { id: tour.id } })}
          />
          <ListRow
            title={t('tours.suggestions.historyBtn')}
            icon="schedule"
            onPress={() =>
              router.push({ pathname: '/tour/suggestions', params: { id: tour.id, history: '1' } })
            }
          />
        </ListSection>
      ) : null}
      {!isOwner && tour.isPartner ? (
        <ListSection>
          {myPending > 0 ? (
            <ListRow
              title={t('tours.suggestions.yourPendingCount', { count: myPending })}
              icon="feedback"
              onPress={() =>
                router.push({ pathname: '/tour/suggestions', params: { id: tour.id } })
              }
            />
          ) : (
            <ListRow
              title={t('tours.suggestions.suggestBtn')}
              icon="edit"
              onPress={() =>
                router.push({ pathname: '/tour/edit', params: { id: tour.id, suggest: '1' } })
              }
            />
          )}
          <ListRow
            title={t('tours.suggestions.historyBtn')}
            icon="schedule"
            onPress={() =>
              router.push({ pathname: '/tour/suggestions', params: { id: tour.id, history: '1' } })
            }
          />
        </ListSection>
      ) : null}

      {isOwner ? (
        <ListSection>
          {canSplit ? (
            <ListRow
              title={t('tours.form.splitDaysBtn')}
              icon="calendar_view_day"
              onPress={() => void splitDays(tour, onOpenOuting)}
            />
          ) : (
            <ListRow
              title={t('tours.outing.addSegment')}
              icon="add_road"
              onPress={() =>
                router.push({ pathname: '/tour/add-segment', params: { id: tour.id } })
              }
            />
          )}
          <ListRow
            title={t('tours.infoSheet.deleteBtn')}
            icon="delete"
            destructive
            onPress={() => confirmDeleteTour(t, tour.id, onGone)}
          />
        </ListSection>
      ) : null}
    </Page>
  );
}

/** A multi-day tour becomes an outing of daily stages; the page then shows the outing. */
async function splitDays(tour: Tour, onOpenOuting: (key: string) => void) {
  const outing = await useToursStore.getState().ensureOuting(tour.id);
  if (!outing) return;
  await useToursStore.getState().keepFirstDay(tour.id);
  const key = outingKey({ userId: tour.userId, outing });
  if (key) onOpenOuting(key);
}

const URL_PATTERN = /https?:\/\/[^\s<>[\]{}|\\^`"]+/g;

/** Free text with its links tappable (tour-detail "Description with links"). */
function TextSection({ title, text }: { title: string; text: string | null | undefined }) {
  if (!text?.trim()) return null;
  const parts: { text: string; url?: string }[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: match[0], url: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return (
    <ListSection title={title}>
      <ContentRow>
        <Text selectable style={styles.body}>
          {parts.map((part, i) =>
            part.url ? (
              <Text
                key={i}
                role="link"
                style={styles.link}
                onPress={() => void Linking.openURL(part.url!)}
              >
                {part.text}
              </Text>
            ) : (
              part.text
            ),
          )}
        </Text>
      </ContentRow>
    </ListSection>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  facts: { flex: 1, gap: space.xxs },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  // A row of its own under the hero, as wide as the card, so the chips wrap there.
  heroBlock: { gap: space.xs },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xxs + 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xxs,
    paddingHorizontal: space.xs,
    paddingVertical: space.xxs - 1,
    borderRadius: radius.pill,
    backgroundColor: color.neutralContainer,
  },
  chipLabel: { color: color.onSurface },
  grade: { ...strong, color: color.onSurface },
  badge: {
    position: 'absolute',
    right: -5,
    width: 18,
    height: 18,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDone: { backgroundColor: color.success },
  badgePrivate: { top: -4, backgroundColor: color.onSurfaceVariant },
  elevation: { ...strong, color: color.onSurface },
  headline: { color: color.onSurface },
  numbers: { color: color.onSurfaceVariant, fontVariant: ['tabular-nums'] },
  loading: { color: color.onSurfaceVariant },
  meta: { color: color.primary },
  body: { color: color.onSurface, paddingVertical: space.xs },
  link: { color: color.primary, textDecorationLine: 'underline' },
});
