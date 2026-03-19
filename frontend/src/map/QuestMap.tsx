import { useEffect, useRef, useState } from "react";
import maplibregl, { type ExpressionSpecification, type GeoJSONSource } from "maplibre-gl";
import type { Feature, FeatureCollection, Point, Polygon, Position } from "geojson";

import {
  DEFAULT_BEARING,
  DEFAULT_PITCH,
  DEFAULT_ZOOM,
  FOLLOW_PITCH,
  FOLLOW_ZOOM,
  PLZEN_CENTER,
  TOP_PITCH,
  TOP_ZOOM
} from "../game/constants";
import type {
  Coordinates,
  MapPlayerPresence,
  QuestSummary,
  ZoneGeometryRecord,
  ZoneSummary
} from "../game/types";
import { distanceMeters } from "../utils/geo";
import type { QuestMapExtension } from "./extensions";
import { addEnhanced3DLayers, getQuestLayerMapStyle, type QuestLayerTheme } from "./mapStyle";
import { PLZEN_POIS } from "./plzenPois";
import { ZoneThreeLayer } from "./ZoneThreeLayer";

function createQuestIconImage() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) {
    return null;
  }

  const gradient = context.createLinearGradient(10, 8, 54, 56);
  gradient.addColorStop(0, "#72bfff");
  gradient.addColorStop(1, "#48d2bd");

  context.clearRect(0, 0, size, size);
  context.beginPath();
  const points = [
    [32, 6],
    [40, 21],
    [57, 23],
    [45, 35],
    [48, 55],
    [32, 46],
    [16, 55],
    [19, 35],
    [7, 23],
    [24, 21]
  ] as const;
  points.forEach(([x, y], index) => {
    if (index === 0) {
      context.moveTo(x, y);
      return;
    }
    context.lineTo(x, y);
  });
  context.closePath();
  context.fillStyle = gradient;
  context.shadowColor = "rgba(72, 210, 189, 0.45)";
  context.shadowBlur = 12;
  context.fill();
  context.shadowBlur = 0;
  context.lineWidth = 2.4;
  context.strokeStyle = "rgba(255,255,255,0.88)";
  context.stroke();

  return context.getImageData(0, 0, size, size);
}

function zonesToGeoJson(zones: ZoneSummary[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: zones.map((zone) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [zone.longitude, zone.latitude]
      },
      properties: {
        zoneId: zone.zoneId,
        status: zone.status ?? "available",
        hasMoneyQuest: zone.quests.some((quest) => quest.questCategory === "money"),
        sizeTier: zone.sizeTier ?? "M",
        dropPct: zone.dropRatePct ?? 50
      }
    }))
  };
}

function zoneTierColorExpression(): ExpressionSpecification {
  return [
    "match",
    ["get", "sizeTier"],
    "S",
    "#2dd4bf",
    "M",
    "#60a5fa",
    "L",
    "#f59e0b",
    "XL",
    "#f472b6",
    "#60a5fa"
  ];
}

function zoneRewardSignalExpression(): ExpressionSpecification {
  return [
    "*",
    ["/", ["coalesce", ["get", "dropPct"], 50], 100],
    [
      "match",
      ["get", "sizeTier"],
      "S",
      1,
      "M",
      0.84,
      "L",
      0.68,
      "XL",
      0.52,
      0.84
    ]
  ];
}

function zoneFillOpacityExpression(
  theme: QuestLayerTheme,
  selected = false
): ExpressionSpecification {
  const min = theme === "light" ? (selected ? 0.18 : 0.08) : selected ? 0.16 : 0.1;
  const max = theme === "light" ? (selected ? 0.42 : 0.28) : selected ? 0.36 : 0.24;
  return [
    "interpolate",
    ["linear"],
    zoneRewardSignalExpression(),
    0,
    min,
    1,
    max
  ];
}

function questPinsToGeoJson(
  zones: ZoneSummary[],
  standaloneQuests: QuestSummary[] = []
): FeatureCollection<Point> {
  const features: Feature<Point>[] = [];
  const seen = new Set<string>();
  for (const zone of zones) {
    for (const quest of zone.quests) {
      const lat = quest.locationLatitude ?? zone.latitude;
      const lng = quest.locationLongitude ?? zone.longitude;
      seen.add(quest.questId);
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lng, lat] },
        properties: {
          questId: quest.questId,
          zoneId: zone.zoneId
        }
      });
    }
  }
  for (const quest of standaloneQuests) {
    if (
      quest.locationLatitude == null ||
      quest.locationLongitude == null ||
      seen.has(quest.questId)
    ) {
      continue;
    }
    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [quest.locationLongitude, quest.locationLatitude]
      },
      properties: {
        questId: quest.questId,
        zoneId: quest.zoneId
      }
    });
  }
  return { type: "FeatureCollection", features };
}

function nearbyPlayersToGeoJson(players: MapPlayerPresence[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: players.map((player) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [player.longitude, player.latitude]
      },
      properties: {
        playerId: player.playerId,
        walletAddress: player.walletAddress ?? "",
        nickname: player.nickname,
        avatarImageUrl: player.avatarImageUrl ?? "",
        heading: player.heading,
        pulse: player.pulse
      }
    }))
  };
}

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PLAYER_REACH_RADIUS_METERS = 60;

function metersOffsetToLngLat(base: Coordinates, eastMeters: number, northMeters: number) {
  const latitude = base.latitude + northMeters / 111_320;
  const longitude =
    base.longitude + eastMeters / (111_320 * Math.cos((base.latitude * Math.PI) / 180));

  return [longitude, latitude] as Position;
}

function buildPlayerReachCircle(center: Coordinates): Feature<Polygon> {
  const segments = 32;
  const ring: Position[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const angle = (Math.PI * 2 * i) / segments;
    const east = Math.cos(angle) * PLAYER_REACH_RADIUS_METERS;
    const north = Math.sin(angle) * PLAYER_REACH_RADIUS_METERS;
    ring.push(metersOffsetToLngLat(center, east, north));
  }
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [ring]
    }
  };
}

function chaikinSmooth(ring: Position[], iterations: number): Position[] {
  let pts = ring.slice(0, -1);
  for (let iter = 0; iter < iterations; iter++) {
    const next: Position[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      next.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25] as Position,
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75] as Position
      );
    }
    pts = next;
  }
  pts.push(pts[0]);
  return pts;
}

function generateZoneRing(
  center: Coordinates,
  radiusMeters: number,
  seed: number
): Position[] {
  const rng = mulberry32(seed + 17);
  const segmentCount = 18;
  const ring: Position[] = [];

  for (let i = 0; i < segmentCount; i++) {
    const a = (2 * Math.PI * i) / segmentCount;
    const r = radiusMeters * (0.80 + rng() * 0.40);
    ring.push(
      metersOffsetToLngLat(center, Math.cos(a) * r, Math.sin(a) * r)
    );
  }

  ring.push(ring[0]);
  return chaikinSmooth(ring, 3);
}

function extractBackendRing(geometry: ZoneGeometryRecord | undefined): Position[] | null {
  if (!geometry || geometry.geometryKind !== "polygon" || !geometry.polygonJson) return null;

  const pj = geometry.polygonJson as Record<string, unknown>;
  if (typeof pj !== "object" || !("coordinates" in pj)) return null;

  const coords = (pj as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coords) || !Array.isArray(coords[0])) return null;

  const raw: unknown[] = coords[0];
  if (raw.length < 3) return null;

  const ring: Position[] = [];
  for (const pt of raw) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    ring.push([lng, lat] as Position);
  }
  if (ring.length < 3) return null;

  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
    ring.push(ring[0]);
  }
  return ring;
}

type ZoneRingMap = Map<string, number[][]>;

function buildZonePolygonCollection(
  zones: ZoneSummary[],
  geometries: ZoneGeometryRecord[],
  selectedZoneId: string | null,
  ringMapOut?: ZoneRingMap
): FeatureCollection<Polygon> {
  const geoMap = new Map(geometries.map((g) => [g.zoneId, g]));

  const features: Feature<Polygon>[] = [];
  for (const zone of zones) {
    const geo = geoMap.get(zone.zoneId);
    const backendRing = extractBackendRing(geo);
    const ring = backendRing
      ? chaikinSmooth(backendRing, 2)
      : generateZoneRing(
          { latitude: zone.latitude, longitude: zone.longitude },
          zone.radius,
          geo?.shapeSeed ?? zone.shapeSeed ?? 0
        );

    ringMapOut?.set(zone.zoneId, ring);

    features.push({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [ring] },
      properties: {
        zoneId: zone.zoneId,
        status: zone.status ?? "available",
        selected: zone.zoneId === selectedZoneId ? 1 : 0,
        sizeTier: zone.sizeTier ?? "M",
        dropPct: zone.dropRatePct ?? 50,
        zoneKind: zone.zoneKind ?? "standard",
        hasMoneyQuest: zone.quests.some((q) => q.questCategory === "money") ? 1 : 0
      }
    });
  }

  return { type: "FeatureCollection", features };
}

function headingBetween(from: Coordinates, to: Coordinates) {
  const deltaLongitude = to.longitude - from.longitude;
  const deltaLatitude = to.latitude - from.latitude;
  const radians = Math.atan2(deltaLongitude, deltaLatitude);

  return ((radians * 180) / Math.PI + 360) % 360;
}

function blendBearing(current: number, target: number, factor: number) {
  const delta = ((((target - current) % 360) + 540) % 360) - 180;
  return current + delta * factor;
}

function normalizeBearing(bearing: number) {
  return ((bearing % 360) + 360) % 360;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function projectFallbackPoint(zone: ZoneSummary, playerPosition: Coordinates) {
  const metersPerLatitude = 111_320;
  const metersPerLongitude =
    Math.cos((playerPosition.latitude * Math.PI) / 180) * metersPerLatitude;
  const east = (zone.longitude - playerPosition.longitude) * metersPerLongitude;
  const north = (zone.latitude - playerPosition.latitude) * metersPerLatitude;
  const maxRange = 2_200;

  return {
    left: clamp(50 + (east / maxRange) * 42, 7, 93),
    top: clamp(50 - (north / maxRange) * 42, 7, 93)
  };
}

function applyPlayerMarkerAppearance(
  node: HTMLDivElement,
  layerId: string,
  avatarUrl?: string | null
) {
  const markerMode = layerId === "ghost" ? "ghost" : "core";
  node.className = `quest-player-marker quest-player-marker-${markerMode}`;

  if (markerMode === "ghost" && avatarUrl) {
    node.style.backgroundImage = `url("${avatarUrl}")`;
    node.style.backgroundSize = "cover";
    node.style.backgroundPosition = "center";
  } else {
    node.style.backgroundImage = "";
    node.style.backgroundSize = "";
    node.style.backgroundPosition = "";
  }
}

export function QuestMap({
  zones,
  standaloneQuests = [],
  zoneGeometries,
  nearbyPlayers,
  extensions = [],
  selectedZoneId,
  playerPosition,
  cameraMode,
  theme,
  playerLayerId,
  playerAvatarUrl,
  onPlayerMove,
  onSelectZone,
  onSelectNearbyPlayer,
  onSelectQuestPin,
  createMapPickMode,
  onCreateMapPick,
  onResetView,
  resetViewTrigger,
  onCameraBearingChange
}: {
  zones: ZoneSummary[];
  standaloneQuests?: QuestSummary[];
  zoneGeometries: ZoneGeometryRecord[];
  nearbyPlayers: MapPlayerPresence[];
  extensions?: QuestMapExtension[];
  selectedZoneId: string | null;
  playerPosition: Coordinates;
  cameraMode: "follow" | "top";
  theme: QuestLayerTheme;
  playerLayerId: string;
  playerAvatarUrl?: string | null;
  onPlayerMove: (position: Coordinates) => void;
  onSelectZone: (zoneId: string) => void;
  onSelectNearbyPlayer?: (playerId: string) => void;
  onSelectQuestPin?: (questId: string, zoneId: string) => void;
  createMapPickMode?: boolean;
  onCreateMapPick?: (position: Coordinates) => void;
  onResetView?: () => void;
  resetViewTrigger?: number;
  onCameraBearingChange?: (bearing: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerNodeRef = useRef<HTMLDivElement | null>(null);
  const playerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const threeLayerRef = useRef<ZoneThreeLayer | null>(null);
  const selectedZoneIdRef = useRef<string | null>(selectedZoneId);
  const zonesRef = useRef<ZoneSummary[]>(zones);
  const standaloneQuestsRef = useRef<QuestSummary[]>(standaloneQuests);
  const zoneGeometriesRef = useRef<ZoneGeometryRecord[]>(zoneGeometries);
  const nearbyPlayersRef = useRef<MapPlayerPresence[]>(nearbyPlayers);
  const extensionsRef = useRef<QuestMapExtension[]>(extensions);
  const onPlayerMoveRef = useRef(onPlayerMove);
  const onSelectZoneRef = useRef(onSelectZone);
  const onSelectNearbyPlayerRef = useRef(onSelectNearbyPlayer);
  const onSelectQuestPinRef = useRef(onSelectQuestPin);
  const createMapPickModeRef = useRef(Boolean(createMapPickMode));
  const onCreateMapPickRef = useRef(onCreateMapPick);
  const onCameraBearingChangeRef = useRef(onCameraBearingChange);
  const lastPlayerPositionRef = useRef<Coordinates | null>(playerPosition);
  const lastCameraSyncRef = useRef<{
    timestamp: number;
    position: Coordinates;
    bearing: number;
  } | null>(null);
  const smoothBearingRef = useRef<number | null>(null);
  const themeRef = useRef<QuestLayerTheme>(theme);
  const playerLayerIdRef = useRef(playerLayerId);
  const playerAvatarUrlRef = useRef(playerAvatarUrl);
  const previousCameraModeRef = useRef<"follow" | "top">(cameraMode);
  const prevThemeRef = useRef<QuestLayerTheme>(theme);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [bearing, setBearing] = useState(0);

  const syncExtensions = (map: maplibregl.Map) => {
    extensionsRef.current.forEach((extension) => {
      extension.ensureLayers({ map, theme: themeRef.current });
      extension.sync({ map, theme: themeRef.current });
    });
  };

  const getExtensionInteractiveLayerIds = () =>
    extensionsRef.current
      .filter((extension) => extension.isEnabled)
      .flatMap((extension) => extension.getInteractiveLayerIds());

  useEffect(() => {
    selectedZoneIdRef.current = selectedZoneId;
  }, [selectedZoneId]);

  useEffect(() => {
    zonesRef.current = zones;
  }, [zones]);

  useEffect(() => {
    standaloneQuestsRef.current = standaloneQuests;
  }, [standaloneQuests]);

  useEffect(() => {
    zoneGeometriesRef.current = zoneGeometries;
  }, [zoneGeometries]);

  useEffect(() => {
    nearbyPlayersRef.current = nearbyPlayers;
  }, [nearbyPlayers]);

  useEffect(() => {
    extensionsRef.current = extensions;
  }, [extensions]);

  useEffect(() => {
    onPlayerMoveRef.current = onPlayerMove;
  }, [onPlayerMove]);

  useEffect(() => {
    onSelectZoneRef.current = onSelectZone;
  }, [onSelectZone]);

  useEffect(() => {
    onSelectNearbyPlayerRef.current = onSelectNearbyPlayer;
  }, [onSelectNearbyPlayer]);

  useEffect(() => {
    onCameraBearingChangeRef.current = onCameraBearingChange;
  }, [onCameraBearingChange]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    playerLayerIdRef.current = playerLayerId;
    playerAvatarUrlRef.current = playerAvatarUrl;
    if (markerNodeRef.current) {
      applyPlayerMarkerAppearance(markerNodeRef.current, playerLayerId, playerAvatarUrl);
    }
  }, [playerAvatarUrl, playerLayerId]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current || fallbackMode) {
      return;
    }

    const configureMapStyle = (map: maplibregl.Map) => {
      const emptyFc: FeatureCollection<Polygon> = { type: "FeatureCollection", features: [] };
      const light = themeRef.current === "light";
      const initRingMap: ZoneRingMap = new Map();

      if (!map.getSource("zone-polygons")) {
        map.addSource("zone-polygons", { type: "geojson", data: emptyFc });
      }

      const src = map.getSource("zone-polygons") as GeoJSONSource | undefined;
      if (src) {
        src.setData(
          buildZonePolygonCollection(
            zonesRef.current,
            zoneGeometriesRef.current,
            selectedZoneIdRef.current,
            initRingMap
          )
        );
      }

      if (!map.getSource("player-reach")) {
        map.addSource("player-reach", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] }
        });
      }

      if (!map.getLayer("zone-polygons-fill")) {
        map.addLayer({
          id: "zone-polygons-fill",
          type: "fill",
          source: "zone-polygons",
          paint: {
            "fill-color": zoneTierColorExpression(),
            "fill-opacity": [
              "case",
              ["==", ["get", "selected"], 1],
              light ? 0.34 : 0.28,
              light ? 0.22 : 0.18
            ] as ExpressionSpecification
          }
        });
      }

      if (!map.getLayer("zone-polygons-line")) {
        map.addLayer({
          id: "zone-polygons-line",
          type: "line",
          source: "zone-polygons",
          paint: {
            "line-color": [
              "case",
              ["==", ["get", "selected"], 1],
              light ? "#082f49" : "#f8fafc",
              ["==", ["get", "status"], "inside"],
              light ? "#0f766e" : "#34d399",
              ["==", ["get", "status"], "nearby"],
              light ? "#0284c7" : "#38bdf8",
              ["==", ["get", "status"], "completed"],
              light ? "#059669" : "#6ee7b7",
              ["==", ["get", "hasMoneyQuest"], 1],
              light ? "#b8860b" : "#fbbf24",
              [
                "match",
                ["get", "sizeTier"],
                "S", light ? "#1a9e8f" : "#1f997e",
                "M", light ? "#3b7dd8" : "#4080c0",
                "L", light ? "#c67f09" : "#d4920a",
                "XL", light ? "#d14d95" : "#c04888",
                light ? "#3b7dd8" : "#4080c0"
              ]
            ] as ExpressionSpecification,
            "line-width": [
              "case",
              ["==", ["get", "selected"], 1],
              3.4,
              2
            ] as ExpressionSpecification,
            "line-opacity": [
              "case",
              ["==", ["get", "selected"], 1],
              0.96,
              light ? 0.7 : 0.55
            ] as ExpressionSpecification
          }
        });
      }

      if (!map.getLayer("player-reach-fill")) {
        map.addLayer({
          id: "player-reach-fill",
          type: "fill",
          source: "player-reach",
          paint: {
            "fill-color": light ? "#0f766e" : "#38bdf8",
            "fill-opacity": light ? 0.08 : 0.1,
            "fill-outline-color": light ? "#0f766e" : "#38bdf8"
          }
        });
      }

      if (!map.getSource("poi-landmarks")) {
        map.addSource("poi-landmarks", {
          type: "geojson",
          data: PLZEN_POIS
        });
      }

      if (!map.getLayer("poi-landmarks-glow")) {
        map.addLayer({
          id: "poi-landmarks-glow",
          type: "circle",
          source: "poi-landmarks",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 6, 14, 12, 17, 16],
            "circle-color": themeRef.current === "light" ? "#f59e0b" : "#fbbf24",
            "circle-opacity": 0.18,
            "circle-blur": 1
          }
        });
      }

      if (!map.getLayer("poi-landmarks")) {
        map.addLayer({
          id: "poi-landmarks",
          type: "circle",
          source: "poi-landmarks",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 5.5, 17, 7],
            "circle-color": themeRef.current === "light" ? "#d97706" : "#fbbf24",
            "circle-opacity": 0.92,
            "circle-stroke-width": 1.2,
            "circle-stroke-color": themeRef.current === "light" ? "#fffbeb" : "#292524"
          }
        });
      }

      if (!map.getLayer("poi-landmarks-label")) {
        map.addLayer({
          id: "poi-landmarks-label",
          type: "symbol",
          source: "poi-landmarks",
          minzoom: 13.5,
          layout: {
            "text-field": ["get", "name"],
            "text-size": 9,
            "text-offset": [0, 1.15],
            "text-anchor": "top",
            "text-max-width": 12
          },
          paint: {
            "text-color": themeRef.current === "light" ? "#78350f" : "#fde68a",
            "text-halo-color": themeRef.current === "light" ? "#fffbeb" : "#1c1917",
            "text-halo-width": 1.2
          }
        });
      }

      if (!map.getSource("quest-pins")) {
        map.addSource("quest-pins", {
          type: "geojson",
          data: questPinsToGeoJson(zonesRef.current, standaloneQuestsRef.current)
        });
      }

      if (!map.getLayer("quest-pin-dots")) {
        map.addLayer({
          id: "quest-pin-dots",
          type: "circle",
          source: "quest-pins",
          maxzoom: 13,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 13, 5.5],
            "circle-color": "#a78bfa",
            "circle-stroke-width": 1.2,
            "circle-stroke-color": "rgba(255,255,255,0.92)",
            "circle-opacity": 0.92
          }
        });
      }

      if (!map.getSource("zone-points")) {
        map.addSource("zone-points", {
          type: "geojson",
          data: zonesToGeoJson(zonesRef.current),
          cluster: true,
          clusterMaxZoom: 12,
          clusterRadius: 48
        });
      }

      if (!map.getLayer("zone-clusters")) {
        map.addLayer({
          id: "zone-clusters",
          type: "circle",
          source: "zone-points",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": themeRef.current === "light" ? "#0f766e" : "#38bdf8",
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["get", "point_count"],
              2,
              16,
              12,
              21,
              40,
              28,
              120,
              35
            ],
            "circle-opacity": themeRef.current === "light" ? 0.86 : 0.72,
            "circle-stroke-color": themeRef.current === "light" ? "#f8fffe" : "#dff8ff",
            "circle-stroke-width": 1.2
          }
        });
      }

      if (!map.getLayer("zone-cluster-count")) {
        map.addLayer({
          id: "zone-cluster-count",
          type: "symbol",
          source: "zone-points",
          filter: ["has", "point_count"],
          layout: {
            "text-field": "{point_count_abbreviated}",
            "text-size": 12,
            "text-font": ["Open Sans Bold"]
          },
          paint: {
            "text-color": themeRef.current === "light" ? "#06241f" : "#031a22"
          }
        });
      }

      if (!map.getLayer("zone-points")) {
        map.addLayer({
          id: "zone-hit-area",
          type: "circle",
          source: "zone-points",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              9,
              18,
              13,
              26,
              16,
              34
            ],
            "circle-color": "#000000",
            "circle-opacity": 0.001
          }
        });
        /* zone-hit-area stays at all zooms for click handling */

        map.addLayer({
          id: "zone-points",
          type: "circle",
          source: "zone-points",
          filter: ["!", ["has", "point_count"]],
          maxzoom: 13,
          paint: {
            "circle-radius": [
              "case",
              ["==", ["get", "selected"], 1],
              ["interpolate", ["linear"], ["zoom"], 10, 5.5, 13, 10],
              ["interpolate", ["linear"], ["zoom"], 10, 4, 13, 8]
            ] as ExpressionSpecification,
            "circle-color": zoneTierColorExpression(),
            "circle-stroke-color": [
              "case",
              ["==", ["get", "selected"], 1],
              themeRef.current === "light" ? "#082f49" : "#ffffff",
              themeRef.current === "light" ? "#073642" : "#f7fbff"
            ] as ExpressionSpecification,
            "circle-stroke-width": [
              "case",
              ["==", ["get", "selected"], 1],
              2,
              1.2
            ] as ExpressionSpecification,
            "circle-opacity": [
              "interpolate",
              ["linear"],
              zoneRewardSignalExpression(),
              0,
              themeRef.current === "light" ? 0.72 : 0.64,
              1,
              themeRef.current === "light" ? 0.95 : 0.86
            ]
          }
        });
      }

      if (!map.hasImage("quest-icon")) {
        const questIcon = createQuestIconImage();
        if (questIcon) {
          map.addImage("quest-icon", questIcon);
        }
      }

      if (map.hasImage("quest-icon") && !map.getLayer("quest-icons")) {
        map.addLayer({
          id: "quest-icons",
          type: "symbol",
          source: "zone-points",
          filter: ["!", ["has", "point_count"]],
          maxzoom: 13,
          layout: {
            "icon-image": "quest-icon",
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              10,
              0.2,
              13,
              0.28
            ],
            "icon-allow-overlap": true
          }
        });
      }

      syncExtensions(map);

      if (!map.getSource("nearby-players")) {
        map.addSource("nearby-players", {
          type: "geojson",
          data: nearbyPlayersToGeoJson(nearbyPlayersRef.current)
        });
      }

      if (!map.getLayer("nearby-player-glow")) {
        map.addLayer({
          id: "nearby-player-glow",
          type: "circle",
          source: "nearby-players",
          maxzoom: 13,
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
            "circle-color": themeRef.current === "light" ? "#0ea5a1" : "#7dd3fc",
            "circle-opacity": [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "pulse"], 0.5],
              0,
              0.1,
              1,
              0.26
            ]
          }
        });
      }

      if (!map.getLayer("nearby-player-dot")) {
        map.addLayer({
          id: "nearby-player-dot",
          type: "circle",
          source: "nearby-players",
          maxzoom: 13,
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              11,
              2.6,
              15,
              4.8
            ],
            "circle-color": themeRef.current === "light" ? "#155e75" : "#eefaff",
            "circle-stroke-color": themeRef.current === "light" ? "#f5fffe" : "#38bdf8",
            "circle-stroke-width": 1.1,
            "circle-opacity": themeRef.current === "light" ? 0.92 : 0.86
          }
        });
      }

      addEnhanced3DLayers(map, themeRef.current);

      const layer = new ZoneThreeLayer(
        zonesRef.current,
        lastPlayerPositionRef.current ?? PLZEN_CENTER,
        nearbyPlayersRef.current
      );
      layer.setData(
        zonesRef.current,
        standaloneQuestsRef.current,
        lastPlayerPositionRef.current ?? PLZEN_CENTER,
        nearbyPlayersRef.current,
        initRingMap
      );
      threeLayerRef.current = layer;
      if (!map.getLayer(layer.id)) {
        map.addLayer(layer);
      }
    };

    let map: maplibregl.Map;

    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: getQuestLayerMapStyle(themeRef.current),
        center: [PLZEN_CENTER.longitude, PLZEN_CENTER.latitude],
        zoom: DEFAULT_ZOOM,
        pitch: DEFAULT_PITCH,
        bearing: DEFAULT_BEARING,
        maxPitch: 60,
        canvasContextAttributes: { antialias: true }
      });
    } catch (error) {
      console.info("QuestMap fallback enabled because WebGL could not initialize.", error);
      setFallbackMode(true);
      return;
    }

    const markerNode = document.createElement("div");
    applyPlayerMarkerAppearance(
      markerNode,
      playerLayerIdRef.current,
      playerAvatarUrlRef.current
    );
    markerNodeRef.current = markerNode;
    playerMarkerRef.current = new maplibregl.Marker({
      element: markerNode,
      draggable: true
    })
      .setLngLat([playerPosition.longitude, playerPosition.latitude])
      .addTo(map);

    playerMarkerRef.current.on("dragend", () => {
      const nextPosition = playerMarkerRef.current?.getLngLat();
      if (!nextPosition) {
        return;
      }

      onPlayerMoveRef.current({
        latitude: nextPosition.lat,
        longitude: nextPosition.lng
      });
    });

    map.on("style.load", () => {
      configureMapStyle(map);
    });

    map.on("click", (event) => {
      if (createMapPickModeRef.current && onCreateMapPickRef.current) {
        onCreateMapPickRef.current({
          latitude: event.lngLat.lat,
          longitude: event.lngLat.lng
        });
        return;
      }

      const pinFeatures = map.queryRenderedFeatures(event.point, { layers: ["quest-pin-dots"] });
      const pinHit = pinFeatures[0] as Feature<Point> | undefined;
      const qid = pinHit?.properties?.questId;
      const zid = pinHit?.properties?.zoneId;
      if (typeof qid === "string" && typeof zid === "string" && onSelectQuestPinRef.current) {
        onSelectQuestPinRef.current(qid, zid);
        return;
      }

      const playerFeatures = map.queryRenderedFeatures(event.point, {
        layers: ["nearby-player-glow", "nearby-player-dot"]
      });
      const playerHit = playerFeatures.find((entry) =>
        ["nearby-player-glow", "nearby-player-dot"].includes(entry.layer?.id ?? "")
      ) as Feature<Point> | undefined;
      const playerId = playerHit?.properties?.playerId;
      if (typeof playerId === "string" && onSelectNearbyPlayerRef.current) {
        onSelectNearbyPlayerRef.current(playerId);
        return;
      }

      for (const extension of extensionsRef.current) {
        if (extension.isEnabled && extension.handleClick?.({ map, event, theme: themeRef.current })) {
          return;
        }
      }

      const interactiveLayers = [
        "nearby-player-glow",
        "nearby-player-dot",
        "zone-clusters",
        "zone-cluster-count",
        "zone-polygons-fill",
        "zone-polygons-line",
        "zone-hit-area",
        "zone-points",
        "quest-icons"
      ];
      interactiveLayers.unshift(...getExtensionInteractiveLayerIds());
      const features = map.queryRenderedFeatures(event.point, {
        layers: interactiveLayers
      });
      const clusterFeature = features.find(
        (entry) =>
          entry.layer?.id === "zone-clusters" || entry.layer?.id === "zone-cluster-count"
      ) as Feature<Point> | undefined;
      const clusterIdValue = clusterFeature?.properties?.cluster_id;
      const clusterId = Number(clusterIdValue);

      if (clusterFeature && Number.isFinite(clusterId)) {
        const source = map.getSource("zone-points") as
          | (GeoJSONSource & {
              getClusterExpansionZoom?: (
                clusterId: number,
                callback: (error: Error | null, zoom: number) => void
              ) => void;
            })
          | undefined;
        const clusterCoordinates = clusterFeature.geometry.coordinates;
        source?.getClusterExpansionZoom?.(clusterId, (error, zoom) => {
          if (error) {
            return;
          }
          map.easeTo({
            center: clusterCoordinates as [number, number],
            zoom: Math.min(zoom, 16),
            duration: 420,
            essential: true
          });
        });
        return;
      }

      const feature = features.find((entry) =>
          [
            "zone-polygons-fill",
            "zone-polygons-line",
            "zone-hit-area",
            "zone-points",
            "quest-icons"
          ].includes(entry.layer?.id ?? "")
        ) as Feature<Point> | undefined;

      const zoneId = feature?.properties?.zoneId;
      if (typeof zoneId === "string") {
        onSelectZoneRef.current(zoneId);
        return;
      }

      const clickedPosition = {
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng
      };
      const nearestPlayer = nearbyPlayersRef.current
        .map((player) => ({
          player,
          distance: distanceMeters(clickedPosition, {
            latitude: player.latitude,
            longitude: player.longitude
          })
        }))
        .sort((left, right) => left.distance - right.distance)[0];
      if (nearestPlayer && nearestPlayer.distance < 80 && onSelectNearbyPlayerRef.current) {
        onSelectNearbyPlayerRef.current(nearestPlayer.player.playerId);
        return;
      }

      const nearest = zonesRef.current
        .map((zone) => ({
          zone,
          distance: distanceMeters(clickedPosition, {
            latitude: zone.latitude,
            longitude: zone.longitude
          })
        }))
        .sort((left, right) => left.distance - right.distance)[0];

      if (nearest && nearest.distance < 400) {
        onSelectZoneRef.current(nearest.zone.zoneId);
      }
    });

    map.on("mousemove", (event) => {
      const interactiveLayers = [
        "nearby-player-glow",
        "nearby-player-dot",
        "zone-clusters",
        "zone-cluster-count",
        "zone-polygons-fill",
        "zone-polygons-line",
        "zone-hit-area",
        "zone-points",
        "quest-icons"
      ];
      interactiveLayers.unshift(...getExtensionInteractiveLayerIds());
      const feature = map
        .queryRenderedFeatures(event.point, {
          layers: interactiveLayers
        })
        .find(Boolean);
      map.getCanvas().style.cursor = feature ? "pointer" : "";
    });

    const updateBearing = () => setBearing(map.getBearing());
    map.on("rotate", updateBearing);
    map.on("moveend", updateBearing);
    setBearing(map.getBearing());

    mapRef.current = map;

    return () => {
      map.off("rotate", updateBearing);
      map.off("moveend", updateBearing);
      markerNodeRef.current = null;
      playerMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [fallbackMode]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (prevThemeRef.current === theme) {
      return;
    }
    prevThemeRef.current = theme;

    map.setStyle(getQuestLayerMapStyle(theme), {
      diff: false
    });
  }, [theme]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    playerMarkerRef.current?.setLngLat([playerPosition.longitude, playerPosition.latitude]);
    const markerEl = playerMarkerRef.current?.getElement?.();
    if (markerEl) {
      (markerEl as HTMLElement).style.visibility = cameraMode === "follow" ? "hidden" : "visible";
    }
    const map = mapRef.current;
    if (!map || cameraMode !== "follow") {
      lastPlayerPositionRef.current = playerPosition;
      return;
    }

    const previousPosition = lastPlayerPositionRef.current;
    const movedDistance = previousPosition ? distanceMeters(previousPosition, playerPosition) : 0;

    if (smoothBearingRef.current == null) {
      smoothBearingRef.current = normalizeBearing(map.getBearing());
    }

    if (previousPosition && movedDistance > 0.3) {
      const targetBearing = headingBetween(previousPosition, playerPosition);
      smoothBearingRef.current = blendBearing(smoothBearingRef.current, targetBearing, 0.05);
    }

    map.easeTo({
      center: [playerPosition.longitude, playerPosition.latitude],
      bearing: smoothBearingRef.current,
      pitch: FOLLOW_PITCH,
      zoom: Math.max(map.getZoom(), FOLLOW_ZOOM),
      duration: 100,
      easing: (t: number) => t
    });
    map.setPadding({ top: 0, left: 0, right: 0, bottom: 220 });

    threeLayerRef.current?.updatePlayerPosition(playerPosition);

    onCameraBearingChangeRef.current?.(smoothBearingRef.current);

    lastCameraSyncRef.current = {
      timestamp: performance.now(),
      position: playerPosition,
      bearing: smoothBearingRef.current
    };

    lastPlayerPositionRef.current = playerPosition;
  }, [cameraMode, playerPosition.latitude, playerPosition.longitude]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    if (previousCameraModeRef.current === cameraMode) {
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }

    previousCameraModeRef.current = cameraMode;

    if (cameraMode === "top") {
      map.easeTo({
        center: [playerPosition.longitude, playerPosition.latitude],
        zoom: TOP_ZOOM,
        bearing: 0,
        pitch: TOP_PITCH,
        duration: 400,
        essential: true
      });
      lastCameraSyncRef.current = null;
      smoothBearingRef.current = null;
    } else {
      const syncState = lastCameraSyncRef.current;
      const bearing = syncState?.bearing ?? DEFAULT_BEARING;
      const currentZoom = map.getZoom();
      smoothBearingRef.current = bearing;
      map.easeTo({
        center: [playerPosition.longitude, playerPosition.latitude],
        zoom: currentZoom,
        bearing,
        pitch: FOLLOW_PITCH,
        duration: 400,
        essential: true
      });
      lastCameraSyncRef.current = {
        timestamp: performance.now(),
        position: playerPosition,
        bearing
      };
    }
    lastPlayerPositionRef.current = playerPosition;
  }, [cameraMode, playerPosition.latitude, playerPosition.longitude]);

  useEffect(() => {
    if (fallbackMode || resetViewTrigger == null || resetViewTrigger < 1) {
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (cameraMode === "top") {
      map.easeTo({
        center: [playerPosition.longitude, playerPosition.latitude],
        zoom: TOP_ZOOM,
        bearing: 0,
        pitch: TOP_PITCH,
        duration: 400,
        essential: true
      });
      lastCameraSyncRef.current = null;
      smoothBearingRef.current = null;
    } else {
      const syncState = lastCameraSyncRef.current;
      const bearing = syncState?.bearing ?? DEFAULT_BEARING;
      smoothBearingRef.current = bearing;
      map.easeTo({
        center: [playerPosition.longitude, playerPosition.latitude],
        zoom: FOLLOW_ZOOM,
        bearing,
        pitch: FOLLOW_PITCH,
        duration: 400,
        essential: true
      });
      lastCameraSyncRef.current = {
        timestamp: performance.now(),
        position: playerPosition,
        bearing
      };
    }
    lastPlayerPositionRef.current = playerPosition;
  }, [cameraMode, playerPosition.latitude, playerPosition.longitude, resetViewTrigger]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }

    const ringMap: ZoneRingMap = new Map();
    const polygonGj = buildZonePolygonCollection(zones, zoneGeometries, selectedZoneIdRef.current, ringMap);
    let polygonSource = map.getSource("zone-polygons") as GeoJSONSource | undefined;
    if (!polygonSource) {
      try {
        map.addSource("zone-polygons", { type: "geojson", data: polygonGj });
        polygonSource = map.getSource("zone-polygons") as GeoJSONSource | undefined;
      } catch (_) { /* source may exist from style.load race */ }
    }
    polygonSource?.setData(polygonGj);

    const source = map.getSource("zone-points") as GeoJSONSource | undefined;
    source?.setData(zonesToGeoJson(zones));
    const pinSource = map.getSource("quest-pins") as GeoJSONSource | undefined;
    pinSource?.setData(questPinsToGeoJson(zones, standaloneQuests));
    const playersSource = map.getSource("nearby-players") as GeoJSONSource | undefined;
    playersSource?.setData(nearbyPlayersToGeoJson(nearbyPlayers));
    const threeLayer = threeLayerRef.current;
    if (threeLayer) {
      if (typeof threeLayer.setData === "function") {
        threeLayer.setData(zones, standaloneQuests, playerPosition, nearbyPlayers, ringMap);
      } else {
        threeLayer.setZones(zones, playerPosition);
      }
    }
  }, [
    nearbyPlayers,
    playerPosition.latitude,
    playerPosition.longitude,
    selectedZoneId,
    standaloneQuests,
    zoneGeometries,
    zones
  ]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!map.isStyleLoaded()) {
      return;
    }

    syncExtensions(map);
  }, [extensions, fallbackMode]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }

    const reachSource = map.getSource("player-reach") as GeoJSONSource | undefined;
    if (reachSource) {
      reachSource.setData({
        type: "FeatureCollection",
        features: [buildPlayerReachCircle(playerPosition)]
      });
    }
  }, [playerPosition.latitude, playerPosition.longitude, theme]);

  useEffect(() => {
    if (fallbackMode) {
      return;
    }

    if (!selectedZoneId || cameraMode !== "top") {
      return;
    }

    const zone = zones.find((entry) => entry.zoneId === selectedZoneId);
    if (!zone || !mapRef.current) {
      return;
    }

    mapRef.current.flyTo({
      center: [zone.longitude, zone.latitude],
      zoom: Math.max(TOP_ZOOM, 14.4),
      pitch: TOP_PITCH,
      bearing: 0,
      essential: true,
      duration: 1400
    });
  }, [cameraMode, selectedZoneId, zones]);

  if (fallbackMode) {
    const fallbackZones = zones
      .map((zone) => ({
        zone,
        distance: distanceMeters(playerPosition, {
          latitude: zone.latitude,
          longitude: zone.longitude
        })
      }))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 18);

    return (
      <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(circle_at_top,rgba(59,202,178,0.22),transparent_28%),linear-gradient(180deg,rgba(4,18,27,0.16),rgba(4,18,27,0.48))]">
        <div className="absolute inset-[8%] rounded-[32px] border border-white/10 bg-black/10 backdrop-blur-[2px]" />
        <div className="absolute left-4 top-4 rounded-[16px] border border-white/10 bg-[color:var(--quest-surface)] px-3 py-2 text-[11px] uppercase tracking-[0.22em] text-[color:var(--quest-muted)]">
          Radar fallback
        </div>

        {[18, 34, 50, 66].map((size) => (
          <div
            key={size}
            className="absolute left-1/2 top-1/2 rounded-full border border-white/10"
            style={{
              width: `${size}%`,
              height: `${size}%`,
              transform: "translate(-50%, -50%)"
            }}
          />
        ))}

        <div className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/90 bg-[radial-gradient(circle_at_30%_30%,#ffffff,#66d7cd_48%,rgba(102,215,205,0.18)_74%)] shadow-[0_0_0_14px_rgba(58,185,198,0.14)]" />

        {fallbackZones.map(({ zone }) => {
          const point = projectFallbackPoint(zone, playerPosition);

          return (
            <button
              key={zone.zoneId}
              type="button"
              onClick={() => onSelectZone(zone.zoneId)}
              className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 shadow-[0_0_0_8px_rgba(56,189,166,0.08)]"
              style={{
                left: `${point.left}%`,
                top: `${point.top}%`,
                background:
                  zone.zoneId === selectedZoneId
                    ? "linear-gradient(135deg, rgba(59,202,178,1), rgba(119,185,255,0.95))"
                    : zone.status === "inside"
                      ? "#3bcab2"
                      : zone.status === "nearby"
                        ? "#77b9ff"
                        : zone.status === "completed"
                          ? "#8fe4c8"
                          : "#ff7585"
              }}
              aria-label={`Open ${zone.name}`}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="absolute inset-0" />
      {onResetView != null && (
        <button
          type="button"
          onClick={onResetView}
          className="absolute bottom-3 right-3 flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[color:var(--quest-border)] bg-[color:var(--quest-surface)]/95 shadow-lg backdrop-blur-sm transition hover:bg-[color:var(--quest-panel-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--quest-accent)]"
          aria-label="Recenter on my position"
          title="Recenter on my position"
        >
          <span
            className="inline-block h-5 w-5 shrink-0"
            style={{ transform: `rotate(${-bearing}deg)` }}
            aria-hidden
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-full w-full text-[color:var(--quest-text)]"
            >
              <path d="M21 3L3 10.53v.98l6.84 2.65L12.48 21h.98L21 3Z" />
            </svg>
          </span>
        </button>
      )}
    </div>
  );
}
