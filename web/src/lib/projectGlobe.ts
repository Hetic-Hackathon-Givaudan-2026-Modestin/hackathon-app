export type GlobePoint = [number, number];

export const globeDestinations: Record<string, { longitude: number; latitude: number }> = {
  france: { longitude: 2, latitude: 47 },
  europe: { longitude: 16, latitude: 52 },
  'north-america': { longitude: -100, latitude: 40 },
  asia: { longitude: 105, latitude: 35 },
};

export function projectGlobePoint([longitude, latitude]: GlobePoint, center: number) {
  const lon = (longitude - center) * Math.PI / 180;
  const lat = latitude * Math.PI / 180;
  return {
    x: 80 + 64 * Math.cos(lat) * Math.sin(lon),
    y: 80 - 64 * Math.sin(lat),
    depth: Math.cos(lat) * Math.cos(lon),
  };
}
