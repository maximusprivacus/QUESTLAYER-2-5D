import type { Coordinates } from "../game/types";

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
