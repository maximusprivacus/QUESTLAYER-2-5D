import type { FeatureCollection, Point } from "geojson";

/** Landmarks & points of interest — Plzeň center area (demo map context) */
export const PLZEN_POIS: FeatureCollection<Point> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Cathedral of St. Bartholomew", kind: "landmark" },
      geometry: { type: "Point", coordinates: [13.3779, 49.7474] }
    },
    {
      type: "Feature",
      properties: { name: "Great Synagogue", kind: "landmark" },
      geometry: { type: "Point", coordinates: [13.3881, 49.7486] }
    },
    {
      type: "Feature",
      properties: { name: "Techmania Science Center", kind: "poi" },
      geometry: { type: "Point", coordinates: [13.3542, 49.7328] }
    },
    {
      type: "Feature",
      properties: { name: "Pilsner Urquell Brewery", kind: "poi" },
      geometry: { type: "Point", coordinates: [13.3902, 49.7473] }
    },
    {
      type: "Feature",
      properties: { name: "Republic Square (nám. Republiky)", kind: "landmark" },
      geometry: { type: "Point", coordinates: [13.3776, 49.7475] }
    },
    {
      type: "Feature",
      properties: { name: "Lochotín Amphitheatre", kind: "poi" },
      geometry: { type: "Point", coordinates: [13.3645, 49.765] }
    },
    {
      type: "Feature",
      properties: { name: "Bolevec Lakes", kind: "nature" },
      geometry: { type: "Point", coordinates: [13.409, 49.781] }
    },
    {
      type: "Feature",
      properties: { name: "University of West Bohemia", kind: "poi" },
      geometry: { type: "Point", coordinates: [13.3715, 49.7238] }
    },
    {
      type: "Feature",
      properties: { name: "Štruncovy sady (park)", kind: "nature" },
      geometry: { type: "Point", coordinates: [13.3698, 49.7402] }
    },
    {
      type: "Feature",
      properties: { name: "DEPO2015 (creative hub)", kind: "poi" },
      geometry: { type: "Point", coordinates: [13.3955, 49.756] }
    },
    {
      type: "Feature",
      properties: { name: "Historic Underground", kind: "poi" },
      geometry: { type: "Point", coordinates: [13.3785, 49.7472] }
    },
    {
      type: "Feature",
      properties: { name: "Kaník lookout", kind: "nature" },
      geometry: { type: "Point", coordinates: [13.351, 49.738] }
    }
  ]
};
