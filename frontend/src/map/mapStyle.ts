import type { StyleSpecification } from "maplibre-gl";

export type QuestLayerTheme = "dark" | "light";

const baseAttribution =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/">CARTO</a>';

export function getQuestLayerMapStyle(theme: QuestLayerTheme): StyleSpecification {
  const sourceId = theme === "light" ? "carto-light" : "carto-dark";
  const sourcePath = theme === "light" ? "light_all" : "dark_all";

  return {
    version: 8,
    sources: {
      [sourceId]: {
        type: "raster",
        tiles: [
          `https://a.basemaps.cartocdn.com/${sourcePath}/{z}/{x}/{y}.png`,
          `https://b.basemaps.cartocdn.com/${sourcePath}/{z}/{x}/{y}.png`,
          `https://c.basemaps.cartocdn.com/${sourcePath}/{z}/{x}/{y}.png`,
          `https://d.basemaps.cartocdn.com/${sourcePath}/{z}/{x}/{y}.png`
        ],
        tileSize: 256,
        attribution: baseAttribution
      }
    },
    layers: [
      {
        id: `${sourceId}-layer`,
        type: "raster",
        source: sourceId,
        minzoom: 0,
        maxzoom: 22
      }
    ]
  };
}
