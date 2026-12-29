import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import {
  ContentRow,
  DateRow,
  EmptyState,
  ListRow,
  ListSection,
  PickerRow,
  type RowAction,
} from '@/core/adaptive/list';
import { Pills } from '@/core/adaptive/pills';
import { Page, Screen } from '@/core/adaptive/screen';
import { opened } from '@/core/adaptive/page-path';
import { verdictColor } from '@/features/conditions/presentation/conditions-section';
import {
  RecommendationsPage,
  WhereToGoSection,
} from '@/features/conditions/presentation/recommendations-page';
import { useTourStatuses } from '@/features/conditions/presentation/use-recommendations';
import { resolveContactName } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { resolveFriendName } from '@/features/friendships/domain/resolve-friend-name';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import {
  FILTER_GRADE_SCALES,
  GRADE_SCALES,
  gradeLeads,
  gradeScaleOf,
} from '@/features/tours/data/models/grade';
import { SEASON_VALUES, type Season } from '@/features/tours/data/models/season';
import {
  TOUR_TYPE_COLORS,
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_ICONS,
  TOUR_TYPE_VALUES,
  type TourType,
} from '@/features/tours/data/models/tour-type';
import type { Tour } from '@/features/tours/domain/entities/tour';
import type { Verdict } from '@/features/conditions/domain/conditions';
import { useMapStore } from '@/features/map/presentation/stores/map-store';

import { shareTourGpx } from './share-gpx';
import {
  activeFilterCount,
  filterTours,
  listedTourIds,
  listEntries,
  sortEntries,
  useTourFiltersStore,
  type CompletionFilter,
  type TourFilters,
  type TourSort,
  type TourTab,
} from './stores/tour-filters-store';
import { useTourSuggestionsStore } from './stores/tour-suggestions-store';
import { useToursStore } from './stores/tours-store';
import { OutingPage } from './outing-page';
import { TourDetailPage } from './tour-detail-page';
import { OutingRow, TourRow } from './tour-rows';
import type { IconName } from '@/core/adaptive/icons';

/**
 * The tours sheet over the map (tour-list-view): My Tours | Friends in the bar, search, filters
 * as a pushed page, and a tour's detail pushed in the same sheet, so Back returns to the list
 * with its tab, search and filters as they were.
 */
/** An example of the user's own tour (#38): shown in an empty My Tours while the app tour is here. */
export type DemoTourRow = { id: string; name: string; type: TourType; detail: string };

export function ToursSheet({ demo = null }: { demo?: DemoTourRow | null }) {
  // `?open=recommendations` (the app tour's row) opens on the day view; Back leads to the list.
  const { tab, open } = useLocalSearchParams<{ tab?: string; open?: string }>();
  const [path, setPath] = useState<string[]>(() =>
    open === 'recommendations' ? ['recommendations'] : [],
  );
  // Each opening starts clean (tour-list-view "Search and filters reset when the list is left"),
  // on mine; the order stays. A friend's Touren set their own clean state before opening it, on
  // Friends. Reset here, not when the sheet closes: closing it to show a friend's tours would
  // wipe the friend they had just picked.
  useState(() => {
    if (tab === 'friends') return;
    const store = useTourFiltersStore.getState();
    store.reset();
    store.setTab('owned');
  });
  const push = (value: string) => setPath((p) => opened(p, value));
  // The recommendations as they were left for a tour, for the way back: Material draws the top page
  // alone, so the page below starts anew.
  const [left, setLeft] = useState<{ day: string; scroll: number } | null>(null);
  useListedOnMap();
  // Recommendations follow the list: My Tours as its search and filters show it.
  const owned = useTourFiltersStore((s) => s.owned);
  const ownTours = useToursStore((s) => s.tours);
  const names = useNames();
  const ownedListed = useMemo(() => filterTours(ownTours, owned, names), [ownTours, owned, names]);

  return (
    <Screen
      path={path}
      onPathChange={setPath}
      renderPage={(value) => {
        if (value === 'filters')
          return <TourFiltersPage onDone={() => setPath((p) => p.slice(0, -1))} />;
        if (value.startsWith('recommendations'))
          return (
            <RecommendationsPage
              tours={ownedListed}
              initialDay={left?.day ?? value.split(':')[1]}
              initialScroll={left?.scroll}
              onOpenTour={(id, from) => {
                setLeft(from);
                push(`tour:${id}`);
              }}
            />
          );
        if (value.startsWith('tour:'))
          return (
            <TourDetailPage
              id={value.slice(5)}
              onGone={() => setPath((p) => p.slice(0, -1))}
              onOpenOuting={(key) => push(`outing:${key}`)}
              onOpenTour={(id) => push(`tour:${id}`)}
            />
          );
        if (value.startsWith('outing:'))
          return <OutingPage outingKey={value.slice(7)} onOpenTour={(id) => push(`tour:${id}`)} />;
        return null;
      }}
    >
      <ToursListPage
        onPush={(value) => {
          setLeft(null);
          push(value);
        }}
        demo={demo}
      />
    </Screen>
  );
}

function useNames() {
  const contacts = useContactsStore((s) => s.contacts);
  const phoneMap = useFriendshipsStore((s) => s.userIdToPhoneMap);
  return useMemo(
    () => ({
      contacts,
      phoneMap,
      findContactByPhone: (phone: string) =>
        useContactsStore.getState().findContactByMethodValue('phone', phone),
    }),
    [contacts, phoneMap],
  );
}

/**
 * While the list is open, the map shows what it lists (#351): its search and filters thin the
 * markers and clusters, an outing row standing for all its stages; closed, every tour is back.
 */
function useListedOnMap() {
  const tab = useTourFiltersStore((s) => s.tab);
  const tabState = useTourFiltersStore((s) => s[s.tab]);
  const tours = useToursStore((s) => s.tours);
  const friendTours = useToursStore((s) => s.friendTours);
  const names = useNames();
  const listed = useMemo(() => {
    const source = tab === 'friends' ? friendTours : tours;
    return listedTourIds(filterTours(source, tabState, names), source, tabState);
  }, [tab, tabState, tours, friendTours, names]);
  useEffect(() => {
    useMapStore.getState().setListedTourIds(listed);
  }, [listed]);
  useEffect(() => () => useMapStore.getState().setListedTourIds(null), []);
}

function ToursListPage({
  onPush,
  demo,
}: {
  onPush: (value: string) => void;
  demo: DemoTourRow | null;
}) {
  const { t } = useTranslation();
  const tab = useTourFiltersStore((s) => s.tab);
  const tabState = useTourFiltersStore((s) => s[s.tab]);
  const sort = useTourFiltersStore((s) => s.sort);
  const tours = useToursStore((s) => s.tours);
  const friendTours = useToursStore((s) => s.friendTours);
  const isLoading = useToursStore((s) => s.isLoading);
  const pending = useTourSuggestionsStore((s) => s.pendingCountByTour);
  const hasFriends = useFriendshipsStore((s) => s.friendships.length > 0);
  const names = useNames();

  const source = tab === 'friends' ? friendTours : tours;
  const filtered = useMemo(() => filterTours(source, tabState, names), [source, tabState, names]);
  const entries = useMemo(
    () => sortEntries(listEntries(filtered, source), sort),
    [filtered, source, sort],
  );
  const filterCount = activeFilterCount(tabState.filters);
  // Each tour's recommendation status, as a dot on its row (#88; owner, 2026-12-18), friends'
  // tours too, as on their own page (owner, 2026-12-19, O-18).
  const statuses = useTourStatuses(source);
  const statusOf = useStatusOf();
  // The map marks only friends' tours you're a partner on (map-integration): a narrowed Friends
  // list says how many of its tours the map shows, else "Tim's tours" reads as broken on the map.
  // Counted as the list shows them: an outing is one row, on the map when you're on any stage.
  const narrowed = useMapStore((s) => s.listedTourIds) !== null;
  const marked =
    tab === 'friends' && narrowed
      ? entries.filter((entry) =>
          entry.kind === 'outing'
            ? entry.segments.some((tour) => tour.isPartner === true)
            : entry.tour.isPartner === true,
        ).length
      : null;
  const friendsOnMap = marked !== null && marked < entries.length ? marked : null;

  // Friends' tours refetch when their tab opens.
  useEffect(() => {
    if (tab === 'friends') void useToursStore.getState().loadFriendTours();
  }, [tab]);

  const store = useTourFiltersStore.getState();

  function rowActions(tour: Tour): {
    leading?: RowAction[];
    trailing?: RowAction[];
    context: RowAction[];
  } {
    const open = {
      label: t('tours.list.open'),
      icon: 'info' as const,
      onPress: () => onPush(`tour:${tour.id}`),
    };
    const share: RowAction[] = tour.gpxFilepath
      ? [
          {
            label: t('tours.infoSheet.downloadGpxBtn'),
            icon: 'download',
            onPress: () => void shareTourGpx(tour),
          },
        ]
      : [];
    if (tour.isFriendTour) return { context: [open, ...share] };
    const complete: RowAction = {
      label: tour.completed ? t('tours.list.markOpen') : t('tours.infoSheet.completeTourBtn'),
      icon: 'check_circle',
      onPress: () => {
        void useToursStore
          .getState()
          .setCompleted(tour.id, !tour.completed)
          .catch(() => Alert.alert(t('tours.infoSheet.saveFailed')));
        if (!tour.completed)
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      },
    };
    const remove: RowAction = {
      label: t('tours.infoSheet.deleteBtn'),
      icon: 'delete',
      destructive: true,
      onPress: () => confirmDeleteTour(t, tour.id),
    };
    return { leading: [complete], trailing: [remove], context: [open, complete, ...share, remove] };
  }

  const empty =
    tab === 'owned' && isLoading && tours.length === 0 ? (
      <ListSection>
        <ListRow title={t('tours.list.loading')} />
      </ListSection>
    ) : source.length === 0 && tab === 'owned' && demo ? (
      // The app tour shows what a tour looks like here; never tappable, gone with the tour.
      <ListSection title={t('onboarding.demo.label')} footer={t('onboarding.demo.toursNote')}>
        <ListRow
          title={demo.name}
          subtitle={demo.detail}
          icon={TOUR_TYPE_ICONS[demo.type] as IconName}
          iconColor={TOUR_TYPE_COLORS[demo.type]}
          chevron={false}
        />
      </ListSection>
    ) : source.length === 0 ? (
      <EmptyState
        icon={tab === 'friends' ? 'group' : 'location_on'}
        title={tab === 'friends' ? t('tours.list.friendsEmptyTitle') : t('tours.list.emptyTitle')}
        description={
          tab === 'friends' ? t('tours.list.friendsEmptySubtitle') : t('tours.list.emptySubtitle')
        }
        actionLabel={tab === 'owned' ? t('tours.list.addTourAriaLabel') : undefined}
        onAction={tab === 'owned' ? () => router.replace('/plan') : undefined}
      />
    ) : filtered.length === 0 ? (
      <EmptyState
        icon="search_off"
        title={t('tours.list.noMatchesTitle')}
        actionLabel={t('tours.list.clearFiltersBtn')}
        onAction={() => store.clearAll(tab)}
      />
    ) : null;

  return (
    <Page
      title={t('tours.list.title')}
      titleControl={{
        value: tab,
        options: [
          { value: 'owned', label: t('tours.list.tabOwned') },
          { value: 'friends', label: t('tours.list.tabFriends') },
        ],
        onChange: (value) => store.setTab(value as TourTab),
      }}
      search={{
        value: tabState.query,
        onChange: (q) => store.setQuery(tab, q),
        prompt: t('tours.list.searchPlaceholder'),
      }}
      // No close button: the sheet goes with a swipe down, as Apple Maps' sheets do. Filters on
      // the left (blue while some are on) and add on the right leave the switch room between; a
      // friend's overlaps are a row of their own at the end of Friends, said in words.
      actions={[
        {
          id: 'filters',
          leading: true,
          label:
            filterCount > 0
              ? t('tours.list.filtersActive', { count: filterCount })
              : t('tours.list.filtersBtn'),
          icon: 'tune',
          selected: filterCount > 0,
          onPress: () => onPush('filters'),
        },
        ...(tab === 'owned'
          ? [
              {
                id: 'add',
                label: t('tours.list.addTourAriaLabel'),
                icon: 'add' as const,
                onPress: () => router.replace('/plan'),
              },
            ]
          : []),
      ]}
      onRefresh={() =>
        tab === 'friends'
          ? useToursStore.getState().loadFriendTours()
          : useToursStore.getState().loadTours()
      }
    >
      {tab === 'owned' && !empty && !tabState.query.trim() ? (
        // Recommendations (#88): where to go today and tomorrow, above the list (owner,
        // 2026-12-17), for the tours its filters show; out of the way while searching.
        <WhereToGoSection
          tours={filtered}
          onOpenDay={(day) => onPush(day ? `recommendations:${day}` : 'recommendations')}
        />
      ) : null}
      {empty ? null : (
        <ListSection>
          <PickerRow<TourSort>
            title={t('tours.list.sortLabel')}
            icon="swap_vert"
            value={sort}
            onChange={(next) => {
              store.setSort(next);
              void Haptics.selectionAsync();
            }}
            options={[
              { value: 'upcoming', label: t('tours.list.sortUpcoming') },
              { value: 'name', label: t('tours.list.sortName') },
            ]}
          />
        </ListSection>
      )}
      {empty ?? (
        <ListSection
          footer={
            [
              filterCount > 0 ? t('tours.list.filteredFooter', { count: entries.length }) : null,
              friendsOnMap !== null ? t('tours.list.friendsOnMap', { count: friendsOnMap }) : null,
            ]
              .filter(Boolean)
              .join('\n') || undefined
          }
        >
          {entries.map((entry) => {
            if (entry.kind === 'outing') {
              return (
                <OutingRow
                  key={entry.key}
                  segments={entry.segments}
                  onPress={() => onPush(`outing:${entry.key}`)}
                />
              );
            }
            const actions = rowActions(entry.tour);
            return (
              <TourRow
                key={entry.tour.id}
                tour={entry.tour}
                pendingSuggestions={entry.tour.isFriendTour ? 0 : (pending[entry.tour.id] ?? 0)}
                status={statusOf(statuses.get(entry.tour.id))}
                onPress={() => onPush(`tour:${entry.tour.id}`)}
                leadingSwipeActions={actions.leading}
                swipeActions={actions.trailing}
                contextActions={actions.context}
              />
            );
          })}
        </ListSection>
      )}
      {tab === 'friends' && hasFriends && !empty ? (
        <ListSection>
          <ListRow
            title={t('tours.list.viewBackfillCollisionsBtn')}
            subtitle={t('tours.list.overlapsHint')}
            icon="link"
            onPress={() => router.push('/tour-overlaps')}
          />
        </ListSection>
      ) : null}
    </Page>
  );
}

function useStatusOf() {
  const { t } = useTranslation();
  return (verdict: Verdict | undefined) =>
    verdict
      ? { color: verdictColor[verdict], label: t(`conditions.verdictShort.${verdict}`) }
      : undefined;
}

/** Asks before a tour is deleted (tour-list-view, tour detail): the delete cannot be undone. */
export function confirmDeleteTour(t: TFunction, id: string, onDeleted?: () => void) {
  Alert.alert(t('tours.infoSheet.deleteConfirmText'), t('tours.infoSheet.deleteConfirmDetail'), [
    { text: t('tours.infoSheet.cancelBtn'), style: 'cancel' },
    {
      text: t('tours.infoSheet.deleteBtn'),
      style: 'destructive',
      onPress: () => {
        void useToursStore
          .getState()
          .deleteTour(id)
          .then(() => onDeleted?.())
          .catch(() => Alert.alert(t('tours.infoSheet.deleteFailed')));
      },
    },
  ]);
}

function toggled<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

/** The filters as a pushed page: checkmark lists per group, dates, status; Reset in the bar. */
function TourFiltersPage({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const tab = useTourFiltersStore((s) => s.tab);
  const tabState = useTourFiltersStore((s) => s[s.tab]);
  const tours = useToursStore((s) => s.tours);
  const friendTours = useToursStore((s) => s.friendTours);
  const contacts = useContactsStore((s) => s.contacts);
  const names = useNames();
  const f = tabState.filters;
  const set = (patch: Partial<TourFilters>) => {
    useTourFiltersStore.getState().setFilters(tab, patch);
    void Haptics.selectionAsync();
  };
  const source = tab === 'friends' ? friendTours : tours;
  // What the list will show: an outing's stages are one row, so one result.
  const resultCount = listEntries(filterTours(source, tabState, names), source).length;

  const owners = useMemo(() => {
    const ids = [...new Set(friendTours.map((tour) => tour.userId))];
    return ids
      .map((id) => ({
        id,
        label:
          resolveFriendName(id, names.phoneMap, names.findContactByPhone) ??
          t('tours.list.aFriend'),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [friendTours, names, t]);

  // Offered from the tab's tours only (never from the results), so rows never jump while tapped.
  const scales = useMemo(() => {
    const inUse = new Set(
      source.flatMap((tour) => (tour.grade ? gradeLeads(tour.grade) : [])).map(gradeScaleOf),
    );
    return FILTER_GRADE_SCALES.filter(
      (s) => inUse.has(s.grades) || s.grades.some((g) => f.grades.has(g)),
    ).map((s) => ({
      ...s,
      activities: TOUR_TYPE_VALUES.filter((type) => GRADE_SCALES[type] === s.grades)
        .map((type) => t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking'))
        .join(', '),
    }));
  }, [source, f.grades, t]);

  // A pill gives its own tick (`Pills`).
  const toggle = <K extends 'ownerIds' | 'partnerIds' | 'tourTypes' | 'grades' | 'seasons'>(
    key: K,
    value: string,
  ) =>
    useTourFiltersStore
      .getState()
      .setFilters(tab, { [key]: toggled(f[key] as Set<string>, value) } as Partial<TourFilters>);

  return (
    <Page
      title={t('tours.list.filtersBtn')}
      // Reset is a row at the end: beside the results button the bar overflows into "…".
      confirm={{
        label: t('tours.filters.showResultsBtn', { count: resultCount }),
        onPress: onDone,
      }}
    >
      <ListSection title={t('tours.filters.statusLabel')}>
        <PickerRow<CompletionFilter>
          title={t('tours.filters.statusLabel')}
          style="segmented"
          value={f.completion}
          onChange={(completion) => set({ completion })}
          options={[
            { value: 'all', label: t('tours.filters.completionAll') },
            { value: 'open', label: t('tours.filters.completionOpen') },
            { value: 'done', label: t('tours.filters.completionDone') },
          ]}
        />
      </ListSection>
      {tab === 'friends' && owners.length > 0 ? (
        <ListSection title={t('tours.filters.ownerLabel')}>
          <ContentRow>
            <Pills
              accessibilityLabel={t('tours.filters.ownerLabel')}
              options={owners.map((owner) => ({
                value: owner.id,
                label: owner.label,
                icon: 'person' as const,
              }))}
              selected={[...f.ownerIds]}
              onToggle={(id) => toggle('ownerIds', id)}
            />
          </ContentRow>
        </ListSection>
      ) : null}
      {tab === 'owned' && contacts.length > 0 ? (
        <ListSection title={t('tours.filters.partnerLabel')}>
          <ContentRow>
            <Pills
              accessibilityLabel={t('tours.filters.partnerLabel')}
              options={contacts.map((contact) => ({
                value: contact.id,
                label: resolveContactName(contact),
                icon: 'person' as const,
              }))}
              selected={[...f.partnerIds]}
              onToggle={(id) => toggle('partnerIds', id)}
            />
          </ContentRow>
        </ListSection>
      ) : null}
      <ListSection title={t('tours.filters.activityLabel')}>
        <ContentRow>
          <Pills<TourType>
            accessibilityLabel={t('tours.filters.activityLabel')}
            options={TOUR_TYPE_VALUES.map((type) => ({
              value: type,
              label: t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking'),
              icon: TOUR_TYPE_ICONS[type] as IconName,
              iconColor: TOUR_TYPE_COLORS[type],
            }))}
            selected={[...f.tourTypes]}
            onToggle={(type) => toggle('tourTypes', type)}
          />
        </ContentRow>
      </ListSection>
      {scales.map((scale) => (
        <ListSection
          key={scale.grades.join()}
          title={t('tours.filters.gradeScale', { activities: scale.activities })}
        >
          <ContentRow>
            <Pills
              accessibilityLabel={t('tours.filters.gradeScale', { activities: scale.activities })}
              options={scale.grades.map((grade) => ({ value: grade, label: grade }))}
              selected={[...f.grades]}
              onToggle={(grade) => toggle('grades', grade)}
            />
          </ContentRow>
        </ListSection>
      ))}
      <ListSection title={t('tours.filters.seasonLabel')}>
        <ContentRow>
          <Pills<Season>
            accessibilityLabel={t('tours.filters.seasonLabel')}
            options={SEASON_VALUES.map((season) => ({
              value: season,
              label: t(`tours.season.${season}`),
            }))}
            selected={[...f.seasons]}
            onToggle={(season) => toggle('seasons', season)}
          />
        </ContentRow>
      </ListSection>
      <ListSection title={t('tours.filters.plannedDateLabel')}>
        <DateRow
          title={t('tours.filters.dateFromLabel')}
          value={f.dateFrom}
          placeholder={t('tours.filters.anyDate')}
          onChange={(dateFrom) => set({ dateFrom })}
          onClear={() => set({ dateFrom: null })}
          clearLabel={t('tours.filters.resetBtn')}
        />
        <DateRow
          title={t('tours.filters.dateToLabel')}
          value={f.dateTo}
          minimumDate={f.dateFrom ?? undefined}
          placeholder={t('tours.filters.anyDate')}
          onChange={(dateTo) => set({ dateTo })}
          onClear={() => set({ dateTo: null })}
          clearLabel={t('tours.filters.resetBtn')}
        />
      </ListSection>
      <ListSection>
        <ListRow
          title={t('tours.filters.resetBtn')}
          icon="replay"
          disabled={activeFilterCount(f) === 0}
          onPress={() => useTourFiltersStore.getState().clearFilters(tab)}
          chevron={false}
        />
      </ListSection>
    </Page>
  );
}
