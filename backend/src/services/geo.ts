import type { Coordinates } from "../types/domain.js";

export function distanceBetween(a: Coordinates, b: Coordinates) {
  const latitudeDelta = (b.latitude - a.latitude) * 111_320;
  const longitudeScale = Math.cos(((a.latitude + b.latitude) / 2) * (Math.PI / 180));
  const longitudeDelta =
    (b.longitude - a.longitude) * 111_320 * longitudeScale;

  return Math.hypot(latitudeDelta, longitudeDelta);
}
