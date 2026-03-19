import type { FeatureCollection, Point, Polygon, Position } from "geojson";
import maplibregl, {
  type ExpressionSpecification,
  type GeoJSONSource
} from "maplibre-gl";

import type { Coordinates } from "../../game/types";
import type { QuestMapExtension } from "../../map/extensions";
import type { QuestLayerTheme } from "../../map/mapStyle";
import type { GhostMapOverlayState, GhostMapPoi, GhostMapZoneOverlay } from "./models";

export const GHOST_MAP_EXTENSION_ID = "ghost-overlay";
export const GHOST_OVERLAY_LAYER_IDS = [
  "ghost-zones-fill",
  "ghost-zones-line",
  "ghost-poi-glow",
  "ghost-poi-dot",
  "ghost-poi-label"
] as const;

function metersOffsetToLngLat(base: Coordinates, eastMeters: number, northMeters: number) {
  const latitude = base.latitude + northMeters / 111_320;
  const longitude =
    base.longitude + eastMeters / (111_320 * Math.cos((base.latitude * Math.PI) / 180));

  return [longitude, latitude] as Position;
}

function buildRadiusPolygon(center: Coordinates, radiusMeters: number): Position[] {
  const segments = 32;
  const ring: Position[] = [];

  for (let index = 0; index <= segments; index += 1) {
    const angle = (Math.PI * 2 * index) / segments;
    ring.push(
      metersOffsetToLngLat(
        center,
        Math.cos(angle) * radiusMeters,
        Math.sin(angle) * radiusMeters
      )
    );
  }

  return ring;
}

function ghostZonesToGeoJson(zones: GhostMapZoneOverlay[]): FeatureCollection<Polygon> {
  return {
    type: "FeatureCollection",
    features: zones.map((zone) => ({
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [buildRadiusPolygon(zone.position, zone.radiusMeters)]
      },
      properties: {
        zoneId: zone.zoneId,
        label: zone.label,
        discovered: zone.discovered ? 1 : 0,
        active: zone.active ? 1 : 0,
        resonanceScore: zone.resonanceScore,
        accentHex: zone.accentHex,
        questCount: zone.questIds.length
      }
    }))
  };
}

function ghostPoisToGeoJson(
  pois: GhostMapPoi[],
  selectedPoiId: string | null
): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: pois.map((poi) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [poi.position.longitude, poi.position.latitude]
      },
      properties: {
        poiId: poi.poiId,
        label: poi.label,
        kind: poi.kind,
        zoneId: poi.zoneId ?? "",
        stateLabel: poi.stateLabel,
        discovered: poi.discovered ? 1 : 0,
        hidden: poi.hidden ? 1 : 0,
        selected: poi.poiId === selectedPoiId ? 1 : 0
      }
    }))
  };
}

function ghostPoiColorExpression(): ExpressionSpecification {
  return [
    "match",
    ["get", "kind"],
    "ritual",
    "#c084fc",
    "seasonal",
    "#f59e0b",
    "hidden",
    "#94a3b8",
    "lore",
    "#8b5cf6",
    "#d8b4fe"
  ];
}

function setGhostOverlayVisibility(map: maplibregl.Map, visible: boolean) {
  GHOST_OVERLAY_LAYER_IDS.forEach((layerId) => {
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
    }
  });
}

function updateGhostOverlaySources(
  map: maplibregl.Map,
  overlayState: GhostMapOverlayState | null | undefined
) {
  const safeOverlayState = overlayState ?? {
    zones: [],
    pois: [],
    selectedPoiId: null,
    selectedPoi: null
  };

  const zoneSource = map.getSource("ghost-zones") as GeoJSONSource | undefined;
  zoneSource?.setData(ghostZonesToGeoJson(safeOverlayState.zones));

  const poiSource = map.getSource("ghost-pois") as GeoJSONSource | undefined;
  poiSource?.setData(
    ghostPoisToGeoJson(safeOverlayState.pois, safeOverlayState.selectedPoiId)
  );
}

function ensureGhostOverlayLayers(
  map: maplibregl.Map,
  theme: QuestLayerTheme,
  overlayState: GhostMapOverlayState | null | undefined
) {
  if (!map.getSource("ghost-zones")) {
    map.addSource("ghost-zones", {
      type: "geojson",
      data: ghostZonesToGeoJson(overlayState?.zones ?? [])
    });
  }

  if (!map.getLayer("ghost-zones-fill")) {
    map.addLayer({
      id: "ghost-zones-fill",
      type: "fill",
      source: "ghost-zones",
      minzoom: 10.5,
      paint: {
        "fill-color": ["coalesce", ["get", "accentHex"], "#c084fc"] as ExpressionSpecification,
        "fill-opacity": [
          "case",
          ["==", ["get", "discovered"], 1],
          ["case", ["==", ["get", "active"], 1], 0.16, 0.1],
          0.05
        ] as ExpressionSpecification
      }
    });
  }

  if (!map.getLayer("ghost-zones-line")) {
    map.addLayer({
      id: "ghost-zones-line",
      type: "line",
      source: "ghost-zones",
      minzoom: 10.5,
      paint: {
        "line-color": ["coalesce", ["get", "accentHex"], "#c084fc"] as ExpressionSpecification,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10.5,
          1.2,
          14,
          2.2,
          17,
          3
        ],
        "line-opacity": ["case", ["==", ["get", "active"], 1], 0.7, 0.42] as ExpressionSpecification
      }
    });
  }

  if (!map.getSource("ghost-pois")) {
    map.addSource("ghost-pois", {
      type: "geojson",
      data: ghostPoisToGeoJson(overlayState?.pois ?? [], overlayState?.selectedPoiId ?? null)
    });
  }

  if (!map.getLayer("ghost-poi-glow")) {
    map.addLayer({
      id: "ghost-poi-glow",
      type: "circle",
      source: "ghost-pois",
      minzoom: 10.8,
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          11,
          8,
          15,
          14
        ],
        "circle-color": ghostPoiColorExpression(),
        "circle-opacity": [
          "case",
          ["==", ["get", "hidden"], 1],
          0.08,
          ["==", ["get", "selected"], 1],
          0.32,
          0.18
        ] as ExpressionSpecification,
        "circle-blur": 1
      }
    });
  }

  if (!map.getLayer("ghost-poi-dot")) {
    map.addLayer({
      id: "ghost-poi-dot",
      type: "circle",
      source: "ghost-pois",
      minzoom: 10.8,
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          11,
          3.4,
          15,
          6.4
        ],
        "circle-color": ghostPoiColorExpression(),
        "circle-stroke-color": [
          "case",
          ["==", ["get", "selected"], 1],
          "#ffffff",
          theme === "light" ? "#f8fafc" : "#0f172a"
        ] as ExpressionSpecification,
        "circle-stroke-width": [
          "case",
          ["==", ["get", "selected"], 1],
          2.2,
          1.2
        ] as ExpressionSpecification,
        "circle-opacity": [
          "case",
          ["==", ["get", "hidden"], 1],
          0.35,
          0.95
        ] as ExpressionSpecification
      }
    });
  }

  if (!map.getLayer("ghost-poi-label")) {
    map.addLayer({
      id: "ghost-poi-label",
      type: "symbol",
      source: "ghost-pois",
      minzoom: 13.2,
      layout: {
        "text-field": ["get", "label"],
        "text-size": 10,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-max-width": 10
      },
      paint: {
        "text-color": theme === "light" ? "#4c1d95" : "#f5d0fe",
        "text-halo-color": theme === "light" ? "#ffffff" : "#111827",
        "text-halo-width": 1.2,
        "text-opacity": [
          "case",
          ["==", ["get", "hidden"], 1],
          0.5,
          0.92
        ] as ExpressionSpecification
      }
    });
  }
}

export interface GhostMapExtensionInput {
  enabled: boolean;
  overlay: GhostMapOverlayState | null;
  onSelectPoi?: (poiId: string) => void;
}

export function createGhostMapExtension({
  enabled,
  overlay,
  onSelectPoi
}: GhostMapExtensionInput): QuestMapExtension {
  return {
    extensionId: GHOST_MAP_EXTENSION_ID,
    isEnabled: enabled,
    ensureLayers({ map, theme }) {
      if (!enabled) {
        updateGhostOverlaySources(map, null);
        setGhostOverlayVisibility(map, false);
        return;
      }

      ensureGhostOverlayLayers(map, theme, overlay);
      setGhostOverlayVisibility(map, true);
    },
    sync({ map, theme }) {
      if (!enabled) {
        updateGhostOverlaySources(map, null);
        setGhostOverlayVisibility(map, false);
        return;
      }

      ensureGhostOverlayLayers(map, theme, overlay);
      updateGhostOverlaySources(map, overlay);
      setGhostOverlayVisibility(map, true);
    },
    getInteractiveLayerIds() {
      return enabled ? ["ghost-poi-glow", "ghost-poi-dot"] : [];
    },
    handleClick({ map, event }) {
      if (!enabled) {
        return false;
      }

      const ghostPoiFeatures = map.queryRenderedFeatures(event.point, {
        layers: ["ghost-poi-dot", "ghost-poi-glow"]
      });
      const ghostPoiHit = ghostPoiFeatures.find((entry) =>
        ["ghost-poi-dot", "ghost-poi-glow"].includes(entry.layer?.id ?? "")
      ) as { properties?: { poiId?: unknown } } | undefined;
      const ghostPoiId = ghostPoiHit?.properties?.poiId;

      if (typeof ghostPoiId !== "string" || !onSelectPoi) {
        return false;
      }

      onSelectPoi(ghostPoiId);
      return true;
    }
  };
}
