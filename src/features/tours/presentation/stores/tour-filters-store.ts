import { create } from 'zustand';

import { sessionUser } from '@/core/auth/session-user';
import { resolveContactName, type Contact } from '@/features/contacts/domain/entities/contact';
import { resolveFriendName } from '@/features/friendships/domain/resolve-friend-name';
import { gradeSelected } from '@/features/tours/data/models/grade';
import type { Season } from '@/features/tours/data/models/season';
import type { TourType } from '@/features/tours/data/models/tour-type';
import type { Tour } from '@/features/tours/domain/entities/tour';
import {
  outingDisplayName,
  outingKey,
  outingSegments,
  outingSpan,
} from '@/features/tours/domain/outing';

import { readTourSort, writeTourSort } from './tour-sort-choice';

/**
 * The tours list's search and filters (tour-list-view), ported from the PWA's `use-tour-filters`:
 * one state per tab, so My Tours and Friends never bleed into each other, kept while a tour opens
 * from the list and cleared when the list opens anew. Which tab shows is the opener's choice:
 * "Meine Touren" opens mine, a friend's Touren opens Friends.
 */
export type CompletionFilter = 'all' | 'done' | 'open';
export type TourTab = 'owned' | 'friends';
/** The list's order (#67): tours ahead from the soonest, then past ones back; or A to Z. */
export type TourSort = 'upcoming' | 'name';
export const TOUR_SORTS: readonly TourSort[] = ['upcoming', 'name'];

function storedSort(): TourSort {
  const stored = readTourSort();
  return TOUR_SORTS.find((sort) => sort === stored) ?? 'upcoming';
}

export type TourFilters = {
  /** My Tours only: partner contact ids. Friends filter by who recorded the tour instead. */
  partnerIds: Set<string>;
  /** Friends only: the friends who recorded the tour. */
  ownerIds: Set<string>;
  tourTypes: Set<TourType>;
  /** Closed-scale grades, additive: a tour on any of them passes. */
  grades: Set<string>;
  seasons: Set<Season>;
  dateFrom: Date | null;
  dateTo: Date | null;
  completion: CompletionFilter;
};

type TabState = { query: string; filters: TourFilters };

const emptyFilters = (): TourFilters => ({
  partnerIds: new Set(),
  ownerIds: new Set(),
  tourTypes: new Set(),
  grades: new Set(),
  seasons: new Set(),
  dateFrom: null,
  dateTo: null,
  completion: 'all',
});

type FiltersState = {
  tab: TourTab;
  /** One order for both tabs, outside their state: clearing search and filters keeps it. */
  sort: TourSort;
  owned: TabState;
  friends: TabState;
  setTab: (tab: TourTab) => void;
  /** Also remembered on the device for the next launch. */
  setSort: (sort: TourSort) => void;
  setQuery: (tab: TourTab, query: string) => void;
  setFilters: (tab: TourTab, patch: Partial<TourFilters>) => void;
  clearFilters: (tab: TourTab) => void;
  clearAll: (tab: TourTab) => void;
  /** Clears search and filters on both tabs; the tab is kept. */
  reset: () => void;
  /** A friend's tours on their own (from the contact detail): Friends tab, that friend only. */
  showFriendTours: (userId: string) => void;
};

export const useTourFiltersStore = create<FiltersState>()((set) => ({
  tab: 'owned',
  sort: storedSort(),
  owned: { query: '', filters: emptyFilters() },
  friends: { query: '', filters: emptyFilters() },
  setTab: (tab) => set({ tab }),
  setSort: (sort) => {
    set({ sort });
    writeTourSort(sort);
  },
  setQuery: (tab, query) => set((s) => ({ [tab]: { ...s[tab], query } })),
  setFilters: (tab, patch) =>
    set((s) => ({ [tab]: { ...s[tab], filters: { ...s[tab].filters, ...patch } } })),
  clearFilters: (tab) => set((s) => ({ [tab]: { ...s[tab], filters: emptyFilters() } })),
  clearAll: (tab) => set({ [tab]: { query: '', filters: emptyFilters() } }),
  reset: () =>
    set({
      owned: { query: '', filters: emptyFilters() },
      friends: { query: '', filters: emptyFilters() },
    }),
  showFriendTours: (userId) => {
    set({
      tab: 'friends',
      owned: { query: '', filters: emptyFilters() },
      friends: { query: '', filters: { ...emptyFilters(), ownerIds: new Set([userId]) } },
    });
  },
}));

// Another account on this device starts as on a fresh one: My tours, no search, no filters. They
// kept the previous account's choices, its friends' ids among them, until the app restarted (#100).
sessionUser.subscribe((state, previous) => {
  if (!previous.id || previous.id === state.id) return;
  useTourFiltersStore.setState({ tab: 'owned' });
  useTourFiltersStore.getState().reset();
});

export function activeFilterCount(filters: TourFilters): number {
  return [
    filters.partnerIds.size > 0,
    filters.ownerIds.size > 0,
    filters.tourTypes.size > 0,
    filters.grades.size > 0,
    filters.seasons.size > 0,
    filters.dateFrom !== null || filters.dateTo !== null,
    filters.completion !== 'all',
  ].filter(Boolean).length;
}

export type NameLookup = {
  contacts: Contact[];
  phoneMap: Map<string, string>;
  findContactByPhone: (phone: string) => Contact | undefined;
};

/** Partner names as the rows and the detail show them, so search never disagrees with display. */
function partnerNames(tour: Tour, names: NameLookup): string[] {
  if (tour.isFriendTour) {
    return (tour.partnerNames ?? []).map(
      (p) =>
        resolveFriendName(p.userId, names.phoneMap, names.findContactByPhone) ??
        [p.firstName, p.lastName].filter(Boolean).join(' '),
    );
  }
  return tour.partnerIds.map((id) => {
    const contact = names.contacts.find((c) => c.id === id);
    return contact ? resolveContactName(contact) : '';
  });
}

function matchesSearch(tour: Tour, query: string, names: NameLookup): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (tour.name?.toLowerCase().includes(q)) return true;
  // The row shows the grade, so "T4" or "zs" finds it.
  if (tour.grade?.toLowerCase().includes(q)) return true;
  // A segment surfaces its outing's row, so the outing's name finds it too.
  if (tour.outing?.name?.toLowerCase().includes(q)) return true;
  // Friend rows say "by <contact name>": that name is searchable, from the same resolver.
  if (tour.isFriendTour) {
    const owner = resolveFriendName(tour.userId, names.phoneMap, names.findContactByPhone);
    if (owner?.toLowerCase().includes(q)) return true;
  }
  return partnerNames(tour, names).some((name) => name.toLowerCase().includes(q));
}

function matchesFilters(tour: Tour, f: TourFilters): boolean {
  if (f.partnerIds.size > 0 && !tour.partnerIds.some((id) => f.partnerIds.has(id))) return false;
  if (f.ownerIds.size > 0 && !f.ownerIds.has(tour.userId)) return false;
  // Any of the tour's activities may match.
  if (f.tourTypes.size > 0 && !tour.tourTypes.some((t) => f.tourTypes.has(t))) return false;
  if (f.grades.size > 0 && !gradeSelected(tour.grade, f.grades)) return false;
  if (f.seasons.size > 0 && !tour.seasons?.some((s) => f.seasons.has(s))) return false;
  // Span overlap, not start containment: "next week" finds a tour that started the Friday before.
  if (f.dateFrom || f.dateTo) {
    if (!tour.plannedDate) return false;
    const end = tour.endDate ?? tour.plannedDate;
    if (f.dateFrom && end < f.dateFrom) return false;
    if (f.dateTo && tour.plannedDate > f.dateTo) return false;
  }
  if (f.completion === 'done' && !tour.completed) return false;
  if (f.completion === 'open' && tour.completed) return false;
  return true;
}

export function filterTours(tours: Tour[], tab: TabState, names: NameLookup): Tour[] {
  return tours.filter((t) => matchesSearch(t, tab.query, names) && matchesFilters(t, tab.filters));
}

export type ListEntry =
  { kind: 'tour'; tour: Tour } | { kind: 'outing'; key: string; segments: Tour[] };

/**
 * Rows after search and filters: an outing's segments fold into one row, placed where its first
 * matching segment was, listing all its segments.
 */
export function listEntries(filtered: Tour[], source: Tour[]): ListEntry[] {
  const seen = new Set<string>();
  const entries: ListEntry[] = [];
  for (const tour of filtered) {
    const key = outingKey(tour);
    const segments = outingSegments(source, key);
    if (segments.length === 0) entries.push({ kind: 'tour', tour });
    else if (!seen.has(key!)) {
      seen.add(key!);
      entries.push({ kind: 'outing', key: key!, segments });
    }
  }
  return entries;
}

const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** A row's name and span: an outing's are its own name and its segments' first to last day. */
function entryKeys(entry: ListEntry): {
  name: string | null;
  span: { start: Date; end: Date } | null;
} {
  if (entry.kind === 'outing')
    return { name: outingDisplayName(entry.segments), span: outingSpan(entry.segments) };
  const { name, plannedDate, endDate } = entry.tour;
  return { name, span: plannedDate ? { start: plannedDate, end: endDate ?? plannedDate } : null };
}

/** A local calendar day as a number, as the calendar places tours on days (`dayKey`). */
const localDay = (date: Date) =>
  date.getFullYear() * 10000 + date.getMonth() * 100 + date.getDate();

/**
 * The rows in the chosen order (tour-list-view, #67), after search, filters and folding.
 * "upcoming": rows not yet over (last day today or later) from the soonest, then past rows from
 * the latest back, then undated ones. "name": A to Z, case and accents ignored, numbers as
 * numbers. Unnamed rows last, and every tie falls back to the name, so the database's row order
 * never shows.
 */
export function sortEntries(entries: ListEntry[], sort: TourSort, today = new Date()): ListEntry[] {
  const now = localDay(today);
  // Group (0 ahead, 1 past, 2 undated), then the first day signed so that a plain ascending
  // sort reads soonest-first ahead and latest-first past. By name, everything is one group.
  const when = ({ span }: ReturnType<typeof entryKeys>): [number, number] => {
    if (sort === 'name') return [0, 0];
    if (!span) return [2, 0];
    const start = span.start.getTime();
    return localDay(span.end) >= now ? [0, start] : [1, -start];
  };
  return entries
    .map((entry) => {
      const keys = entryKeys(entry);
      return { entry, name: keys.name, when: when(keys) };
    })
    .sort(
      (a, b) =>
        a.when[0] - b.when[0] ||
        a.when[1] - b.when[1] ||
        (a.name === null ? 1 : 0) - (b.name === null ? 1 : 0) ||
        byName.compare(a.name ?? '', b.name ?? ''),
    )
    .map(({ entry }) => entry);
}

/**
 * The ids the active tab lists while search or filters narrow it, for the map; null when nothing
 * narrows. A listed outing row stands for all its segments.
 */
export function listedTourIds(filtered: Tour[], source: Tour[], tab: TabState): Set<string> | null {
  if (!tab.query.trim() && activeFilterCount(tab.filters) === 0) return null;
  const ids = new Set<string>();
  for (const tour of filtered) {
    ids.add(tour.id);
    for (const segment of outingSegments(source, outingKey(tour))) ids.add(segment.id);
  }
  return ids;
}
