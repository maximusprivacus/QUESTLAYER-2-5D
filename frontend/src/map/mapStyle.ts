import type { StyleSpecification } from "maplibre-gl";
import type maplibregl from "maplibre-gl";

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
      },
      terrainSource: {
        type: "raster-dem",
        url: "https://demotiles.maplibre.org/terrain-tiles/tiles.json",
        tileSize: 256
      },
      hillshadeSource: {
        type: "raster-dem",
        url: "https://demotiles.maplibre.org/terrain-tiles/tiles.json",
        tileSize: 256
      }
    },
    layers: [
      {
        id: `${sourceId}-layer`,
        type: "raster",
        source: sourceId,
        minzoom: 0,
        maxzoom: 22
      },
      {
        id: "hills",
        type: "hillshade",
        source: "hillshadeSource",
        layout: { visibility: "visible" },
        paint: {
          "hillshade-shadow-color": theme === "light" ? "#473B24" : "#0a0f1a",
          "hillshade-accent-color": theme === "light" ? "#f0ead6" : "#2a3a5c",
          "hillshade-exaggeration": 0.3
        }
      }
    ],
    terrain: {
      source: "terrainSource",
      exaggeration: 30
    }
  };
}

/**
 * Lazily add 3D buildings after the base style has loaded.
 */
export function addEnhanced3DLayers(map: maplibregl.Map, theme: QuestLayerTheme) {
  const light = theme === "light";

  setTimeout(() => {
    try {
      if (!map.getSource("openmaptiles")) {
        map.addSource("openmaptiles", {
          type: "vector",
          url: "https://tiles.openfreemap.org/planet"
        });
      }
      if (!map.getLayer("3d-buildings")) {
        map.addLayer({
          id: "3d-buildings",
          source: "openmaptiles",
          "source-layer": "building",
          type: "fill-extrusion",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": light ? "#d6d3cd" : "#1e2738",
            "fill-extrusion-height": [
              "interpolate", ["linear"], ["zoom"],
              14, 0,
              15.5, ["coalesce", ["get", "render_height"], 6]
            ],
            "fill-extrusion-base": [
              "case",
              [">=", ["zoom"], 15],
              ["coalesce", ["get", "render_min_height"], 0],
              0
            ],
            "fill-extrusion-opacity": light ? 0.78 : 0.7
          }
        });
      }
    } catch (e) {
      console.warn("[QuestLayer] 3D buildings unavailable:", e);
    }
  }, 500);
}
