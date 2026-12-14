import type { GeoJSONSourceRef } from '@maplibre/maplibre-react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/core/adaptive/alert';
import type { IconName } from '@/core/adaptive/icons';
import {
  GlassCapsule,
  GlassCircleButton,
  GlassRoundToggle,
  GlassToggle,
} from '@/core/adaptive/map-controls';
import { Text } from '@/core/adaptive/text';
import { color, radius, size, space } from '@/core/theme/tokens';
import { haversineMeters } from '@/core/utils/haversine';
import {
  aboutFramed,
  clusterView,
  fittedView,
  ROUTE_ZOOM,
  TOUR_ZOOM,
} from '@/features/map/domain/camera-flight';
import { draggedLine } from '@/features/map/domain/drawn-track';
import { TRAIL_OVERLAYS } from '@/features/map/data/trail-overlays';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { boundsAboveSheet, REGION_FRAME, type Bounds } from '@/features/map/domain/offline-regions';
import { useTourLinksStore } from '@/features/tour-links/presentation/stores/tour-links-store';
import { outingKey, outingSegments } from '@/features/tours/domain/outing';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

import { MAP_CREDIT } from './map-styles';
import { openOuting, openTour } from './open-tour';
import { chainLines, focusPoints, useDescribeTour, useFocusLines } from './scene-shapes';
import { useMapStore, type MapState } from './stores/map-store';
import { useOfflineMapsStore } from './stores/offline-maps-store';
import { sameSpot, tourFeatures } from './tour-features';
import {
  CLUSTER_LAYER,
  MORE_LAYER,
  TOUR_LAYERS,
  TourMap,
  type LineProps,
  type PointProps,
  type TourMapHandle,
} from './tour-map';
import { clearMyLocation, isCentred, pressMyLocation } from './my-location';
import { MyLocationDot } from './my-location-dot';
import { framePadding } from './tour-map-layers';
import { tourScene } from './tour-scene';
import { legHandle, metersPerPixel } from './leg-router';
import { TrackHandles } from './track-handles';
import { lookupSkiRoutes } from './trail-lookup';

/** Where the map opens before it knows better: central Switzerland, the whole country in view. */
const SWITZERLAND_CENTER: LngLat = [8.23, 46.8];
const SWITZERLAND_ZOOM = 6.6;

type Lines = GeoJSON.FeatureCollection<GeoJSON.LineString, LineProps>;
type Points = GeoJSON.FeatureCollection<GeoJSON.Point, PointProps>;

/**
 * The Map tab (map-integration): the live Swisstopo map with every own and friends' tour, and its
 * thumb-zone chrome (D19), one row right above the tab bar: search, the "My tours | Add tour"
 * capsule and the map button (layers with previews, legend, offline maps). Tours, a tour's detail,
 * the route step and drawing open as sheets over this same map (D4).
 */
export function MapScreen({ children }: { children?: React.ReactNode }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const mapRef = useRef<TourMapHandle>(null);
  const toursSourceRef = useRef<GeoJSONSourceRef>(null);

  const tours = useToursStore((s) => s.tours);
  const friendTours = useToursStore((s) => s.friendTours);
  const mode = useMapStore((s) => s.mode);
  const styleIndex = useMapStore((s) => s.styleIndex);
  const overlays = useMapStore((s) => s.overlays);
  const layersOpen = useMapStore((s) => s.layersOpen);
  const trackCursor = useMapStore((s) => s.trackCursor);
  const selectedTourId = useMapStore((s) => s.selectedTourId);
  const selectedOutingKey = useMapStore((s) => s.selectedOutingKey);
  const camera = useMapStore((s) => s.camera);
  const tapHandler = useMapStore((s) => s.tapHandler);
  const previewLines = useMapStore((s) => s.previewLines);
  const previewPoints = useMapStore((s) => s.previewPoints);
  const trailHighlight = useMapStore((s) => s.trailHighlight);
  const regionsShown = useMapStore((s) => s.regionsShown > 0);
  const regionFrame = useMapStore((s) => s.regionFrame);
  const myLocation = useMapStore((s) => s.myLocation);
  const centred = useMapStore(isCentred);
  const offlineRegions = useOfflineMapsStore((s) => s.regions);
  const areas = useMemo(
    () => (regionsShown ? regionAreas(offlineRegions.map((r) => r.bounds)) : undefined),
    [regionsShown, offlineRegions],
  );

  const listed = useMapStore((s) => s.listedTourIds);
  const groupIdByTourId = useTourLinksStore((s) => s.groupIdByTourId);
  const allTours = useMemo(() => [...tours, ...friendTours], [tours, friendTours]);
  // What shows (the PWA's map): a narrowed list thins the markers, an open tour or outing is all
  // there is (D15), closed outings chain their goals (D8).
  const scene = useMemo(
    () =>
      tourScene({
        owned: tours,
        friends: friendTours,
        selectedId: selectedTourId,
        outing: selectedOutingKey,
        listed,
      }),
    [tours, friendTours, selectedTourId, selectedOutingKey, listed],
  );
  const describe = useDescribeTour(allTours);
  const linkedIds = useMemo(() => new Set(groupIdByTourId.keys()), [groupIdByTourId]);
  const features = useMemo(
    () => tourFeatures(scene.clustered, { selectedId: selectedTourId, linkedIds, describe }),
    [scene, selectedTourId, linkedIds, describe],
  );
  const focusFeatures = useMemo(
    () =>
      tourFeatures(scene.focus, {
        selectedId: selectedTourId,
        linkedIds,
        segmentIds: scene.segmentIds,
        describe,
      }),
    [scene, selectedTourId, linkedIds, describe],
  );
  const focusLines = useFocusLines(scene.focus, scene.segmentIds.length > 0);

  // A sheet over the map covers its lower half (medium detent), or what a step's sheet reports it
  // covers at the height it stands at: frame what is left above it.
  const bottomInset = useMapStore((s) => s.bottomInset);
  const sheetOpen =
    selectedTourId !== null ||
    selectedOutingKey !== null ||
    trailHighlight !== null ||
    regionsShown ||
    mode !== 'browse';
  const padding = {
    top: insets.top + space.lg,
    left: space.lg,
    right: space.lg,
    bottom: sheetOpen ? (bottomInset || height * 0.5) + space.lg : insets.bottom + 120,
  };

  useEffect(() => {
    void useMapStore.getState().restoreLayers();
    // Signed out (the signed-in screens go): the next account starts without the last one's dot.
    return clearMyLocation;
  }, []);

  // Camera requests from sheets (frame a tour, fly to a search result) run once.
  useEffect(() => {
    const request = useMapStore.getState().consumeCamera();
    if (!request) return;
    if (request.kind === 'fly') mapRef.current?.flyTo(request.center, request.zoom);
    else mapRef.current?.fitBounds(request.bounds[0], request.bounds[1]);
  }, [camera]);

  // The tour shows whole above the sheet (the PWA's framing, plus its line): the open tour's goal,
  // start, end and track, or the route being planned or drawn. Framed again whenever that extent
  // changes (a point set or moved, the track loaded or rerouted), once it settles; an edit that
  // keeps it, or dragging the sheet, never moves the map (map-integration "Calm camera flights").
  const editHandles = useMapStore((s) => s.editHandles);
  const extent = useMemo(() => {
    const framed = scene.focus;
    const stops =
      mode === 'browse'
        ? framed.flatMap((tour) =>
            [tour.goal, tour.startPoint, tour.endPoint].flatMap((p) =>
              p ? [[p.lng, p.lat] as LngLat] : [],
            ),
          )
        : [
            ...(editHandles?.points.map((p) => p.at) ?? []),
            ...(previewPoints?.features.map((f) => f.geometry.coordinates as LngLat) ?? []),
          ];
    const line = (previewLines?.features ?? focusLines.features).flatMap(
      (f) => f.geometry.coordinates as LngLat[],
    );
    // A ski route picked from the lookup shows whole, as a tour does.
    const chosen = trailHighlight?.trails.find((trail) => trail.id === trailHighlight.selectedId);
    return boxOf([...stops, ...line, ...(chosen?.lines.flat() ?? [])]);
  }, [mode, scene, editHandles, previewLines, previewPoints, focusLines, trailHighlight]);
  const extentKey = extent
    ?.flat()
    .map((n) => n.toFixed(4))
    .join();
  const routeChosen = !!trailHighlight?.selectedId;
  useEffect(() => {
    if (!extent) return;
    const timer = setTimeout(() => {
      const [[west, south], [east, north]] = extent;
      if (mode === 'browse') {
        // The PWA's framing (responsive-overlay "Opening a tour frames its points"): a lone goal
        // centred at TOUR_ZOOM, more points shown whole and no closer, a chosen ski route no closer
        // than ROUTE_ZOOM; a view that already shows it about so stays put.
        const maxZoom = routeChosen ? ROUTE_ZOOM : TOUR_ZOOM;
        const fit = fittedView(extent[0], extent[1], { width, height }, framePadding(padding));
        const to = { center: fit.center, zoom: Math.min(fit.zoom, maxZoom) };
        const { zoom, bounds } = useMapStore.getState();
        const visible = bounds && boundsAboveSheet(bounds, padding.bottom / height);
        if (zoom !== null && visible && aboutFramed(extent, visible, zoom, to)) return;
        mapRef.current?.fitBounds(extent[0], extent[1], maxZoom);
        return;
      }
      // A searched place keeps the middle until the next tap on the map.
      if (useMapStore.getState().cameraHeld) return;
      const lone = west === east && south === north;
      // A lone point and a drawing (the user's own taps) move the map only once out of view.
      if ((lone || mode === 'draw') && inView(extent, padding.bottom / height)) return;
      if (lone)
        mapRef.current?.flyTo([west, south], Math.max(useMapStore.getState().zoom ?? 0, 13));
      else mapRef.current?.fitBounds(...widened(extent));
    }, 300);
    return () => clearTimeout(timer);
    // The extent's key alone: a new tour, point or line, not a new array of the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extentKey]);

  async function onPress(lngLat: LngLat, point: [number, number]) {
    if (tapHandler) {
      // A tap on a handle is the handle's (it picks it); the map gets it too, so leave it be.
      if (onHandle(lngLat)) return;
      // The step frames its route again from here on.
      useMapStore.setState({ cameraHeld: false });
      tapHandler(lngLat);
      return;
    }
    // Framing a region to download: the map only moves under the frame.
    if (regionFrame) return;
    const map = mapRef.current;
    if (!map) return;
    // The "+N" chip is small and sits on the open tour's marker: a thumb anywhere near it means it.
    const [more] = await map.queryAt(point, [MORE_LAYER], 26);
    const [hit] = more
      ? [more]
      : await map.queryAt(point, [
          CLUSTER_LAYER,
          ...TOUR_LAYERS,
          'tour-activity',
          'focus-activity',
        ]);
    const props = hit?.properties ?? {};
    // The "+N" beside an open tour: every tour on its spot, as a list.
    if (props.kind === 'more' && typeof props.ids === 'string') {
      useMapStore.getState().showStack(props.ids.split(','));
      router.push('/stack');
      return;
    }
    if (props.cluster_id != null) {
      await openCluster(Number(props.cluster_id), Number(props.point_count), hit!);
      return;
    }
    if (typeof props.id === 'string') {
      openTapped(props.id);
      return;
    }
    // A ski route under the tap (trail-lookup): only where the ski overlay shows.
    if (overlays.includes('ski')) {
      const found = await lookupSkiRoutes(map, point, lngLat);
      if (found) {
        useMapStore.getState().showTrails(found.candidates, found.more);
        router.push('/trail');
        return;
      }
    }
    // A tap on the open map closes the sheets on it, as Apple Maps lets go of a place.
    if (router.canDismiss()) router.dismissAll();
  }

  /**
   * A tapped marker (the PWA's `handleTourClicked`): a stage of an outing not open yet shows the
   * whole outing first (D15); inside the open outing it opens that stage, Back returning to the
   * outing; any other tour opens as itself. The open tour's own marker leaves its sheet be.
   */
  function openTapped(id: string) {
    const { selectedTourId: open, selectedOutingKey: openOutingKey } = useMapStore.getState();
    if (id === open) return;
    const tour = allTours.find((t) => t.id === id);
    const key = tour ? outingKey(tour) : null;
    const openOne = open ? allTours.find((t) => t.id === open) : undefined;
    const focused = openOutingKey ?? (openOne ? outingKey(openOne) : null);
    if (key && key !== focused && outingSegments(allTours, key).length > 0) {
      openOuting(key, id);
      return;
    }
    if (key && key === openOutingKey) {
      useMapStore.getState().requestSegment(id);
      return;
    }
    openTour(id);
  }

  async function openCluster(clusterId: number, count: number, hit: GeoJSON.Feature) {
    const source = toursSourceRef.current;
    if (!source) return;
    const leaves = await source.getClusterLeaves(clusterId, Math.min(count, 50), 0);
    const spots = leaves.map(
      (leaf) => (leaf.geometry as GeoJSON.Point).coordinates as [number, number],
    );
    // Tours on one spot never split by zooming: list them (map-integration "Stack list").
    if (sameSpot(spots)) {
      useMapStore.getState().showStack(leaves.map((leaf) => String(leaf.properties?.id)));
      router.push('/stack');
      return;
    }
    const split = await source.getClusterExpansionZoom(clusterId);
    const at = (hit.geometry as GeoJSON.Point).coordinates as LngLat;
    const to = clusterView(
      spots,
      at,
      split,
      useMapStore.getState().zoom ?? split - 1,
      { width, height },
      padding,
    );
    mapRef.current?.flyTo(to.center, to.zoom);
  }

  // While a handle is dragged, the step's line runs straight through the finger; the step's own
  // line (and so the framing) changes only once the drop is routed.
  const drag = useMapStore((s) => s.drag);
  const chains = useMemo(() => chainLines(scene.chains), [scene]);
  const lines: Lines = useMemo(() => {
    const shaped = previewLines?.features ?? focusLines.features;
    const [line, ...rest] = shaped;
    const live =
      drag && drag.handles === editHandles && line
        ? draggedLine(drag.handles.legs, drag.target, drag.at)
        : [];
    return {
      type: 'FeatureCollection',
      features: [
        ...chains,
        ...(live.length > 1
          ? [{ ...line!, geometry: { type: 'LineString' as const, coordinates: live } }, ...rest]
          : shaped),
        ...highlightLines(trailHighlight),
      ],
    };
  }, [previewLines, focusLines, chains, trailHighlight, drag, editHandles]);
  const points: Points = useMemo(
    () => previewPoints ?? focusPoints(scene, t),
    [previewPoints, scene, t],
  );

  return (
    <View style={StyleSheet.absoluteFill}>
      <TourMap
        ref={mapRef}
        toursSourceRef={toursSourceRef}
        styleIndex={styleIndex}
        overlays={overlays}
        tours={features}
        focus={focusFeatures}
        lines={lines}
        points={points}
        areas={areas}
        dimTrails={mode === 'draw'}
        warmOverlays={layersOpen || mode === 'route' || mode === 'draw'}
        cursor={trackCursor}
        drawing={mode === 'draw'}
        padding={padding}
        initialCenter={SWITZERLAND_CENTER}
        initialZoom={SWITZERLAND_ZOOM}
        onPress={(lngLat, point) => void onPress(lngLat, point)}
        onRegionDidChange={(center, zoom, bounds) =>
          useMapStore.getState().setView(center, zoom, bounds)
        }
      >
        <TrackHandles />
        {/* The system's own dot with its accuracy, moving natively; it shows in every step. */}
        <MyLocationDot />
      </TourMap>
      {regionFrame ? (
        // The region being framed for offline use: fixed over the map, the map moves under it.
        <View pointerEvents="none" style={styles.regionFrame} />
      ) : null}
      {mode === 'route' || mode === 'draw' ? (
        // The overlays at hand while a tour is planned or drawn (track-drawing): one tap each.
        <SafeAreaView
          edges={['top', 'left', 'right']}
          style={styles.layers}
          pointerEvents="box-none"
          accessibilityRole="toolbar"
          accessibilityLabel={t('map.plan.overlays.label')}
        >
          {TRAIL_OVERLAYS.map((overlay) => (
            <GlassToggle
              key={overlay.id}
              label={t(overlay.labelKey as 'map.layers.overlays.hiking')}
              icon={overlay.icon as IconName}
              on={overlays.includes(overlay.id)}
              onPress={() => {
                void Haptics.selectionAsync();
                useMapStore.getState().toggleOverlay(overlay.id);
              }}
            />
          ))}
        </SafeAreaView>
      ) : null}
      {mode === 'browse' ? (
        <>
          <SafeAreaView
            edges={['bottom', 'left', 'right']}
            style={styles.chrome}
            pointerEvents="box-none"
          >
            <View style={styles.above} pointerEvents="box-none">
              {Platform.OS === 'web' ? null : (
                // The credit sits where Apple Maps puts "Legal": small, at the left edge, right
                // above the controls; a tap says what it covers (the web map has its own control).
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={t('map.a11y.creditHint')}
                  onPress={() => showAlert(t('map.credit.title'), t('map.credit.body'))}
                  style={styles.credit}
                >
                  <Text variant="caption" style={styles.creditText} maxFontSizeMultiplier={1.3}>
                    {MAP_CREDIT}
                  </Text>
                </Pressable>
              )}
              {/* Where Apple Maps keeps it: at the right edge, above the map button. */}
              <View style={styles.locate}>
                <GlassRoundToggle
                  label={t('map.location.label')}
                  // Said with the look: the map on the dot means the next press hides it.
                  value={t(`map.location.state.${centred ? 'centred' : myLocation}`)}
                  hint={t(
                    myLocation === 'off'
                      ? 'map.location.hint.show'
                      : myLocation === 'locating'
                        ? 'map.location.hint.cancel'
                        : centred
                          ? 'map.location.hint.hide'
                          : 'map.location.hint.centre',
                  )}
                  icon={myLocation === 'on' ? 'my_location' : 'location_searching'}
                  on={centred}
                  busy={myLocation === 'locating'}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    void pressMyLocation();
                  }}
                />
              </View>
            </View>
            <View style={styles.row} pointerEvents="box-none">
              <GlassCircleButton
                label={t('map.search.title')}
                hint={t('map.a11y.searchHint')}
                icon="search"
                onPress={() => router.push('/search')}
              />
              <GlassCapsule
                label={t('map.actionBar.myTours')}
                items={[
                  {
                    id: 'tours',
                    label: t('map.actionBar.myTours'),
                    hint: t('map.a11y.toursHint'),
                    icon: 'location_on',
                    onPress: () => router.push('/tours'),
                  },
                  {
                    id: 'add',
                    label: t('map.actionBar.addTourAriaLabel'),
                    hint: t('map.a11y.addHint'),
                    icon: 'add_location_alt',
                    iconOnly: true,
                    onPress: () => router.push('/plan'),
                  },
                ]}
              />
              <GlassCircleButton
                label={t('map.overlay.mapLayers')}
                hint={t('map.a11y.layersHint')}
                icon="layers"
                onPress={() => router.push('/map-layers')}
              />
            </View>
          </SafeAreaView>
          {children}
        </>
      ) : null}
    </View>
  );
}

/** Within a finger's reach of a line's point or leg dot (`TrackHandles`, 44 pt targets). */
function onHandle(lngLat: LngLat): boolean {
  const { editHandles, zoom } = useMapStore.getState();
  if (!editHandles) return false;
  const z = zoom ?? 13;
  const reach = 22 * metersPerPixel(lngLat[1], z);
  const spots = [
    ...editHandles.points.map((p) => p.at),
    ...editHandles.legs.flatMap((leg) => (leg.length > 1 ? [legHandle(leg, z)] : [])),
  ].filter((spot): spot is LngLat => spot !== null);
  return spots.some((spot) => haversineMeters(spot, lngLat) < reach);
}

/**
 * The box around these points; null without any. A loop, not `Math.min(...lngs)`: a recorded
 * track's tens of thousands of points are too many arguments for Hermes.
 */
function boxOf(points: LngLat[]): [LngLat, LngLat] | null {
  if (!points.length) return null;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}

/** A short tour framed no closer than about a kilometre across (the camera has no zoom cap). */
const MIN_SPAN = 0.01;
function widened([[west, south], [east, north]]: [LngLat, LngLat]): [LngLat, LngLat] {
  const dLng = Math.max(0, MIN_SPAN * 1.5 - (east - west)) / 2;
  const dLat = Math.max(0, MIN_SPAN - (north - south)) / 2;
  return [
    [west - dLng, south - dLat],
    [east + dLng, north + dLat],
  ];
}

/**
 * Whether the box lies in the part of the map the sheet leaves visible (`covered`: its share),
 * clear of the edges by a tenth, where a marker or its name would be cut.
 */
function inView([[west, south], [east, north]]: [LngLat, LngLat], covered: number): boolean {
  const shown = useMapStore.getState().bounds;
  if (!shown) return false;
  const [w, s, e, n] = boundsAboveSheet(shown, covered);
  const [dx, dy] = [(e - w) / 10, (n - s) / 10];
  return west >= w + dx && east <= e - dx && south >= s + dy && north <= n - dy;
}

/** The lookup sheet's routes: all faint while listed, the chosen one in full on a white casing. */
function highlightLines(highlight: MapState['trailHighlight']): Lines['features'] {
  if (!highlight) return [];
  const { trails, selectedId } = highlight;
  const shown = selectedId ? trails.filter((trail) => trail.id === selectedId) : trails;
  return shown.flatMap((trail) =>
    trail.lines.map((coordinates) => ({
      type: 'Feature' as const,
      geometry: { type: 'LineString' as const, coordinates },
      properties: selectedId
        ? { color: color.trailHighlight, width: 5, casing: true }
        : { color: color.trailHighlight, width: 4, opacity: 0.55 },
    })),
  );
}

/** Offline regions as outlined areas. */
function regionAreas(regions: Bounds[]): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  return {
    type: 'FeatureCollection',
    features: regions.map(([w, s, e, n]) => ({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [w, s],
            [e, s],
            [e, n],
            [w, n],
            [w, s],
          ],
        ],
      },
    })),
  };
}

const styles = StyleSheet.create({
  regionFrame: {
    position: 'absolute',
    top: `${REGION_FRAME.top * 100}%`,
    right: `${REGION_FRAME.right * 100}%`,
    bottom: `${REGION_FRAME.bottom * 100}%`,
    left: `${REGION_FRAME.left * 100}%`,
    borderWidth: 2,
    borderColor: color.primary,
    borderRadius: radius.sm,
    backgroundColor: color.areaFill,
  },
  chrome: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
  },
  // Top left, clear of the compass on the right.
  // The step's switches wrap rather than run off a phone's edge (three in German).
  layers: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
  },
  // Right above the controls: the credit at the left edge, my location at the right.
  above: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: space.md,
  },
  // A finger-sized target around a small line of text, flush with the search button's edge.
  credit: {
    minHeight: size.mapControl,
    justifyContent: 'flex-end',
  },
  locate: { marginLeft: 'auto' },
  creditText: {
    color: color.onSurface,
    textShadowColor: color.background,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 3,
  },
});
