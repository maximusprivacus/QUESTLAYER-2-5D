import type { Coordinates } from "../game/types";

type LngLat = [number, number];

/** Ray-casting point-in-polygon; ring is [longitude, latitude][] closed ring. */
export function pointInRing(lng: number, lat: number, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-14) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Parse first ring from GeoJSON polygon; returns [longitude, latitude][]. */
export function parsePolygonRing(polygonJson: unknown): LngLat[] | null {
  if (!polygonJson || typeof polygonJson !== "object") return null;
  const coords = (polygonJson as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coords) || !Array.isArray(coords[0])) return null;
  const first = coords[0] as unknown[];
  const ring = first
    .map((entry) => {
      if (!Array.isArray(entry) || entry.length < 2) return null;
      const lng = Number(entry[0]);
      const lat = Number(entry[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return [lng, lat] as LngLat;
    })
    .filter((e): e is LngLat => e !== null);
  return ring.length >= 3 ? ring : null;
}

export function distanceMeters(a: Coordinates, b: Coordinates) {
  const latitudeDelta = (b.latitude - a.latitude) * 111_320;
  const longitudeScale = Math.cos(((a.latitude + b.latitude) / 2) * (Math.PI / 180));
  const longitudeDelta = (b.longitude - a.longitude) * 111_320 * longitudeScale;

  return Math.hypot(latitudeDelta, longitudeDelta);
}

export function offsetCoordinates(
  start: Coordinates,
  eastMeters: number,
  northMeters: number
): Coordinates {
  return {
    latitude: start.latitude + northMeters / 111_320,
    longitude:
      start.longitude +
      eastMeters / (111_320 * Math.cos((start.latitude * Math.PI) / 180))
  };
}

export function metersOffsetFromCenter(center: Coordinates, point: Coordinates) {
  const east =
    (point.longitude - center.longitude) *
    111_320 *
    Math.cos((center.latitude * Math.PI) / 180);
  const north = (point.latitude - center.latitude) * 111_320;

  return {
    east,
    north
  };
}
