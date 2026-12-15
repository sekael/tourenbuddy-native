import { create } from 'zustand';

import { sessionUser } from '@/core/auth/session-user';
import { createLogger } from '@/core/logging/logger';
import { cachedLoad } from '@/core/offline/cached-load';
import { mutate } from '@/core/offline/mutate';
import { flushThenRefetch, registerReplay } from '@/core/offline/replay';
import type { WriteQueueEntry } from '@/core/offline/write-queue';
import { subscribeRealtime } from '@/core/realtime/subscribe';
import type { AvailabilityRow, AvailableDay } from '@/features/calendar/data/models/availability';
import { SupabaseAvailabilityRepository } from '@/features/calendar/data/repositories/availability-repository-impl';
import { todayKey } from '@/features/calendar/domain/calendar-dates';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { TOUR_TYPE_VALUES, type TourType } from '@/features/tours/data/models/tour-type';

/**
 * The user's free days and their friends' (calendar-availability), ported from the PWA's store:
 * own days synced across devices, friends' days refetched when a friend's write pings the user's
 * broadcast topic or the friend set changes, and an edit that saves as one diff (online) or as
 * the whole desired set (offline, replayed against what the server holds then).
 */
const log = createLogger('AvailabilityStore');
const repository = new SupabaseAvailabilityRepository();
const uid = () => sessionUser.getState().id;

/**
 * What an offline save queued: the days wanted, and each one's preferences (#34). Builds before
 * #34 queued the days alone.
 */
type Desired = { days: string[]; types: Record<string, TourType[]> };
const desiredOf = (payload: unknown): Desired =>
  Array.isArray(payload) ? { days: payload as string[], types: {} } : (payload as Desired);

registerReplay('availability', async (entry: WriteQueueEntry) => {
  const { days, types } = desiredOf(entry.payload);
  const desired = new Set(days);
  const saved = new Set((await repository.listOwnFrom(todayKey())).map((day) => day.date));
  const added = [...desired].filter((day) => !saved.has(day));
  const removed = [...saved].filter((day) => !desired.has(day));
  if (added.length || removed.length || Object.keys(types).length)
    await repository.save(added, removed, types);
});

const sameTypes = (a: readonly TourType[] = [], b: readonly TourType[] = []) =>
  a.length === b.length && a.every((type) => b.includes(type));

type AvailabilityState = {
  savedDays: Set<string>;
  workingDays: Set<string>;
  /** Each free day's preferred activities (#34); a day without any has no entry. */
  savedTypes: Record<string, TourType[]>;
  /** The edit's preferences: kept for a day cleared and marked again in the same edit. */
  workingTypes: Record<string, TourType[]>;
  friendDays: AvailabilityRow[];
  editing: boolean;
  saving: boolean;
  error: string | null;
  start: () => void;
  clear: () => void;
  load: () => Promise<void>;
  loadFriends: () => Promise<void>;
  enterEdit: () => void;
  toggleDay: (key: string) => void;
  /** An activity on or off for one day of the edit, in the app's order of activities. */
  toggleType: (key: string, type: TourType) => void;
  cancel: () => void;
  /** True when saved (or queued offline); false keeps the edit open to retry. */
  save: () => Promise<boolean>;
};

let stops: (() => void)[] = [];
let friendsSeq = 0;
let baseline = new Set<string>();
let baselineTypes: Record<string, TourType[]> = {};
const cacheKey = (me: string) => `availability-days:${me}`;
const typesOf = (days: AvailableDay[]) =>
  Object.fromEntries(days.filter((d) => d.tourTypes.length).map((d) => [d.date, d.tourTypes]));

export const useAvailabilityStore = create<AvailabilityState>()((set, get) => ({
  savedDays: new Set(),
  workingDays: new Set(),
  savedTypes: {},
  workingTypes: {},
  friendDays: [],
  editing: false,
  saving: false,
  error: null,

  start: () => {
    const me = uid();
    if (!me || stops.length) return;
    stops = [
      subscribeRealtime({
        topic: `availability-${me}`,
        postgres: [{ event: '*', table: 'user_availability', filter: `user_id=eq.${me}` }],
        onChange: () => void get().load(),
        onSubscribed: () => void flushThenRefetch(get().load),
      }),
      // A friend's write pings this topic.
      subscribeRealtime({
        topic: `availability:${me}`,
        broadcast: 'refetch',
        onChange: () => void get().loadFriends(),
        onSubscribed: () => void get().loadFriends(),
      }),
      // A friend added or removed: their days come or go.
      useFriendshipsStore.subscribe((s, prev) => {
        if (s.friendUserIds !== prev.friendUserIds) void get().loadFriends();
      }),
    ];
    void get().load();
    void get().loadFriends();
  },

  clear: () => {
    stops.forEach((stop) => stop());
    stops = [];
    friendsSeq++;
    baseline = new Set();
    baselineTypes = {};
    set({
      savedDays: new Set(),
      workingDays: new Set(),
      savedTypes: {},
      workingTypes: {},
      friendDays: [],
      editing: false,
      saving: false,
      error: null,
    });
  },

  load: async () => {
    const me = uid();
    if (!me) return;
    try {
      // Its own cache key: the one before #34 held bare days.
      await cachedLoad(
        cacheKey(me),
        () => repository.listOwnFrom(todayKey()),
        (days) => {
          if (uid() === me)
            set({ savedDays: new Set(days.map((d) => d.date)), savedTypes: typesOf(days) });
        },
      );
    } catch (error) {
      log.error('Failed to load availability', error);
    }
  },

  loadFriends: async () => {
    if (!uid()) return;
    const seq = ++friendsSeq;
    try {
      const rows = await repository.listFriendsFrom(todayKey());
      if (seq === friendsSeq) set({ friendDays: rows });
    } catch (error) {
      log.error('Failed to load friend availability', error);
    }
  },

  enterEdit: () => {
    baseline = new Set(get().savedDays);
    baselineTypes = get().savedTypes;
    set({
      editing: true,
      workingDays: new Set(get().savedDays),
      workingTypes: get().savedTypes,
      error: null,
    });
  },

  toggleDay: (key) =>
    set((s) => {
      const next = new Set(s.workingDays);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { workingDays: next };
    }),

  toggleType: (key, type) =>
    set((s) => {
      const types = s.workingTypes[key] ?? [];
      const next = TOUR_TYPE_VALUES.filter((v) =>
        v === type ? !types.includes(v) : types.includes(v),
      );
      return { workingTypes: { ...s.workingTypes, [key]: next } };
    }),

  cancel: () => set({ editing: false, workingDays: new Set(), workingTypes: {} }),

  save: async () => {
    const me = uid() ?? '';
    const working = get().workingDays;
    const workingTypes = get().workingTypes;
    const added = [...working].filter((day) => !baseline.has(day));
    const removed = [...baseline].filter((day) => !working.has(day));
    const retyped = [...working].some((day) => !sameTypes(workingTypes[day], baselineTypes[day]));
    if (!added.length && !removed.length && !retyped) {
      set({ editing: false });
      return true;
    }
    // Every free day's preferences, so a queued save coalesced with a later one loses none; the
    // server writes only the days whose preferences changed.
    const desired: AvailableDay[] = [...working]
      .sort()
      .map((date) => ({ date, tourTypes: workingTypes[date] ?? [] }));
    const types = Object.fromEntries(desired.map((d) => [d.date, d.tourTypes]));
    const before = [...get().savedDays]
      .sort()
      .map((date) => ({ date, tourTypes: get().savedTypes[date] ?? [] }));
    set({ saving: true, error: null });
    try {
      const outcome = await mutate<AvailableDay>({
        run: async () => {
          await repository.save(added, removed, types);
          await get().load();
        },
        intent: {
          entityId: me,
          kind: 'availability',
          op: 'update',
          payload: { days: desired.map((d) => d.date), types } satisfies Desired,
          baseSnapshot: before,
        },
        cacheKey: cacheKey(me),
        current: before,
        apply: () => desired,
        assign: (rows) =>
          set({ savedDays: new Set(rows.map((r) => r.date)), savedTypes: typesOf(rows) }),
      });
      if (outcome.failed) throw new Error('Saving availability failed');
      set({ editing: false });
      return true;
    } catch (error) {
      log.error('Failed to save availability', error);
      set({ error: error instanceof Error ? error.message : 'Failed to save availability' });
      return false;
    } finally {
      set({ saving: false });
    }
  },
}));
