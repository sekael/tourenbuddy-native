import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useLatest } from '@/core/use-latest';
import { ContentRow, ListRow, ListSection } from '@/core/adaptive/list';
import { Page, Screen } from '@/core/adaptive/screen';
import { useFormatter } from '@/core/i18n/format';
import { Text } from '@/core/adaptive/text';
import { color } from '@/core/theme/tokens';
import { isOnline } from '@/core/offline/online';
import {
  drawnEnds,
  goalShare,
  lineLength,
  trackFromLine,
  trackLine,
  withGoal,
  type DrawnTrack,
} from '@/features/map/domain/drawn-track';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { wayFollow, type Follow, type Way } from '@/features/map/domain/snap-network';
import { routeBands, routeShares } from '@/features/map/domain/track-bands';
import { tapSnapM } from '@/features/map/presentation/leg-router';
import { useLocationSearch } from '@/features/map/presentation/use-location-search';
import { useMapStore, type HandleTarget } from '@/features/map/presentation/stores/map-store';
import { EditActions } from '@/features/map/presentation/edit-actions';
import {
  ELEVATION_PROFILE_HEIGHT,
  ElevationProfile,
} from '@/features/map/presentation/elevation-profile';
import { FollowSection, followStatus } from '@/features/map/presentation/follow-section';
import { profileMetrics, useTrackDrawing } from '@/features/map/presentation/use-track-drawing';
import { landsByAir } from '@/features/tours/domain/legs';
import { tourMinutes, trackLines } from '@/features/tours/domain/route-metrics';
import { gpxCache } from '@/features/tours/data/services/gpx-cache';
import type { ProfiledLine } from '@/features/tours/data/services/swisstopo-profile-service';
import { usePace } from '@/features/user/presentation/stores/user-profile-store';

import { FLOWN_NOTE_M, gpxOf } from './replan-track';
import { StepCard, StepSearchResults, searching, useStepSheetInset } from './step-sheet';
import { useTourDraftStore } from './stores/tour-draft-store';

/** The drawing a restart interrupted (#40), if that's where the app was closed. */
function resumedDrawing() {
  const work = useTourDraftStore.getState().stepWork;
  return work?.at === 'draw' ? work : null;
}

/**
 * Where the drawing starts: the one a restart interrupted, the draft's drawing or track, else its
 * start, goal and end.
 */
function seedTrack(): DrawnTrack | null {
  const { track, draft, goal, gpxRemoved } = useTourDraftStore.getState();
  const resumed = resumedDrawing();
  if (resumed) return resumed.drawing;
  if (track?.drawing) return track.drawing;
  // A track from a file, or the saved one (the form loaded it before it opened the map): its
  // turning points, the goal among them when the line passes it.
  const saved =
    !track && !gpxRemoved && draft.gpxFilepath ? gpxCache.get(draft.gpxFilepath) : undefined;
  const lines = track?.line ?? (saved ? trackLines(saved).flat() : []);
  if (lines.length > 1) {
    const line = trackFromLine(lines.map(([lng, lat]) => [lng!, lat!] as LngLat));
    return (goal && withGoal(line, [goal.lng, goal.lat])) || line;
  }
  if (!goal) return null;
  const ll = (p: { lng: number; lat: number }): LngLat => [p.lng, p.lat];
  const points = [draft.startPoint, goal, draft.endPoint].filter((p) => p !== null).map(ll);
  return { points, legs: [], goal: draft.startPoint ? 1 : 0 };
}

/** The saved track's own heights (its GPX has them, as its sheet shows): no wait for the numbers. */
function seedProfile(): ProfiledLine | null {
  const { track, draft, gpxRemoved } = useTourDraftStore.getState();
  const saved =
    !track && !gpxRemoved && draft.gpxFilepath ? gpxCache.get(draft.gpxFilepath) : undefined;
  const line = saved ? trackLines(saved).flat() : [];
  if (line.length < 2 || line.some((p) => p[2] == null)) return null;
  return { line: line.map(([lng, lat]) => [lng!, lat!]), heights: line.map((p) => p[2]!) };
}

/**
 * Drawing a track (track-drawing, D4) on the live map, in the route step's sheet ("Drawing shares
 * the route step's sheet"): each tap adds a point, joined to the one before along the shown
 * trails; a tap on a point selects it to move or delete. The card holds the live distance, climb,
 * descent and time at the user's pace, what the next tap does, and undo, redo and delete; the
 * profile, back to the start and clear are one drag up. A searched place only moves the map.
 * Done hands the line to the form as its GPX.
 */
export function DrawSheet() {
  const { t } = useTranslation();
  const { formatElevation, formatDistance, formatDuration } = useFormatter();
  const overlays = useMapStore((s) => s.overlays);
  const pace = usePace();
  const { draft, goal: tourGoal } = useTourDraftStore.getState();
  /** The legs follow the ways (the PWA's switch); off, straight lines between the points. */
  const [following, setFollowing] = useState(() => resumedDrawing()?.following ?? true);
  /** The drawing a restart interrupted (#40): Done takes it even without a change since. */
  const [resumed] = useState(() => !!resumedDrawing());
  /** Each way follows its own activities' network, a flown way straight (activity-legs). */
  const ways: Record<Way, Follow> = {
    up: following ? wayFollow(overlays, draft, 'up') : 'straight',
    down: following ? wayFollow(overlays, draft, 'down') : 'straight',
  };
  const [seed] = useState(seedTrack);
  /** It opened on a track the form already has: Done without a change keeps that one as it is. */
  const [fromTrack] = useState(() => {
    const { track, draft, gpxRemoved } = useTourDraftStore.getState();
    return !!track || (!gpxRemoved && !!draft.gpxFilepath);
  });
  const [heights] = useState(seedProfile);
  const drawing = useTrackDrawing(seed, ways, heights);
  // What a restart would lose (#40): the drawing, once it changed. Closed, nothing is left behind.
  const changed = drawing.edited || resumed;
  useEffect(() => {
    useTourDraftStore.setState({
      stepWork: changed ? { at: 'draw', drawing: drawing.track, following } : null,
    });
  }, [changed, drawing.track, following]);
  useEffect(() => () => useTourDraftStore.setState({ stepWork: null }), []);
  // Back after a restart, the map starts wide: it frames the drawing once (a drawing in view
  // otherwise leaves the map be).
  useEffect(() => {
    const line = resumed ? trackLine(drawing.track) : [];
    if (line.length < 2) return;
    const lngs = line.map((p) => p[0]);
    const lats = line.map((p) => p[1]);
    useMapStore.getState().requestCamera({
      kind: 'fit',
      bounds: [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
    });
    // Once, as the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [saving, setSaving] = useState(false);
  const drawingRef = useLatest(drawing);
  /** A point or leg's dot selected by a tap: dragged, or the next map tap moves it there. */
  const [picked, setPicked] = useState<HandleTarget | null>(null);
  const pickedRef = useLatest(picked);
  // Summits and places first, as for a tour's goal.
  const search = useLocationSearch('goal');
  const cardOnly = useStepSheetInset();

  useEffect(() => {
    useMapStore.getState().beginStep('draw', (point) => {
      const target = pickedRef.current;
      const draw = drawingRef.current;
      setPicked(null);
      if (target && 'point' in target) draw.move(target.point, point, snapRadius(point));
      else if (target) pullThrough(draw, target.leg, point, setPicked);
      else draw.add(point, snapRadius(point));
    });
    return () => useMapStore.getState().endStep();
  }, [drawingRef, pickedRef]);

  // The drawing on the map: its line, its points and the taps still waiting for their leg.
  const { track, queued } = drawing;
  useEffect(() => {
    const line = trackLine(track);
    // The line wears its ways' colours, the way down's from the goal on, as the saved tour will.
    const at = goalShare(track, tourGoal);
    useMapStore.setState({
      previewLines: {
        type: 'FeatureCollection',
        features:
          line.length > 1
            ? routeBands(line, draft, at).map((band) => ({
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: band.coordinates },
                properties: { color: band.color, width: 4, casing: true },
              }))
            : [],
      },
      // The points are handles (`editHandles`); a tap still waiting for its leg shows here.
      previewPoints: {
        type: 'FeatureCollection',
        // A plain dot, not an end flag: the line has one end, its last point.
        features: queued.map((p) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: p },
          properties: { kind: 'preview' as const },
        })),
      },
      editHandles: {
        points: track.points.map((at, i) => ({
          at,
          kind:
            i === track.goal
              ? 'goal'
              : i === 0
                ? 'start'
                : i === track.points.length - 1
                  ? 'end'
                  : 'via',
        })),
        legs: track.legs,
        move: (i, to) => drawingRef.current.move(i, to, snapRadius(to)),
        pull: (leg, at) => pullThrough(drawingRef.current, leg, at, setPicked),
        // A tap selects (owner, 2026-11-26), a tap on the selected one lets it go; the bin removes.
        pick: (target) => {
          void Haptics.selectionAsync();
          setPicked((p) => (JSON.stringify(p) === JSON.stringify(target) ? null : target));
        },
        picked,
      },
    });
  }, [track, queued, draft, tourGoal, drawingRef, picked]);

  /** The selected point taken out (never the goal): its neighbours join along the ways. */
  function remove(index: number) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPicked(null);
    drawingRef.current.drop(index);
  }
  const removable =
    picked && 'point' in picked && picked.point !== track.goal ? picked.point : null;
  /** Undo and redo change the points: a selection by index would land on another one. */
  const step = (go: () => void) => () => {
    setPicked(null);
    go();
  };

  // A flown way counts its height change alone, as the saved tour will.
  const goalAt = track.goal != null ? track.points[track.goal] : undefined;
  const metrics = profileMetrics(trackLine(track), drawing.profile, {
    ...draft,
    goal: goalAt && { lng: goalAt[0], lat: goalAt[1] },
  });
  /** The heights still coming: the time waits for them rather than showing one without the climb. */
  const heightsComing = track.points.length > 1 && metrics.ascent == null && isOnline();
  const minutes = heightsComing ? null : tourMinutes(metrics, draft, pace);
  /** The flight's share of the line (and its profile), which the walked distance leaves out. */
  const flown = metrics.distance !== null ? lineLength(trackLine(track)) - metrics.distance : 0;
  const numbers = [
    metrics.distance ? formatDistance(metrics.distance) : null,
    metrics.ascent ? `↑ ${formatElevation(metrics.ascent)}` : null,
    metrics.descent ? `↓ ${formatElevation(metrics.descent)}` : null,
    minutes ? formatDuration(minutes) : null,
  ]
    .filter(Boolean)
    .join('  ');

  async function done() {
    const line = trackLine(track);
    const store = useTourDraftStore.getState();
    if (fromTrack && !drawing.edited && !resumed) {
      router.replace('/tour/edit');
      return;
    }
    if (line.length < 2) {
      if (store.track?.drawing) store.setTrack(null);
      router.replace('/tour/edit');
      return;
    }
    setSaving(true);
    try {
      const name = store.draft.name?.trim() || t('tours.form.gpxDrawn');
      store.setTrack({
        text: await gpxOf(line, name),
        label: t('tours.form.gpxDrawn'),
        line,
        drawing: track,
        // The form routes a way anew when its activities change what it follows.
        follows: following ? ways : null,
      });
      // One start and one end, where the line begins and ends (a goal at either end is the goal).
      const { start, end } = drawnEnds(track, store.goal);
      store.setEnds(start, end);
      router.replace('/tour/edit');
    } finally {
      setSaving(false);
    }
  }

  /** Under the numbers: the heights still coming, or the flight the distance leaves out. */
  const note =
    // Heights unknown yet; a line only down climbs 0 m and is known.
    track.points.length > 1 && metrics.ascent == null
      ? isOnline()
        ? t('map.draw.hint.profileLoading')
        : t('map.draw.hint.profileOffline')
      : flown > FLOWN_NOTE_M
        ? t('map.plan.flightApart', { distance: formatDistance(flown) })
        : null;
  /** What the next tap does, one line in the card. */
  const instruction = picked
    ? 'point' in picked
      ? [t('map.plan.hint.selected'), removable !== null ? t('map.plan.hint.remove') : '']
          .join(' ')
          .trim()
      : t('map.plan.hint.selectedLeg')
    : track.legs.length
      ? t('map.draw.hint.shape')
      : track.points.length
        ? t('map.draw.hint.add')
        : t('map.draw.hint.start');

  const status = followStatus(t, {
    following,
    up: ways.up,
    down: track.goal != null && track.goal < track.points.length - 1 ? ways.down : null,
    unavailable: drawing.issue === 'unavailable',
  });

  return (
    <Screen>
      <Page
        title={t('map.draw.title')}
        search={{
          value: search.query,
          onChange: search.setQuery,
          prompt: t('tours.picker.search.placeholder'),
        }}
        header={
          // Results take the card's place: at the small height the keyboard leaves no other room.
          searching(search) ? undefined : (
            <StepCard
              summary={
                numbers ? (
                  <View>
                    <Text variant="label" accessibilityLabel={numbers}>
                      {numbers}
                    </Text>
                    {note ? (
                      <Text variant="caption" style={styles.note}>
                        {note}
                      </Text>
                    ) : null}
                  </View>
                ) : null
              }
              next={instruction}
              actions={
                <EditActions
                  undo={{ onPress: step(drawing.undo), disabled: !drawing.canUndo }}
                  redo={{ onPress: step(drawing.redo), disabled: !drawing.canRedo }}
                  // As "To start": run the other way, a flown way down would take off at its landing.
                  reverse={
                    landsByAir(draft)
                      ? undefined
                      : {
                          onPress: step(drawing.reverse),
                          disabled: drawing.busy || track.legs.length === 0,
                        }
                  }
                  remove={{
                    onPress: () => removable !== null && remove(removable),
                    disabled: removable === null || drawing.busy,
                  }}
                />
              }
            />
          )
        }
        cancel={{
          label: t('common.back'),
          onPress: () => router.replace('/tour/edit'),
          back: true,
        }}
        confirm={{
          label: t('map.draw.done'),
          onPress: () => void done(),
          disabled: drawing.busy || saving,
        }}
      >
        {/* A searched place only moves the map: the next tap draws there. */}
        <StepSearchResults search={search} />
        {cardOnly ? null : drawing.profile && track.points.length > 1 ? (
          <ListSection>
            <ContentRow>
              <ElevationProfile
                line={drawing.profile.line}
                heights={drawing.profile.heights}
                bands={routeShares(draft, goalShare(track, tourGoal))}
              />
            </ContentRow>
          </ListSection>
        ) : heightsComing ? (
          // Its room, kept while the heights load: the rows below don't jump when it arrives.
          <ListSection>
            <ContentRow>
              <View style={{ height: ELEVATION_PROFILE_HEIGHT }} />
            </ContentRow>
          </ListSection>
        ) : null}
        {cardOnly ? null : (
          <>
            <ListSection>
              {/* The same way back can't be flown: a flight down ends at its landing (as the form). */}
              {!drawing.closed && track.legs.length > 0 && !landsByAir(draft) ? (
                <ListRow
                  title={t('map.draw.returnToStart')}
                  subtitle={t('map.draw.returnToStartHint')}
                  icon="u_turn_left"
                  disabled={drawing.busy}
                  onPress={drawing.returnToStart}
                />
              ) : null}
              {track.points.length > 0 ? (
                <ListRow
                  title={t('map.draw.clear')}
                  icon="delete"
                  destructive
                  onPress={drawing.clear}
                />
              ) : null}
            </ListSection>
            <FollowSection value={following} onChange={setFollowing} status={status} />
          </>
        )}
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({ note: { color: color.onSurfaceVariant } });

/**
 * A leg sent through `at`: its dot is gone, and the new point there is the selected one. The
 * selection changes once the leg has gone through: a new one publishes the handles, and the map
 * would drop a dragged line for the old one while the leg still routes.
 */
function pullThrough(
  draw: ReturnType<typeof useTrackDrawing>,
  leg: number,
  at: LngLat,
  select: (target: HandleTarget | null) => void,
) {
  void draw.pull(leg, at, snapRadius(at)).then((done) => select(done ? { point: leg + 1 } : null));
}

/** How far a dragged point jumps to a way: a finger's width at the current zoom. */
function snapRadius([, lat]: LngLat): number {
  return tapSnapM(lat, useMapStore.getState().zoom ?? 13);
}
