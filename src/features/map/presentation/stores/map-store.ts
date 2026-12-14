import { create } from 'zustand';

import { getCached, putCached } from '@/core/offline/entity-cache';
import { TRAIL_OVERLAYS, type TrailOverlayId } from '@/features/map/data/trail-overlays';
import type { LngLat, Trail } from '@/features/map/domain/entities/trail';
import type { TourType } from '@/features/tours/data/models/tour-type';
import type { TourLegs } from '@/features/tours/domain/legs';
import type { TrackCursor } from '@/features/map/domain/profile-cursor';

import { BASE_STYLES } from '../map-styles';

/**
 * The map's state, ported from the PWA's map store: base map and overlays (kept on the device), the
 * selection, what the open form previews, and the mode the live map is in (D4): browsing, the
 * route step or a point pick (`plan` sheet), drawing a track (`draw` sheet), or a region for
 * offline maps.
 */
export type MapMode = 'browse' | 'route' | 'pick' | 'draw' | 'region';

/** Ski routes found by one tap, nearest first; `selectedId` null = the list. */
export type TrailCard = { candidates: Trail[]; more: number; selectedId: string | null };

/** One stage of the tour being created, as the map draws it. */
export type DraftStage = {
  goal: { lng: number; lat: number } | null;
  startPoint: { lng: number; lat: number } | null;
  endPoint: { lng: number; lat: number } | null;
  tourTypes: TourType[];
  legs: TourLegs | null;
  track: LngLat[] | null;
  active?: boolean;
  label?: string;
};

/** Where to put the camera next: the map component consumes it once. */
export type CameraRequest =
  { kind: 'fly'; center: LngLat; zoom?: number } | { kind: 'fit'; bounds: [LngLat, LngLat] };

/** A point of the line, or the dot halfway along one of its legs. */
export type HandleTarget = { point: number } | { leg: number };

/**
 * A line being planned or drawn, as handles on the map (track-drawing "Shape the line"): its points,
 * and a handle halfway along each leg to pull a new point out of. A tap selects one (`pick`); the
 * selected one drags, or the next map tap moves the point there or sends the leg through there. The
 * sheet's delete button takes a selected point out.
 */
export type EditHandles = {
  points: { at: LngLat; kind: 'start' | 'goal' | 'end' | 'via' }[];
  legs: LngLat[][];
  /** Only the points up to this one and the legs between them take a finger (a round trip's way back follows the way up). */
  upTo?: number;
  move: (index: number, to: LngLat) => void;
  pull: (leg: number, at: LngLat) => void;
  pick: (target: HandleTarget) => void;
  picked: HandleTarget | null;
};

export type MapState = {
  mode: MapMode;
  styleIndex: number;
  overlays: TrailOverlayId[];
  selectedTourId: string | null;
  selectedOutingKey: string | null;
  previewGoal: { lng: number; lat: number } | null;
  previewTourTypes: TourType[] | null;
  previewStart: { lng: number; lat: number } | null;
  previewEnd: { lng: number; lat: number } | null;
  previewTrack: LngLat[] | null;
  previewStages: DraftStage[];
  trailCard: TrailCard | null;
  /** The routes the open lookup sheet shows, the chosen one highlighted (null: sheet closed). */
  trailHighlight: { trails: Trail[]; selectedId: string | null } | null;
  /** Tours sharing one spot, from a stack tap: the stack list sheet shows them. */
  stack: string[] | null;
  /**
   * The tours a narrowed tour list shows, while it is open (#351): only those keep their markers.
   * Null: the list is closed, or nothing narrows it.
   */
  listedTourIds: ReadonlySet<string> | null;
  /** A stage tapped on the map inside its open outing: the outing's page opens it (D15). */
  segmentRequest: { id: string; at: number } | null;
  /** The planned or drawn line's handles while the route or draw step runs. */
  editHandles: EditHandles | null;
  /**
   * A handle under the finger and where it is now: the map runs the line straight through it
   * until the step publishes its next handles (the move routed, or kept where it failed).
   */
  drag: { handles: EditHandles; target: HandleTarget; at: LngLat } | null;
  camera: CameraRequest | null;
  /**
   * A step's map flew to a searched place: the step's own framing waits, so the place stays in
   * the middle, until the next tap on the map (tour-creation-flow "A searched place centres the map").
   */
  cameraHeld: boolean;
  /** The map's visible centre, kept for picks that start "here" and for offline regions. */
  center: LngLat | null;
  zoom: number | null;
  bounds: [number, number, number, number] | null;
  /** Sheets showing the saved offline regions on the map (a count: one opens as another closes). */
  regionsShown: number;
  /** A region is being framed for download: the frame shows over the map. */
  regionFrame: boolean;
  /** The layers sheet is open: the overlays are a tap away (`tourMapLayers`' `warm`). */
  layersOpen: boolean;
  /** The place a finger on the open tour's elevation profile points at, on its track. */
  trackCursor: TrackCursor | null;
  /** Height the open sheet covers at the bottom, so the camera frames tours above it. */
  bottomInset: number;
  /** While a step runs (route, pick, draw, region), map taps go to it instead of the tours. */
  tapHandler: ((lngLat: LngLat) => void) | null;
  /** A step's own lines and points (legs, a drawn track, its stops); null = the open tour's. */
  /**
   * The user's own position on the map (user-location): off, being found, or shown. Session only,
   * never stored: the app starts without it.
   */
  myLocation: 'off' | 'locating' | 'on';
  /** Its latest fix while shown, to fly back to; never stored or sent. */
  myPosition: LngLat | null;
  /** How far off that fix may be, in metres (0: unknown). */
  myAccuracy: number;
  previewLines: GeoJSON.FeatureCollection<
    GeoJSON.LineString,
    { color: string; width?: number; dashed?: boolean; casing?: boolean }
  > | null;
  previewPoints: GeoJSON.FeatureCollection<
    GeoJSON.Point,
    { kind: 'start' | 'end' | 'preview'; color?: string; label?: string }
  > | null;

  setMode: (mode: MapMode) => void;
  setStyleIndex: (index: number) => void;
  toggleOverlay: (id: TrailOverlayId) => void;
  /** The base map and overlays the device last showed (map-screen mount). */
  restoreLayers: () => Promise<void>;
  selectTour: (id: string | null) => void;
  selectOuting: (key: string | null) => void;
  setPreview: (
    preview: Partial<
      Pick<
        MapState,
        | 'previewGoal'
        | 'previewTourTypes'
        | 'previewStart'
        | 'previewEnd'
        | 'previewTrack'
        | 'previewStages'
      >
    >,
  ) => void;
  clearPreview: () => void;
  showTrails: (candidates: Trail[], more: number) => void;
  selectTrail: (id: string | null) => void;
  showStack: (ids: string[] | null) => void;
  setListedTourIds: (ids: ReadonlySet<string> | null) => void;
  requestSegment: (id: string) => void;
  requestCamera: (request: CameraRequest) => void;
  consumeCamera: () => CameraRequest | null;
  /** `bounds`: west, south, east, north of what the map shows. */
  setView: (center: LngLat, zoom: number, bounds?: [number, number, number, number]) => void;
  setBottomInset: (height: number) => void;
  /** Enters a step: its tap handler and what it draws; `endStep` returns to browsing. */
  beginStep: (mode: Exclude<MapMode, 'browse'>, tapHandler: (lngLat: LngLat) => void) => void;
  endStep: () => void;
};

const OVERLAYS_KEY = 'map-overlays:device';
/** The base map is kept too (owner, 2026-12-14). */
const STYLE_KEY = 'map-style:device';

const noPreview = {
  previewGoal: null,
  previewTourTypes: null,
  previewStart: null,
  previewEnd: null,
  previewTrack: null,
  previewStages: [],
};

export const useMapStore = create<MapState>()((set, get) => ({
  mode: 'browse',
  styleIndex: 0,
  overlays: [],
  selectedTourId: null,
  selectedOutingKey: null,
  ...noPreview,
  trailCard: null,
  trailHighlight: null,
  editHandles: null,
  drag: null,
  stack: null,
  listedTourIds: null,
  segmentRequest: null,
  camera: null,
  cameraHeld: false,
  center: null,
  zoom: null,
  bounds: null,
  regionsShown: 0,
  regionFrame: false,
  layersOpen: false,
  trackCursor: null,
  bottomInset: 0,
  tapHandler: null,
  previewLines: null,
  previewPoints: null,
  myLocation: 'off',
  myPosition: null,
  myAccuracy: 0,

  setMode: (mode) => set({ mode }),
  setStyleIndex: (styleIndex) => {
    set({ styleIndex });
    void putCached(STYLE_KEY, styleIndex).catch(() => {});
  },

  toggleOverlay: (id) => {
    const next = new Set(get().overlays);
    if (!next.delete(id)) next.add(id);
    // Kept in draw order, whatever order they were switched on.
    const overlays = TRAIL_OVERLAYS.map((o) => o.id).filter((i) => next.has(i));
    set({ overlays });
    void putCached(OVERLAYS_KEY, overlays).catch(() => {});
  },

  restoreLayers: async () => {
    const [stored, style] = await Promise.all([
      getCached<string[]>(OVERLAYS_KEY).catch(() => undefined),
      getCached<number>(STYLE_KEY).catch(() => undefined),
    ]);
    // Unknown ids (an older build's) are dropped, never the whole choice.
    if (Array.isArray(stored)) {
      set({ overlays: TRAIL_OVERLAYS.map((o) => o.id).filter((id) => stored.includes(id)) });
    }
    // A base map this build doesn't have keeps the default.
    if (typeof style === 'number' && Number.isInteger(style) && style >= 0) {
      if (style < BASE_STYLES.length) set({ styleIndex: style });
    }
  },

  selectTour: (selectedTourId) =>
    set(selectedTourId ? { selectedTourId, selectedOutingKey: null } : { selectedTourId }),
  selectOuting: (selectedOutingKey) =>
    set(selectedOutingKey ? { selectedOutingKey, selectedTourId: null } : { selectedOutingKey }),
  setPreview: (preview) => set(preview),
  clearPreview: () => set(noPreview),

  showTrails: (candidates, more) =>
    set({
      trailCard: {
        candidates,
        more,
        selectedId: candidates.length === 1 ? candidates[0]!.id : null,
      },
    }),
  selectTrail: (id) => {
    const card = get().trailCard;
    if (card) set({ trailCard: { ...card, selectedId: id } });
  },
  showStack: (stack) => set({ stack }),
  setListedTourIds: (listedTourIds) => set({ listedTourIds }),
  requestSegment: (id) => set({ segmentRequest: { id, at: Date.now() } }),

  requestCamera: (camera) => set({ camera }),
  consumeCamera: () => {
    const { camera } = get();
    if (camera) set({ camera: null });
    return camera;
  },
  setView: (center, zoom, bounds) => set({ center, zoom, bounds: bounds ?? null }),
  setBottomInset: (bottomInset) => set({ bottomInset }),
  beginStep: (mode, tapHandler) => set({ mode, tapHandler, cameraHeld: false }),
  endStep: () =>
    set({
      mode: 'browse',
      tapHandler: null,
      cameraHeld: false,
      previewLines: null,
      previewPoints: null,
      editHandles: null,
      drag: null,
      ...noPreview,
    }),
}));
