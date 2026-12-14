export type TrailOverlayId = 'slope' | 'hiking' | 'ski';

/** The layer panels' overlay sections, in this order, after the base maps (owner, 2026-12-14). */
export const OVERLAY_GROUPS = ['routes', 'terrain'] as const;
export type OverlayGroup = (typeof OVERLAY_GROUPS)[number];

/** A Swisstopo WMTS layer drawn over the base map: a trail network, or the slope classes. */
export interface TrailOverlay {
  id: TrailOverlayId;
  /** Its section in the layer panels: a route network or a reading of the terrain. */
  group: OverlayGroup;
  /** GeoAdmin layer id, used for WMTS tiles and the identify API. */
  layerBodId: string;
  /** Highest WMTS zoom level; MapLibre overzooms beyond it. */
  maxzoom: number;
  labelKey: string;
  thumbnail: string;
  /** BaseIcon name on the panel tile, so the overlay reads without decoding map colors. */
  icon: string;
  /** Chip background behind the icon, in the overlay's map color (default: the panel blue). */
  iconColor?: string;
  /** Map opacity while on (default 1): the slope tiles are opaque and would hide the map. */
  opacity?: number;
  /** Whether a map tap looks up features of this overlay. */
  identifiable: boolean;
}

/** Array order is draw order (later = on top). */
export const TRAIL_OVERLAYS: TrailOverlay[] = [
  {
    // Swisstopo's slope classes over 30° (SLF classes, as White Risk shows them; #87): under the
    // trails, so the lines stay on top of the area.
    id: 'slope',
    group: 'terrain',
    layerBodId: 'ch.swisstopo.hangneigung-ueber_30',
    maxzoom: 17,
    labelKey: 'map.layers.overlays.slope',
    thumbnail: '/map-layers/slope.png',
    icon: 'slope',
    iconColor: 'var(--amber-700)',
    // At 0.6 it buried the classic map's contours and names, and 40–45° read as the red hiking
    // trails; 0.45 keeps the classes apart, near map.geo.admin's 0.4 (design D2).
    opacity: 0.45,
    identifiable: false,
  },
  {
    id: 'hiking',
    group: 'routes',
    layerBodId: 'ch.swisstopo.swisstlm3d-wanderwege',
    maxzoom: 18,
    labelKey: 'map.layers.overlays.hiking',
    thumbnail: '/map-layers/hiking.png',
    icon: 'hiking',
    iconColor: 'var(--red-600)',
    identifiable: false,
  },
  {
    id: 'ski',
    group: 'routes',
    layerBodId: 'ch.swisstopo-karto.skitouren',
    maxzoom: 17,
    labelKey: 'map.layers.overlays.ski',
    thumbnail: '/map-layers/ski.png',
    icon: 'downhill_skiing',
    identifiable: true,
  },
];

/**
 * The slope overlay's classes in its tiles' colours (Swisstopo's legend): `to` null = and steeper.
 * Data, not theme: they must match the tiles.
 */
export const SLOPE_CLASSES: { from: number; to: number | null; color: string }[] = [
  { from: 30, to: 35, color: '#f2e50a' },
  { from: 35, to: 40, color: '#f46f24' },
  { from: 40, to: 45, color: '#de055b' },
  { from: 45, to: 50, color: '#c889bb' },
  { from: 50, to: null, color: '#4b4b4b' },
];

export function wmtsTileUrl(layerBodId: string): string {
  return `https://wmts.geo.admin.ch/1.0.0/${layerBodId}/default/current/3857/{z}/{x}/{y}.png`;
}

/**
 * Self-hosted ski-route dataset (TileJSON): vector tiles to mark and hit-test routes, plus one
 * full-geometry file per route. Published by `.github/workflows/ski-route-data.yml`; see
 * docs/ski-route-hosting.md.
 */
export const SKI_ROUTES_TILEJSON = 'https://tourenbuddy-data.pages.dev/ski-routes.json';
