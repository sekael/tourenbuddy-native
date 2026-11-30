import type { ReactNode } from 'react';
import { View } from 'react-native';

// MapLibre's native views do not run under Jest: each export is a plain view around its children,
// so screens that hold a map render and their own controls stay testable.
const stub = (name: string) => {
  const Stub = ({
    children,
    testID,
    id,
  }: {
    children?: ReactNode;
    testID?: string;
    id?: string;
  }) => (
    <View testID={testID ?? (id ? `maplibre-${name}-${id}` : `maplibre-${name}`)}>{children}</View>
  );
  Stub.displayName = name;
  return Stub;
};

export const Map = stub('Map');
export const Camera = stub('Camera');
export const GeoJSONSource = stub('GeoJSONSource');
export const VectorSource = stub('VectorSource');
export const RasterSource = stub('RasterSource');
export const Images = stub('Images');
export const Layer = stub('Layer');
export const UserLocation = stub('UserLocation');

type Fix = { coords: { longitude: number; latitude: number }; timestamp: number };

/**
 * The device's position: access granted unless a test says otherwise (`requestPermissions`), fixes
 * sent by the test (`emit`) to whoever listens.
 */
export const LocationManager = {
  listeners: [] as ((fix: Fix) => void)[],
  requestPermissions: jest.fn(async () => true),
  addListener(listener: (fix: Fix) => void) {
    if (!this.listeners.includes(listener)) this.listeners.push(listener);
  },
  removeListener(listener: (fix: Fix) => void) {
    this.listeners = this.listeners.filter((l) => l !== listener);
  },
  emit(fix: Fix) {
    [...this.listeners].forEach((listener) => listener(fix));
  },
};
export const LogManager = { setLogLevel: () => {}, onLog: () => {} };
export const OfflineManager = {
  setTileCountLimit: () => {},
  setProgressEventThrottle: () => {},
  getPacks: async () => [],
  createPack: async () => {
    throw new Error('No offline packs under Jest');
  },
  deletePack: async () => {},
  addListener: async () => {},
};

/** A track handle: a view carrying its props, so tests can press and drag it. */
export const ViewAnnotation = ({
  id,
  children,
  ...props
}: {
  id: string;
  children?: ReactNode;
  [prop: string]: unknown;
}) => (
  <View testID={`annotation-${id}`} {...props}>
    {children}
  </View>
);
