import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Pool } from "pg";

const CITY_CENTER = {
  latitude: 49.7475,
  longitude: 13.3776
};

const MAX_RADIUS_METERS = 10_000;
const TOTAL_CORE_ZONES = 200;
const TOTAL_GHOST_ZONES = 24;
const GRID_CELL_SIZE_METERS = 10;

export type ConfirmationType = "AUTO" | "QUESTION" | "SCAN_QR" | "PHOTO";
type LootTier = "low" | "medium" | "high";

export interface SeedUser {
  wallet_address: string;
  nickname: string;
  xp: number;
  reputation_score: number;
  messages_public_key: string;
  bio?: string;
  badges?: string[];
}

export interface SeedLayer {
  layer_id: string;
  name: string;
  description: string;
  typography_family: string;
  primary_hex: string;
  accent_hex: string;
  map_tone: string;
  zone_style_hint: string;
  quest_style_hint: string;
  avatar_image_urls: string[];
  reward_image_urls: string[];
}

export type SizeTier = "S" | "M" | "L" | "XL";
export type ZoneKindSeed = "standard" | "event" | "staker_gate";

export interface SeedZone {
  zone_id: string;
  layer_id: string;
  place_id?: string | null;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  radius: number;
  size_tier: SizeTier;
  drop_rate_pct: number;
  min_stake_usd: number;
  zone_kind: ZoneKindSeed;
  loot_score: number;
  loot_tier: LootTier;
  loot_table: string[];
  shape_seed: number;
  is_temporary: boolean;
  active_from: string | null;
  active_until: string | null;
  event_tag: string | null;
  district: string;
}

export interface SeedZoneGeometry {
  geometry_id: string;
  zone_id: string;
  geometry_kind: "rounded_seed" | "polygon";
  shape_seed: number;
  polygon_json: Record<string, unknown>;
}

export interface SeedGridCell {
  grid_cell_id: string;
  layer_id: string;
  grid_x: number;
  grid_y: number;
  center_latitude: number;
  center_longitude: number;
  size_meters: number;
  cell_code: string;
  generated_name: string;
}

export interface SeedQuest {
  quest_id: string;
  layer_id: string;
  zone_id: string;
  creator_wallet_address: string | null;
  title: string;
  description: string;
  xp_reward: number;
  required_confirmation: ConfirmationType;
  validation_payload: Record<string, unknown>;
  quest_category: "standard" | "money";
  reward_usd_tier0: number;
  reward_usd_tier10: number;
  reward_usd_tier100: number;
  is_default: boolean;
  image_url: string | null;
  location_latitude?: number;
  location_longitude?: number;
  location_radius_meters?: number;
}

export interface SeedPlace {
  place_id: string;
  place_key: string;
  slug: string;
  name: string;
  place_kind: "poi" | "landmark" | "venue" | "district_anchor" | "synthetic_anchor";
  latitude: number;
  longitude: number;
  locality_label: string | null;
  region_label: string | null;
  description: string | null;
  display_geometry_geojson: Record<string, unknown> | null;
  followable_enabled: boolean;
  followable_slug: string | null;
  sync_origin: string | null;
  external_refs_json: Record<string, unknown> | null;
  cover_image_url: string | null;
  activity_summary_json: Record<string, unknown> | null;
  is_enabled: boolean;
}

export interface SeedEncounterTemplate {
  template_id: string;
  template_key: string;
  layer_id: string | null;
  source_binding_type: "zone_kind_loot_tier";
  source_zone_kind: ZoneKindSeed;
  source_loot_tier: LootTier;
  encounter_kind: "monster" | "anomaly" | "guardian";
  difficulty_label: "easy" | "medium" | "hard";
  prompt_defaults: Record<string, unknown>;
  reward_defaults: Record<string, unknown>;
  cooldown_defaults: Record<string, unknown>;
  spawn_ttl_sec: number;
  engagement_radius_ratio: number;
  engagement_radius_min_m: number;
  engagement_radius_max_m: number;
  is_enabled: boolean;
}

export interface SeedData {
  users: SeedUser[];
  layers: SeedLayer[];
  places: SeedPlace[];
  zones: SeedZone[];
  zoneGeometries: SeedZoneGeometry[];
  gridCells: SeedGridCell[];
  quests: SeedQuest[];
  encounterTemplates: SeedEncounterTemplate[];
}

const DISTRICTS = [
  "Republic Square",
  "Great Synagogue",
  "Techmania",
  "Lochotin",
  "Bory",
  "Doubravka",
  "Bolevec",
  "Skvrnany",
  "Roudna",
  "Slovany",
  "Radbuza",
  "Mze",
  "University Axis",
  "Historic Core",
  "Depot Edge",
  "Bolevak Shore",
  "Lochotin Park",
  "Riverside Loop",
  "Cathedral Quarter",
  "Tram Gate"
];

const LANDMARKS = [
  "statue",
  "bridge",
  "courtyard",
  "fountain",
  "tram stop",
  "riverbank",
  "lookout",
  "garden",
  "museum edge",
  "brewery lane",
  "memorial",
  "tower sightline",
  "market passage",
  "park ridge",
  "stone arch",
  "signal node",
  "canal path",
  "tree ring",
  "historic plaque",
  "workshop gate"
];

const LOOT_ITEMS = [
  "tram ticket",
  "river glass",
  "forged token",
  "amber shard",
  "brewery stamp",
  "clockwork pin",
  "signal coil",
  "cathedral ribbon",
  "steel petal",
  "night map"
];

const GHOST_LOOT_ITEMS = [
  "aether shard",
  "portal ember",
  "spectral gear",
  "gotchi rune",
  "neon relic",
  "echo capsule",
  "pixel sigil",
  "phantom token"
];

const GRID_WORD_A = [
  "amber",
  "arc",
  "beacon",
  "bloom",
  "bronze",
  "cipher",
  "crystal",
  "dawn",
  "drift",
  "echo",
  "ember",
  "forest",
  "frost",
  "glow",
  "harbor",
  "jade",
  "lumen",
  "meadow",
  "mist",
  "nova",
  "onyx",
  "pulse",
  "river",
  "signal",
  "summit",
  "teal"
];

const GRID_WORD_B = [
  "anchor",
  "avenue",
  "bridge",
  "canyon",
  "channel",
  "circuit",
  "crossing",
  "delta",
  "forge",
  "garden",
  "gate",
  "grove",
  "harbor",
  "haven",
  "market",
  "path",
  "ridge",
  "ring",
  "route",
  "spine",
  "station",
  "stone",
  "stream",
  "tower",
  "valley",
  "yard"
];

const GRID_WORD_C = [
  "alpha",
  "bravo",
  "charlie",
  "delta",
  "ember",
  "flux",
  "gamma",
  "helix",
  "ion",
  "juno",
  "kappa",
  "lima",
  "matrix",
  "nova",
  "omega",
  "prime",
  "quantum",
  "radar",
  "sigma",
  "terra",
  "ultra",
  "vector",
  "whisper",
  "xenon",
  "yotta",
  "zenith"
];

export const DEMO_USERS: SeedUser[] = [
  {
    wallet_address: "0x5f9c57c2cb7f1d72b3d0aa23f35f0d5dbf012001",
    nickname: "Lena Drift",
    xp: 24,
    reputation_score: 9,
    messages_public_key: "PUB-QUEST-LENA"
  },
  {
    wallet_address: "0x7a1e2c3b4d5f60718293a4b5c6d7e8f901234002",
    nickname: "Marek Relay",
    xp: 18,
    reputation_score: 7,
    messages_public_key: "PUB-QUEST-MAREK"
  },
  {
    wallet_address: "0x9db3ea4c2f1638507ab9cd81e234567890abc003",
    nickname: "Vera Beacon",
    xp: 32,
    reputation_score: 11,
    messages_public_key: "PUB-QUEST-VERA"
  }
];

export const BASE_LAYERS: SeedLayer[] = [
  {
    layer_id: "core",
    name: "CoreLayer",
    description: "Default QuestLayer world with city exploration quests.",
    typography_family: "Manrope",
    primary_hex: "#168A4C",
    accent_hex: "#34B86B",
    map_tone: "light",
    zone_style_hint: "natural-geofence",
    quest_style_hint: "exploration",
    avatar_image_urls: [
      "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=256&q=80",
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=256&q=80",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&q=80",
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=256&q=80",
      "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=256&q=80"
    ],
    reward_image_urls: [
      "https://images.unsplash.com/photo-1518546305927-5a555bb7020d?auto=format&fit=crop&w=256&q=80",
      "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=256&q=80"
    ]
  },
  {
    layer_id: "ghost",
    name: "GhostLayer",
    description: "Community layer with an arcade-gotchi visual flavor.",
    typography_family: "DM Mono",
    primary_hex: "#6B5BFF",
    accent_hex: "#00E7FF",
    map_tone: "ghost-dark",
    zone_style_hint: "neon-poltergeist",
    quest_style_hint: "haunt-hunt",
    avatar_image_urls: [
      "https://raw.githubusercontent.com/aavegotchi/aavegotchi-assets/main/images/gotchis/aavegotchi.png",
      "https://raw.githubusercontent.com/aavegotchi/aavegotchi-assets/main/images/gotchis/summoner.png",
      "https://images.unsplash.com/photo-1614850523459-c2f4c699c52e?auto=format&fit=crop&w=256&q=80",
      "https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?auto=format&fit=crop&w=256&q=80"
    ],
    reward_image_urls: [
      "https://raw.githubusercontent.com/aavegotchi/aavegotchi-assets/main/images/portals/portal.png",
      "https://raw.githubusercontent.com/aavegotchi/aavegotchi-assets/main/icons/potion.png"
    ]
  }
];

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function metersToLatLng(distanceMeters: number, bearingRadians: number) {
  const earthRadius = 6_371_000;
  const angularDistance = distanceMeters / earthRadius;
  const lat1 = toRadians(CITY_CENTER.latitude);
  const lng1 = toRadians(CITY_CENTER.longitude);

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAngular = Math.sin(angularDistance);
  const cosAngular = Math.cos(angularDistance);

  const lat2 = Math.asin(
    sinLat1 * cosAngular + cosLat1 * sinAngular * Math.cos(bearingRadians)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRadians) * sinAngular * cosLat1,
      cosAngular - sinLat1 * Math.sin(lat2)
    );

  return {
    latitude: toDegrees(lat2),
    longitude: toDegrees(lng2)
  };
}

function distanceMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
) {
  const latDistance = (b.latitude - a.latitude) * 111_320;
  const longitudeScale = Math.cos(toRadians((a.latitude + b.latitude) / 2));
  const lngDistance = (b.longitude - a.longitude) * 111_320 * longitudeScale;
  return Math.hypot(latDistance, lngDistance);
}

/** Small planar offset from a point (meters). */
function offsetMetersFrom(
  latitude: number,
  longitude: number,
  bearingRad: number,
  distMeters: number
) {
  const north = Math.cos(bearingRad) * distMeters;
  const east = Math.sin(bearingRad) * distMeters;
  return {
    latitude: latitude + north / 111_320,
    longitude: longitude + east / metersPerLongitude()
  };
}

/** Disjoint radius bands (~±50 % around 50/200/500/1000 m). */
const TIER_RADIUS_BANDS: Record<SizeTier, [number, number]> = {
  S: [40, 95],
  M: [105, 310],
  L: [340, 700],
  XL: [720, 1180]
};

const TIER_CYCLE: SizeTier[] = ["S", "M", "L", "XL"];

function randomRadiusInTier(tier: SizeTier, random: () => number): number {
  const [lo, hi] = TIER_RADIUS_BANDS[tier];
  return Math.round(lo + random() * (hi - lo));
}

function mulberry32Polygon(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function metersOffsetToLngLatForZone(
  baseLat: number,
  baseLng: number,
  eastMeters: number,
  northMeters: number
) {
  const latitude = baseLat + northMeters / 111_320;
  const longitude =
    baseLng + eastMeters / (111_320 * Math.cos((baseLat * Math.PI) / 180));
  return [longitude, latitude] as [number, number];
}

/** Same ring as frontend `buildRoundedZoneRing` — stored for server point-in-polygon. */
export function buildZonePolygonGeoJson(
  latitude: number,
  longitude: number,
  radius: number,
  shapeSeed: number
): { type: "Polygon"; coordinates: [number, number][][] } {
  const random = mulberry32Polygon(shapeSeed + 17);
  const vertices = 22;
  const ring: [number, number][] = [];
  const minRadius = radius * 0.75;
  const maxRadius = radius * 1.16;
  for (let index = 0; index < vertices; index += 1) {
    const angle = (Math.PI * 2 * index) / vertices;
    const wobble = 0.86 + random() * 0.32;
    const radialMeters = Math.max(minRadius, Math.min(maxRadius, radius * wobble));
    const east = Math.cos(angle) * radialMeters;
    const north = Math.sin(angle) * radialMeters;
    ring.push(metersOffsetToLngLatForZone(latitude, longitude, east, north));
  }
  if (ring.length > 0) {
    ring.push(ring[0]!);
  }
  return { type: "Polygon", coordinates: [ring] };
}

function minimumCenterGap(a: number, b: number) {
  const mx = Math.max(a, b);
  const mn = Math.min(a, b);
  return mx * 0.52 + mn * 0.35 + 48;
}

function metersPerLatitude() {
  return 111_320;
}

function metersPerLongitude() {
  return Math.cos(toRadians(CITY_CENTER.latitude)) * 111_320;
}

function gridFromCoordinate(
  latitude: number,
  longitude: number
): {
  gridX: number;
  gridY: number;
} {
  const eastMeters = (longitude - CITY_CENTER.longitude) * metersPerLongitude();
  const northMeters = (latitude - CITY_CENTER.latitude) * metersPerLatitude();

  return {
    gridX: Math.round(eastMeters / GRID_CELL_SIZE_METERS),
    gridY: Math.round(northMeters / GRID_CELL_SIZE_METERS)
  };
}

function coordinateFromGrid(gridX: number, gridY: number) {
  const eastMeters = gridX * GRID_CELL_SIZE_METERS;
  const northMeters = gridY * GRID_CELL_SIZE_METERS;

  return {
    latitude: CITY_CENTER.latitude + northMeters / metersPerLatitude(),
    longitude: CITY_CENTER.longitude + eastMeters / metersPerLongitude()
  };
}

function hashGrid(layerId: string, gridX: number, gridY: number) {
  const base = `${layerId}:${gridX}:${gridY}`;
  let hash = 0;

  for (let index = 0; index < base.length; index += 1) {
    hash = (hash * 31 + base.charCodeAt(index)) >>> 0;
  }

  return hash;
}

function generateGridName(layerId: string, gridX: number, gridY: number) {
  const hash = hashGrid(layerId, gridX, gridY);
  const first = GRID_WORD_A[hash % GRID_WORD_A.length];
  const second = GRID_WORD_B[Math.floor(hash / 17) % GRID_WORD_B.length];
  const third = GRID_WORD_C[Math.floor(hash / 53) % GRID_WORD_C.length];
  return `${first} ${second} ${third}`;
}

function buildGridCellsForLayer(zones: SeedZone[], layerId: string): SeedGridCell[] {
  const keyedCells = new Map<string, SeedGridCell>();
  const paddingMeters = GRID_CELL_SIZE_METERS * 2;
  const ensureCell = (gridX: number, gridY: number) => {
    const key = `${gridX}:${gridY}`;
    if (keyedCells.has(key)) {
      return;
    }

    const center = coordinateFromGrid(gridX, gridY);
    const cellCode = `${layerId.toUpperCase()}-${gridX}-${gridY}`;
    keyedCells.set(key, {
      grid_cell_id: randomUUID(),
      layer_id: layerId,
      grid_x: gridX,
      grid_y: gridY,
      center_latitude: Number(center.latitude.toFixed(6)),
      center_longitude: Number(center.longitude.toFixed(6)),
      size_meters: GRID_CELL_SIZE_METERS,
      cell_code: cellCode,
      generated_name: generateGridName(layerId, gridX, gridY)
    });
  };

  for (const zone of zones) {
    const centerGrid = gridFromCoordinate(zone.latitude, zone.longitude);
    const reachMeters = zone.radius + paddingMeters;
    const reachCells = Math.min(1, Math.ceil(reachMeters / GRID_CELL_SIZE_METERS));

    for (let offsetX = -reachCells; offsetX <= reachCells; offsetX += 1) {
      for (let offsetY = -reachCells; offsetY <= reachCells; offsetY += 1) {
        const distance = Math.hypot(offsetX, offsetY) * GRID_CELL_SIZE_METERS;
        if (distance > reachMeters) {
          continue;
        }

        const gridX = centerGrid.gridX + offsetX;
        const gridY = centerGrid.gridY + offsetY;
        ensureCell(gridX, gridY);
      }
    }
  }

  const centerGrid = gridFromCoordinate(CITY_CENTER.latitude, CITY_CENTER.longitude);
  const centerReachCells = layerId === "ghost" ? 7 : 10;
  for (let offsetX = -centerReachCells; offsetX <= centerReachCells; offsetX += 1) {
    for (let offsetY = -centerReachCells; offsetY <= centerReachCells; offsetY += 1) {
      if (Math.hypot(offsetX, offsetY) > centerReachCells) {
        continue;
      }

      ensureCell(centerGrid.gridX + offsetX, centerGrid.gridY + offsetY);
    }
  }

  return [...keyedCells.values()].sort((left, right) => {
    if (left.grid_y === right.grid_y) {
      return left.grid_x - right.grid_x;
    }
    return left.grid_y - right.grid_y;
  });
}

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

function toDegrees(value: number) {
  return (value * 180) / Math.PI;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function titleFor(index: number, district: string, landmark: string, layerId: string) {
  if (layerId === "ghost") {
    const variants = [
      `Ghost pulse near ${district}`,
      `Stabilize the ${landmark} echo in ${district}`,
      `Decode the spectral route through ${district}`,
      `Capture the neon trace by the ${landmark}`
    ];
    return variants[index % variants.length];
  }

  const variants = [
    `Visit the ${landmark} in ${district}`,
    `Trace the ${district} ${landmark}`,
    `Answer the ${district} history prompt`,
    `Take a photo near the ${district} ${landmark}`
  ];
  return variants[index % variants.length];
}

function descriptionFor(index: number, district: string, landmark: string, layerId: string) {
  if (layerId === "ghost") {
    const prompts = [
      `Enter the ghost radius and align the ${landmark} signal around ${district}.`,
      `Scan ${district} for spectral residue and return the field trace.`,
      `The portal route at ${district} is unstable. Re-anchor it via this objective.`,
      `Use the beacon node beside the ${landmark} and mark the zone as haunted-cleared.`
    ];
    return prompts[index % prompts.length];
  }

  const prompts = [
    `Step into the signal radius and stabilize the ${landmark} route around ${district}.`,
    `Look around ${district}, confirm the landmark, and leave a short field report.`,
    `QuestLayer needs a fresh survey of this ${district} path. Complete the validation to earn the node.`,
    `Use the zone beacon to check in beside the ${landmark} and mark this part of ${district} as explored.`
  ];
  return prompts[index % prompts.length];
}

function questionAnswerFor(index: number, district: string) {
  const answers = [
    "plzen",
    "brewery",
    "tram",
    "radbuza",
    "synagogue",
    slugify(district).split("-")[0]
  ];
  return answers[index % answers.length];
}

/** Extra quests played at map pins offset from zone hub (standalone in API when pin > 80 m from zone center). */
function buildStandalonePinQuests(zones: SeedZone[]): SeedQuest[] {
  const core = zones.filter((z) => z.layer_id === "core");
  const pool = core.slice(10);
  const target = 28;
  const step = Math.max(1, Math.floor(pool.length / target));
  const out: SeedQuest[] = [];
  for (let i = 0; i < pool.length && out.length < target; i += step) {
    const zone = pool[i]!;
    const idx = out.length;
    const landmark = LANDMARKS[idx % LANDMARKS.length];
    const required_confirmation = (["AUTO", "AUTO", "QUESTION", "AUTO"] as ConfirmationType[])[idx % 4];
    const bearing = idx * 2.413;
    const distM = 108 + (idx % 8) * 28;
    const pin = offsetMetersFrom(zone.latitude, zone.longitude, bearing, distM);
    out.push({
      quest_id: randomUUID(),
      layer_id: zone.layer_id,
      zone_id: zone.zone_id,
      creator_wallet_address: null,
      title: `World pin · ${landmark}`,
      description: `Complete at the map pin (~${Math.round(distM)} m from zone hub).`,
      xp_reward: 2,
      required_confirmation,
      validation_payload: buildValidationPayload(
        required_confirmation,
        500 + idx,
        zone.district,
        landmark,
        zone.layer_id
      ),
      quest_category: "standard",
      reward_usd_tier0: 0,
      reward_usd_tier10: 0,
      reward_usd_tier100: 0,
      is_default: false,
      image_url: idx % 3 === 0 ? QUEST_SEED_IMAGES[idx % QUEST_SEED_IMAGES.length]! : null,
      location_latitude: Number(pin.latitude.toFixed(6)),
      location_longitude: Number(pin.longitude.toFixed(6)),
      location_radius_meters: 48
    });
  }
  return out;
}

function buildValidationPayload(
  type: ConfirmationType,
  index: number,
  district: string,
  landmark: string,
  layerId: string
) {
  switch (type) {
    case "AUTO":
      return {
        mode: "proximity",
        requiredWithinMeters: layerId === "ghost" ? 14 : 12
      };
    case "QUESTION":
      return {
        prompt:
          layerId === "ghost"
            ? `Name the spectral clue tied to ${district}.`
            : `Name the local clue tied to ${district}.`,
        answer: questionAnswerFor(index, district),
        hint:
          layerId === "ghost"
            ? `Watch for neon signs near the ${landmark}.`
            : `Think about the strongest visual motif around the ${landmark}.`
      };
    case "SCAN_QR":
      return {
        token: `${layerId.toUpperCase()}-${slugify(district).toUpperCase()}-${String(index + 1).padStart(3, "0")}`,
        hint: "Use the demo token shown in the quest card."
      };
    case "PHOTO":
      return {
        prompt: `Upload a photo facing the ${landmark}.`,
        requiresGeoTag: false
      };
  }
}

function tierFromScore(score: number): LootTier {
  if (score >= 80) {
    return "high";
  }
  if (score >= 55) {
    return "medium";
  }
  return "low";
}

function pushZoneRow(
  points: SeedZone[],
  input: {
    layerId: string;
    labelPrefix?: string;
    districtOffset: number;
    random: () => number;
    now: number;
    usedNames: Set<string>;
    location: { latitude: number; longitude: number };
    radius: number;
    zoneIndex: number;
    sizeTier: SizeTier;
  }
) {
  const district = DISTRICTS[(points.length + input.districtOffset) % DISTRICTS.length];
  const landmark = LANDMARKS[(points.length * 3 + input.districtOffset) % LANDMARKS.length];
  const baseName = input.labelPrefix
    ? `${input.labelPrefix} ${district} ${landmark} ${input.zoneIndex}`
    : `${district} ${landmark} ${input.zoneIndex}`;
  const name = input.usedNames.has(baseName) ? `${baseName}-${input.zoneIndex}` : baseName;
  input.usedNames.add(name);
  const lootScore = 35 + Math.floor(input.random() * 61);
  const lootTableSource = input.layerId === "ghost" ? GHOST_LOOT_ITEMS : LOOT_ITEMS;
  const startsInTwoHours = input.zoneIndex % 18 === 0;
  const expiredWindow = !startsInTwoHours && input.zoneIndex % 27 === 0;
  const temporaryActiveNow = !startsInTwoHours && !expiredWindow && input.zoneIndex % 9 === 0;
  const isTemporary = startsInTwoHours || expiredWindow || temporaryActiveNow;
  const activeFrom = startsInTwoHours
    ? new Date(input.now + 2 * 60 * 60 * 1000).toISOString()
    : expiredWindow
      ? new Date(input.now - 5 * 60 * 60 * 1000).toISOString()
      : temporaryActiveNow
        ? new Date(input.now - 35 * 60 * 1000).toISOString()
        : null;
  const activeUntil = startsInTwoHours
    ? new Date(input.now + 5 * 60 * 60 * 1000).toISOString()
    : expiredWindow
      ? new Date(input.now - 2 * 60 * 60 * 1000).toISOString()
      : temporaryActiveNow
        ? new Date(input.now + 2 * 60 * 60 * 1000).toISOString()
        : null;
  const eventTag = startsInTwoHours
    ? "scheduled_drop"
    : expiredWindow
      ? "archived_drop"
      : temporaryActiveNow
        ? "timed_hunt"
        : null;

  const dropRatePct = Math.min(100, Math.max(5, Math.round(12 + input.random() * 88)));
  let minStakeUsd = 0;
  let zoneKind: ZoneKindSeed = "standard";
  if (temporaryActiveNow) {
    zoneKind = "event";
  } else if (input.zoneIndex % 13 === 0) {
    zoneKind = "staker_gate";
    minStakeUsd = 10;
  } else if (input.zoneIndex % 19 === 0) {
    zoneKind = "staker_gate";
    minStakeUsd = 100;
  }

  points.push({
    zone_id: randomUUID(),
    layer_id: input.layerId,
    name,
    slug: slugify(`${input.layerId}-${name}-${points.length}`),
    latitude: Number(input.location.latitude.toFixed(6)),
    longitude: Number(input.location.longitude.toFixed(6)),
    radius: input.radius,
    size_tier: input.sizeTier,
    drop_rate_pct: dropRatePct,
    min_stake_usd: minStakeUsd,
    zone_kind: zoneKind,
    loot_score: lootScore,
    loot_tier: tierFromScore(lootScore),
    loot_table: [
      lootTableSource[Math.floor(input.random() * lootTableSource.length)],
      lootTableSource[Math.floor(input.random() * lootTableSource.length)]
    ],
    shape_seed: Math.floor(input.random() * 10_000),
    is_temporary: isTemporary,
    active_from: activeFrom,
    active_until: activeUntil,
    event_tag: eventTag,
    district
  });
}

/** S/M ring ~0.55 km from city center so 3D + polygons show immediately at Plzeň start. */
function buildCoreRingZones(
  layerId: string,
  random: () => number,
  usedNames: Set<string>,
  districtOffset: number,
  now: number
): SeedZone[] {
  const n = 10;
  const R = 556;
  const points: SeedZone[] = [];
  for (let i = 0; i < n; i++) {
    const bearing = (i / n) * Math.PI * 2 + (random() - 0.5) * 0.08;
    const loc = metersToLatLng(R + (random() - 0.5) * 70, bearing);
    const tier: SizeTier = i % 2 === 0 ? "S" : "M";
    const radius = randomRadiusInTier(tier, random);
    pushZoneRow(points, {
      layerId,
      districtOffset,
      random,
      now,
      usedNames,
      location: loc,
      radius,
      zoneIndex: i + 1,
      sizeTier: tier
    });
  }
  return points;
}

function buildZonesForLayer(input: {
  layerId: string;
  total: number;
  seed: number;
  maxRadiusMeters: number;
  districtOffset: number;
  labelPrefix?: string;
  centerRing?: boolean;
}): SeedZone[] {
  const random = mulberry32(input.seed);
  const now = Date.now();
  const usedNames = new Set<string>();
  const points: SeedZone[] = [];

  if (input.centerRing && input.layerId === "core") {
    points.push(...buildCoreRingZones(input.layerId, random, usedNames, input.districtOffset, now));
  }

  const minCenterDist =
    input.centerRing && input.layerId === "core" ? 860 : 140;
  const maxD = input.maxRadiusMeters;
  const minD = minCenterDist;
  let attempts = 0;
  const diskIndexStart = points.length;

  while (points.length < input.total && attempts < input.total * 500) {
    attempts += 1;
    const diskSlot = points.length - diskIndexStart;
    const sizeTier = TIER_CYCLE[diskSlot % 4];
    const radius = randomRadiusInTier(sizeTier, random);
    const tierMinDist =
      sizeTier === "XL"
        ? Math.max(minCenterDist, input.layerId === "ghost" ? 2200 : 2800)
        : sizeTier === "L"
          ? Math.max(minCenterDist, input.layerId === "ghost" ? 900 : 1100)
          : minCenterDist;
    const t = random();
    const lo = Math.min(tierMinDist, maxD - 1);
    const hi = maxD;
    const distance = Math.sqrt(t * (hi * hi - lo * lo) + lo * lo);
    const bearing = random() * Math.PI * 2;
    const location = metersToLatLng(distance, bearing);
    const distFromCity = distanceMeters(CITY_CENTER, location);
    if (distFromCity < minD - 20) {
      continue;
    }
    const tooClose = points.some((point) => {
      return distanceMeters(point, location) < minimumCenterGap(point.radius, radius);
    });
    if (tooClose) {
      continue;
    }
    pushZoneRow(points, {
      layerId: input.layerId,
      labelPrefix: input.labelPrefix,
      districtOffset: input.districtOffset,
      random,
      now,
      usedNames,
      location,
      radius,
      zoneIndex: points.length + 1,
      sizeTier
    });
  }

  if (points.length !== input.total) {
    throw new Error(`Expected ${input.total} zones for ${input.layerId}, generated ${points.length}.`);
  }

  return points;
}

const QUEST_SEED_IMAGES = [
  "https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=320&q=80",
  "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=320&q=80",
  "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=320&q=80",
  "https://images.unsplash.com/photo-1527004013197-933c4bb611b3?auto=format&fit=crop&w=320&q=80",
  "https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=320&q=80",
  "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=320&q=80"
];

function buildQuestsForZones(zones: SeedZone[]): SeedQuest[] {
  return zones.map((zone, index) => {
    const landmark = LANDMARKS[(index * 3) % LANDMARKS.length];
    const required_confirmation = (["AUTO", "QUESTION", "SCAN_QR", "PHOTO"] as ConfirmationType[])[
      index % 4
    ];
    const isMoneyQuest = index % 7 === 0;
    const moneyBase =
      zone.layer_id === "ghost"
        ? 1.2 + (index % 5) * 0.35
        : 0.45 + (index % 5) * 0.15;
    const rewardTier0 = isMoneyQuest ? Number(moneyBase.toFixed(2)) : 0;
    const rewardTier10 = isMoneyQuest ? Number((moneyBase * 1.9).toFixed(2)) : 0;
    const rewardTier100 = isMoneyQuest ? Number((moneyBase * 4.1).toFixed(2)) : 0;
    const title = isMoneyQuest
      ? `Yield bounty near ${zone.district}`
      : titleFor(index, zone.district, landmark, zone.layer_id);
    const description = isMoneyQuest
      ? `Complete this cash quest near the ${landmark}. Reward scales by your stake tier: no stake, $10+, and $100+ tier.`
      : descriptionFor(index, zone.district, landmark, zone.layer_id);

    return {
      quest_id: randomUUID(),
      layer_id: zone.layer_id,
      zone_id: zone.zone_id,
      creator_wallet_address: null,
      title,
      description,
      xp_reward: zone.layer_id === "ghost" ? 2 : 1,
      required_confirmation,
      validation_payload: buildValidationPayload(
        required_confirmation,
        index,
        zone.district,
        landmark,
        zone.layer_id
      ),
      quest_category: isMoneyQuest ? "money" : "standard",
      reward_usd_tier0: rewardTier0,
      reward_usd_tier10: rewardTier10,
      reward_usd_tier100: rewardTier100,
      is_default: true,
      image_url:
        index % 2 === 0
          ? QUEST_SEED_IMAGES[index % QUEST_SEED_IMAGES.length]!
          : index % 5 === 1
            ? "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=320&q=80"
            : null
    };
  });
}

function buildZoneGeometries(zones: SeedZone[]): SeedZoneGeometry[] {
  return zones.map((zone) => ({
    geometry_id: randomUUID(),
    zone_id: zone.zone_id,
    geometry_kind: "polygon",
    shape_seed: zone.shape_seed,
    polygon_json: buildZonePolygonGeoJson(
      zone.latitude,
      zone.longitude,
      zone.radius,
      zone.shape_seed
    ) as unknown as Record<string, unknown>
  }));
}

function buildEncounterTemplates(): SeedEncounterTemplate[] {
  const zoneKinds: ZoneKindSeed[] = ["standard", "event", "staker_gate"];
  const lootTiers: LootTier[] = ["low", "medium", "high"];

  return zoneKinds.flatMap((zoneKind) =>
    lootTiers.map((lootTier) => {
      const encounterKind =
        zoneKind === "event" ? "anomaly" : zoneKind === "staker_gate" ? "guardian" : "monster";
      const difficultyLabel =
        lootTier === "high" ? "hard" : lootTier === "medium" ? "medium" : "easy";
      const templateKey = `zone-default:${zoneKind}:${lootTier}`;

      return {
        template_id: randomUUID(),
        template_key: templateKey,
        layer_id: null,
        source_binding_type: "zone_kind_loot_tier" as const,
        source_zone_kind: zoneKind,
        source_loot_tier: lootTier,
        encounter_kind: encounterKind,
        difficulty_label: difficultyLabel,
        prompt_defaults: {
          promptKind: "riddle_question",
          promptTextTemplate:
            encounterKind === "guardian"
              ? "At {zoneName}, name the guardian type to hold your ground."
              : encounterKind === "anomaly"
                ? "At {zoneName}, type the anomaly kind to stabilize it."
                : "At {zoneName}, type the monster kind to dispel it.",
          hintTextTemplate:
            "Hint: this {difficultyLabel} encounter uses its kind name as the answer.",
          answerFormat: "free_text",
          expectedAnswer: encounterKind
        },
        reward_defaults: {
          xpReward:
            (difficultyLabel === "hard" ? 3 : difficultyLabel === "medium" ? 2 : 1) +
            (encounterKind === "guardian" ? 1 : 0),
          label: "Encounter XP reward"
        },
        cooldown_defaults: {
          successSec: 180,
          failSec: 60,
          despawnSec: 90
        },
        spawn_ttl_sec: 300,
        engagement_radius_ratio: 0.35,
        engagement_radius_min_m: 18,
        engagement_radius_max_m: 55,
        is_enabled: true
      };
    })
  );
}

function derivePlaceKindForZone(zone: SeedZone): SeedPlace["place_kind"] {
  if (zone.zone_kind === "event") {
    return "synthetic_anchor";
  }
  if (zone.zone_kind === "staker_gate") {
    return "landmark";
  }
  return "poi";
}

function buildPlacesForZones(zones: SeedZone[]): { places: SeedPlace[]; zonesWithPlaces: SeedZone[] } {
  const places: SeedPlace[] = [];
  const zonesWithPlaces = zones.map((zone) => {
    const placeId = randomUUID();
    places.push({
      place_id: placeId,
      place_key: `seed-zone:${zone.layer_id}:${zone.slug}`,
      slug: zone.slug,
      name: zone.name,
      place_kind: derivePlaceKindForZone(zone),
      latitude: zone.latitude,
      longitude: zone.longitude,
      locality_label: zone.district ?? null,
      region_label: zone.layer_id === "ghost" ? "Ghost Layer" : "Plzen",
      description: null,
      display_geometry_geojson: null,
      followable_enabled: true,
      followable_slug: zone.slug,
      sync_origin: "questlayer_seed",
      external_refs_json: {
        sourceType: "zone_anchor",
        zoneSlug: zone.slug,
        layerId: zone.layer_id,
        hasExternalFeed: false,
        externalSurfaceHints: [],
        curatorRefs: []
      },
      cover_image_url: null,
      activity_summary_json: {
        recentActivityAt: null,
        postCount: 0,
        collectionCount: 0,
        topicSlugs: [],
        latestMediaPreview: null
      },
      is_enabled: true
    });

    return {
      ...zone,
      place_id: placeId
    };
  });

  return {
    places,
    zonesWithPlaces
  };
}

export function buildSeedDataset(): SeedData {
  const coreZones = buildZonesForLayer({
    layerId: "core",
    total: TOTAL_CORE_ZONES,
    seed: 42_025,
    maxRadiusMeters: MAX_RADIUS_METERS,
    districtOffset: 0,
    centerRing: true
  });

  const ghostZones = buildZonesForLayer({
    layerId: "ghost",
    total: TOTAL_GHOST_ZONES,
    seed: 88_142,
    maxRadiusMeters: 7_000,
    districtOffset: 3,
    labelPrefix: "Ghost",
    centerRing: false
  });

  const rawZones = [...coreZones, ...ghostZones];
  const { places, zonesWithPlaces: zones } = buildPlacesForZones(rawZones);
  const coreGridCells = buildGridCellsForLayer(zones.filter((zone) => zone.layer_id === "core"), "core");
  const ghostGridCells = buildGridCellsForLayer(zones.filter((zone) => zone.layer_id === "ghost"), "ghost");
  const defaultQuests = buildQuestsForZones(zones);
  const pinQuests = buildStandalonePinQuests(zones);
  const quests = [...defaultQuests, ...pinQuests];
  const zoneGeometries = buildZoneGeometries(zones);

  return {
    users: DEMO_USERS,
    layers: BASE_LAYERS,
    places,
    zones,
    zoneGeometries,
    gridCells: [...coreGridCells, ...ghostGridCells],
    quests,
    encounterTemplates: buildEncounterTemplates()
  };
}

interface RouteSeedSourceRow {
  zone_id: string;
  layer_id: string;
  place_id: string | null;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  district: string | null;
}

interface SeedRouteRecord {
  routeId: string;
  layerId: string;
  placeId: string | null;
  zoneId: string | null;
  name: string;
  slug: string;
  routeKind: "linear" | "loop" | "tour";
  estimatedDurationMin: number | null;
}

interface SeedRouteCheckpointRecord {
  checkpointId: string;
  routeSlug: string;
  checkpointOrder: number;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  placeId: string | null;
  zoneId: string | null;
}

function chunkEntries<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function buildSeedRoutesForZoneRows(zoneRows: RouteSeedSourceRow[]) {
  const routes: SeedRouteRecord[] = [];
  const checkpoints: SeedRouteCheckpointRecord[] = [];
  const routeKinds: Array<SeedRouteRecord["routeKind"]> = ["linear", "loop", "tour"];

  const zonesByLayer = zoneRows.reduce<Map<string, RouteSeedSourceRow[]>>((acc, zone) => {
    const existing = acc.get(zone.layer_id) ?? [];
    existing.push(zone);
    acc.set(zone.layer_id, existing);
    return acc;
  }, new Map());

  for (const [layerId, zones] of zonesByLayer.entries()) {
    const routeGroups = chunkEntries(zones.slice(0, 9), 3).filter((group) => group.length >= 2);
    routeGroups.forEach((group, index) => {
      const anchor = group[0]!;
      const routeSlug = `${layerId}-route-${index + 1}`;
      const routeId = randomUUID();
      const routeKind = routeKinds[index % routeKinds.length] ?? "linear";
      const routeLabelPrefix = layerId === "ghost" ? "Ghost" : "City";
      const districtLabel = anchor.district ?? anchor.name;

      routes.push({
        routeId,
        layerId,
        placeId: anchor.place_id,
        zoneId: anchor.zone_id,
        name: `${routeLabelPrefix} ${districtLabel} Route ${index + 1}`,
        slug: routeSlug,
        routeKind,
        estimatedDurationMin: group.length * 8
      });

      group.forEach((zone, checkpointIndex) => {
        checkpoints.push({
          checkpointId: randomUUID(),
          routeSlug,
          checkpointOrder: checkpointIndex + 1,
          name: zone.name,
          latitude: zone.latitude,
          longitude: zone.longitude,
          radiusMeters: Math.max(25, Math.min(60, 25 + checkpointIndex * 10)),
          placeId: zone.place_id,
          zoneId: zone.zone_id
        });
      });
    });
  }

  return {
    routes,
    checkpoints
  };
}

export interface DatabaseLike {
  query: (sql: string, params?: unknown[]) => Promise<unknown>;
}

export async function ensureBaseLayers(db: DatabaseLike) {
  for (const layer of BASE_LAYERS) {
    await db.query(
      `
        INSERT INTO layers (
          layer_id,
          name,
          description,
          typography_family,
          primary_hex,
          accent_hex,
          map_tone,
          zone_style_hint,
          quest_style_hint,
          avatar_image_urls,
          reward_image_urls
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb)
        ON CONFLICT (layer_id) DO UPDATE
        SET name = EXCLUDED.name,
            description = EXCLUDED.description,
            typography_family = EXCLUDED.typography_family,
            primary_hex = EXCLUDED.primary_hex,
            accent_hex = EXCLUDED.accent_hex,
            map_tone = EXCLUDED.map_tone,
            zone_style_hint = EXCLUDED.zone_style_hint,
            quest_style_hint = EXCLUDED.quest_style_hint,
            avatar_image_urls = EXCLUDED.avatar_image_urls,
            reward_image_urls = EXCLUDED.reward_image_urls
      `,
      [
        layer.layer_id,
        layer.name,
        layer.description,
        layer.typography_family,
        layer.primary_hex,
        layer.accent_hex,
        layer.map_tone,
        layer.zone_style_hint,
        layer.quest_style_hint,
        JSON.stringify(layer.avatar_image_urls),
        JSON.stringify(layer.reward_image_urls)
      ]
    );
  }
}

function makeBackfilledPlaceForZone(zone: {
  zone_id: string;
  layer_id: string;
  slug: string;
  name: string;
  zone_kind: ZoneKindSeed;
  latitude: number;
  longitude: number;
  district: string | null;
}): SeedPlace {
  return {
    place_id: randomUUID(),
    place_key: `seed-zone:${zone.layer_id}:${zone.slug}`,
    slug: zone.slug,
    name: zone.name,
    place_kind:
      zone.zone_kind === "event" ? "synthetic_anchor" : zone.zone_kind === "staker_gate" ? "landmark" : "poi",
    latitude: zone.latitude,
    longitude: zone.longitude,
    locality_label: zone.district,
    region_label: zone.layer_id === "ghost" ? "Ghost Layer" : "Plzen",
    description: null,
    display_geometry_geojson: null,
    followable_enabled: true,
    followable_slug: zone.slug,
    sync_origin: "zone_backfill",
    external_refs_json: {
      sourceType: "zone_anchor",
      zoneSlug: zone.slug,
      layerId: zone.layer_id,
      hasExternalFeed: false,
      externalSurfaceHints: [],
      curatorRefs: []
    },
    cover_image_url: null,
    activity_summary_json: {
      recentActivityAt: null,
      postCount: 0,
      collectionCount: 0,
      topicSlugs: [],
      latestMediaPreview: null
    },
    is_enabled: true
  };
}

export async function ensurePlaces(
  db: DatabaseLike,
  inputPlaces?: SeedPlace[]
) {
  const places = inputPlaces ?? [];
  for (const place of places) {
    await db.query(
      `
        INSERT INTO places (
          place_id,
          place_key,
          slug,
          name,
          place_kind,
          latitude,
          longitude,
          locality_label,
          region_label,
          description,
          display_geometry_geojson,
          followable_enabled,
          followable_slug,
          sync_origin,
          external_refs_json,
          cover_image_url,
          activity_summary_json,
          is_enabled
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb,
          $12, $13, $14, $15::jsonb, $16, $17::jsonb, $18
        )
        ON CONFLICT (slug) DO UPDATE
        SET place_key = EXCLUDED.place_key,
            name = EXCLUDED.name,
            place_kind = EXCLUDED.place_kind,
            latitude = EXCLUDED.latitude,
            longitude = EXCLUDED.longitude,
            locality_label = EXCLUDED.locality_label,
            region_label = EXCLUDED.region_label,
            description = EXCLUDED.description,
            display_geometry_geojson = EXCLUDED.display_geometry_geojson,
            followable_enabled = EXCLUDED.followable_enabled,
            followable_slug = EXCLUDED.followable_slug,
            sync_origin = EXCLUDED.sync_origin,
            external_refs_json = EXCLUDED.external_refs_json,
            cover_image_url = EXCLUDED.cover_image_url,
            activity_summary_json = EXCLUDED.activity_summary_json,
            is_enabled = EXCLUDED.is_enabled,
            updated_at = NOW()
      `,
      [
        place.place_id,
        place.place_key,
        place.slug,
        place.name,
        place.place_kind,
        place.latitude,
        place.longitude,
        place.locality_label,
        place.region_label,
        place.description,
        JSON.stringify(place.display_geometry_geojson),
        place.followable_enabled,
        place.followable_slug,
        place.sync_origin,
        JSON.stringify(place.external_refs_json),
        place.cover_image_url,
        JSON.stringify(place.activity_summary_json),
        place.is_enabled
      ]
    );
  }

  const missingPlaceRows = (await db.query(
    `
      SELECT zone_id, layer_id, slug, name, zone_kind, latitude, longitude, district
      FROM zones
      WHERE place_id IS NULL
    `
  )) as {
    rows: Array<{
      zone_id: string;
      layer_id: string;
      slug: string;
      name: string;
      zone_kind: ZoneKindSeed;
      latitude: number;
      longitude: number;
      district: string | null;
    }>;
  };

  for (const zone of missingPlaceRows.rows) {
    const place = makeBackfilledPlaceForZone(zone);
    const placeResult = (await db.query(
      `
        INSERT INTO places (
          place_id,
          place_key,
          slug,
          name,
          place_kind,
          latitude,
          longitude,
          locality_label,
          region_label,
          description,
          display_geometry_geojson,
          followable_enabled,
          followable_slug,
          sync_origin,
          external_refs_json,
          cover_image_url,
          activity_summary_json,
          is_enabled
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL, $10, $11, $12, $13::jsonb, $14, $15::jsonb, TRUE)
        ON CONFLICT (slug) DO UPDATE
        SET place_key = EXCLUDED.place_key,
            name = EXCLUDED.name,
            place_kind = EXCLUDED.place_kind,
            latitude = EXCLUDED.latitude,
            longitude = EXCLUDED.longitude,
            locality_label = EXCLUDED.locality_label,
            region_label = EXCLUDED.region_label,
            followable_enabled = EXCLUDED.followable_enabled,
            followable_slug = EXCLUDED.followable_slug,
            sync_origin = EXCLUDED.sync_origin,
            external_refs_json = EXCLUDED.external_refs_json,
            cover_image_url = EXCLUDED.cover_image_url,
            activity_summary_json = EXCLUDED.activity_summary_json,
            updated_at = NOW()
        RETURNING place_id
      `,
      [
        place.place_id,
        place.place_key,
        place.slug,
        place.name,
        place.place_kind,
        place.latitude,
        place.longitude,
        place.locality_label,
        place.region_label,
        place.followable_enabled,
        place.followable_slug,
        place.sync_origin,
        JSON.stringify(place.external_refs_json),
        place.cover_image_url,
        JSON.stringify(place.activity_summary_json)
      ]
    )) as { rows: Array<{ place_id: string }> };
    const placeId = placeResult.rows[0]?.place_id;
    if (!placeId) {
      continue;
    }
    await db.query(`UPDATE zones SET place_id = $2 WHERE zone_id = $1`, [zone.zone_id, placeId]);
  }
}

export async function ensureEncounterTemplates(
  db: DatabaseLike,
  templates = buildEncounterTemplates()
) {
  for (const template of templates) {
    await db.query(
      `
        INSERT INTO encounter_templates (
          template_id,
          template_key,
          layer_id,
          source_binding_type,
          source_zone_kind,
          source_loot_tier,
          encounter_kind,
          difficulty_label,
          prompt_defaults,
          reward_defaults,
          cooldown_defaults,
          spawn_ttl_sec,
          engagement_radius_ratio,
          engagement_radius_min_m,
          engagement_radius_max_m,
          is_enabled
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9::jsonb, $10::jsonb, $11::jsonb,
          $12, $13, $14, $15, $16
        )
        ON CONFLICT (template_key) DO UPDATE
        SET layer_id = EXCLUDED.layer_id,
            source_binding_type = EXCLUDED.source_binding_type,
            source_zone_kind = EXCLUDED.source_zone_kind,
            source_loot_tier = EXCLUDED.source_loot_tier,
            encounter_kind = EXCLUDED.encounter_kind,
            difficulty_label = EXCLUDED.difficulty_label,
            prompt_defaults = EXCLUDED.prompt_defaults,
            reward_defaults = EXCLUDED.reward_defaults,
            cooldown_defaults = EXCLUDED.cooldown_defaults,
            spawn_ttl_sec = EXCLUDED.spawn_ttl_sec,
            engagement_radius_ratio = EXCLUDED.engagement_radius_ratio,
            engagement_radius_min_m = EXCLUDED.engagement_radius_min_m,
            engagement_radius_max_m = EXCLUDED.engagement_radius_max_m,
            is_enabled = EXCLUDED.is_enabled,
            updated_at = NOW()
      `,
      [
        template.template_id,
        template.template_key,
        template.layer_id,
        template.source_binding_type,
        template.source_zone_kind,
        template.source_loot_tier,
        template.encounter_kind,
        template.difficulty_label,
        JSON.stringify(template.prompt_defaults),
        JSON.stringify(template.reward_defaults),
        JSON.stringify(template.cooldown_defaults),
        template.spawn_ttl_sec,
        template.engagement_radius_ratio,
        template.engagement_radius_min_m,
        template.engagement_radius_max_m,
        template.is_enabled
      ]
    );
  }
}

export async function ensureRoutes(db: DatabaseLike) {
  const existingRouteCount = (await db.query(
    `SELECT COUNT(*)::text AS count FROM routes`
  )) as { rows: Array<{ count: string }> };
  if (Number(existingRouteCount.rows[0]?.count ?? 0) > 0) {
    return;
  }

  const zoneRows = (await db.query(
    `
      SELECT zone_id, layer_id, place_id, name, slug, latitude, longitude, district
      FROM zones
      WHERE place_id IS NOT NULL
      ORDER BY layer_id ASC, created_at ASC, name ASC
    `
  )) as { rows: RouteSeedSourceRow[] };

  const { routes, checkpoints } = buildSeedRoutesForZoneRows(zoneRows.rows);
  for (const route of routes) {
    const routeResult = (await db.query(
      `
        INSERT INTO routes (
          route_id,
          layer_id,
          place_id,
          zone_id,
          name,
          slug,
          route_kind,
          estimated_duration_min,
          is_enabled
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
        ON CONFLICT (slug) DO UPDATE
        SET layer_id = EXCLUDED.layer_id,
            place_id = EXCLUDED.place_id,
            zone_id = EXCLUDED.zone_id,
            name = EXCLUDED.name,
            route_kind = EXCLUDED.route_kind,
            estimated_duration_min = EXCLUDED.estimated_duration_min,
            is_enabled = EXCLUDED.is_enabled,
            updated_at = NOW()
        RETURNING route_id
      `,
      [
        route.routeId,
        route.layerId,
        route.placeId,
        route.zoneId,
        route.name,
        route.slug,
        route.routeKind,
        route.estimatedDurationMin
      ]
    )) as { rows: Array<{ route_id: string }> };

    const persistedRouteId = routeResult.rows[0]?.route_id ?? route.routeId;
    for (const checkpoint of checkpoints.filter((entry) => entry.routeSlug === route.slug)) {
      await db.query(
        `
          INSERT INTO route_checkpoints (
            checkpoint_id,
            route_id,
            checkpoint_order,
            name,
            latitude,
            longitude,
            radius_meters,
            place_id,
            zone_id
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (route_id, checkpoint_order) DO UPDATE
          SET name = EXCLUDED.name,
              latitude = EXCLUDED.latitude,
              longitude = EXCLUDED.longitude,
              radius_meters = EXCLUDED.radius_meters,
              place_id = EXCLUDED.place_id,
              zone_id = EXCLUDED.zone_id
        `,
        [
          checkpoint.checkpointId,
          persistedRouteId,
          checkpoint.checkpointOrder,
          checkpoint.name,
          checkpoint.latitude,
          checkpoint.longitude,
          checkpoint.radiusMeters,
          checkpoint.placeId,
          checkpoint.zoneId
        ]
      );
    }
  }
}

export async function applySeedDataset(db: DatabaseLike, dataset: SeedData) {
  await db.query("BEGIN");

  try {
    await ensureBaseLayers(db);
    await ensurePlaces(db, dataset.places);
    await ensureEncounterTemplates(db, dataset.encounterTemplates);

    for (const user of dataset.users) {
      await db.query(
        `
          INSERT INTO user_profiles (wallet_address, nickname, xp, reputation_score, messages_public_key, bio, badges)
          VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
          ON CONFLICT (wallet_address) DO UPDATE
          SET nickname = EXCLUDED.nickname,
              xp = EXCLUDED.xp,
              reputation_score = EXCLUDED.reputation_score,
              messages_public_key = EXCLUDED.messages_public_key,
              bio = EXCLUDED.bio,
              badges = EXCLUDED.badges
        `,
        [
          user.wallet_address,
          user.nickname,
          user.xp,
          user.reputation_score,
          user.messages_public_key,
          user.bio ?? "",
          JSON.stringify(user.badges ?? [])
        ]
      );
    }

    const stakePresets = [0, 25, 160];
    for (let index = 0; index < dataset.users.length; index += 1) {
      const user = dataset.users[index];
      const stakedUsd = stakePresets[index] ?? 0;
      const pendingYieldUsd = Number((stakedUsd * 0.03 * (4 / 365)).toFixed(6));

      await db.query(
        `
          INSERT INTO staking_positions (
            wallet_address,
            staked_usd,
            pending_yield_usd,
            total_withdrawn_usd,
            total_quest_rewards_usd,
            last_yield_at,
            updated_at
          )
          VALUES ($1, $2, $3, 0, 0, NOW() - INTERVAL '4 days', NOW())
          ON CONFLICT (wallet_address) DO UPDATE
          SET staked_usd = EXCLUDED.staked_usd,
              pending_yield_usd = EXCLUDED.pending_yield_usd,
              updated_at = NOW()
        `,
        [user.wallet_address, stakedUsd, pendingYieldUsd]
      );
    }

    for (const zone of dataset.zones) {
      await db.query(
        `
          INSERT INTO zones (
            zone_id,
            layer_id,
            place_id,
            name,
            slug,
            latitude,
            longitude,
            radius,
            size_tier,
            drop_rate_pct,
            min_stake_usd,
            zone_kind,
            loot_score,
            loot_tier,
            loot_table,
            shape_seed,
            is_temporary,
            active_from,
            active_until,
            event_tag,
            district
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17, $18, $19, $20, $21)
          ON CONFLICT (zone_id) DO NOTHING
        `,
        [
          zone.zone_id,
          zone.layer_id,
          zone.place_id ?? null,
          zone.name,
          zone.slug,
          zone.latitude,
          zone.longitude,
          zone.radius,
          zone.size_tier,
          zone.drop_rate_pct,
          zone.min_stake_usd,
          zone.zone_kind,
          zone.loot_score,
          zone.loot_tier,
          JSON.stringify(zone.loot_table),
          zone.shape_seed,
          zone.is_temporary,
          zone.active_from,
          zone.active_until,
          zone.event_tag,
          zone.district
        ]
      );
    }

    const poolRows = (await db.query(
      `SELECT zone_id FROM zones WHERE layer_id IN ('core', 'ghost') ORDER BY zone_id`
    )) as { rows: { zone_id: string }[] };
    let poolIdx = 0;
    for (const row of poolRows.rows) {
      await db.query(`UPDATE zones SET is_daily_pool = $2 WHERE zone_id = $1`, [
        row.zone_id,
        poolIdx % 5 === 0
      ]);
      poolIdx += 1;
    }

    for (const geometry of dataset.zoneGeometries) {
      await db.query(
        `
          INSERT INTO zone_geometries (geometry_id, zone_id, geometry_kind, shape_seed, polygon_json)
          VALUES ($1, $2, $3, $4, $5::jsonb)
          ON CONFLICT (geometry_id) DO NOTHING
        `,
        [
          geometry.geometry_id,
          geometry.zone_id,
          geometry.geometry_kind,
          geometry.shape_seed,
          JSON.stringify(geometry.polygon_json)
        ]
      );
    }

    for (const gridCell of dataset.gridCells) {
      await db.query(
        `
          INSERT INTO grid_cells (
            grid_cell_id,
            layer_id,
            grid_x,
            grid_y,
            center_latitude,
            center_longitude,
            size_meters,
            cell_code,
            generated_name
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (layer_id, grid_x, grid_y) DO NOTHING
        `,
        [
          gridCell.grid_cell_id,
          gridCell.layer_id,
          gridCell.grid_x,
          gridCell.grid_y,
          gridCell.center_latitude,
          gridCell.center_longitude,
          gridCell.size_meters,
          gridCell.cell_code,
          gridCell.generated_name
        ]
      );
    }

    for (const quest of dataset.quests) {
      await db.query(
        `
          INSERT INTO quests (
            quest_id,
            layer_id,
            zone_id,
            creator_wallet_address,
            title,
            description,
            xp_reward,
            required_confirmation,
            validation_payload,
            quest_category,
            reward_usd_tier0,
            reward_usd_tier10,
            reward_usd_tier100,
            is_default,
            image_url,
            location_latitude,
            location_longitude,
            location_radius_meters
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $17, $18)
          ON CONFLICT (quest_id) DO NOTHING
        `,
        [
          quest.quest_id,
          quest.layer_id,
          quest.zone_id,
          quest.creator_wallet_address,
          quest.title,
          quest.description,
          quest.xp_reward,
          quest.required_confirmation,
          JSON.stringify(quest.validation_payload),
          quest.quest_category,
          quest.reward_usd_tier0,
          quest.reward_usd_tier10,
          quest.reward_usd_tier100,
          quest.is_default,
          quest.image_url,
          quest.location_latitude ?? null,
          quest.location_longitude ?? null,
          quest.location_radius_meters ?? null
        ]
      );
    }

    await ensureRoutes(db);

    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

export async function seedDatabase(databaseUrl: string) {
  const pool = new Pool({
    connectionString: databaseUrl
  });

  try {
    const schemaPath = resolveSchemaPath();
    const schemaSql = await readFile(schemaPath, "utf8");
    const dataset = buildSeedDataset();

    await pool.query(schemaSql);
    await applySeedDataset(pool, dataset);
    return dataset;
  } finally {
    await pool.end();
  }
}

function resolveSchemaPath() {
  const candidates = [
    resolve(process.cwd(), "database/schema.sql"),
    resolve(process.cwd(), "schema.sql")
  ];

  const schemaPath = candidates.find((candidate) => existsSync(candidate));
  if (!schemaPath) {
    throw new Error("Unable to resolve database/schema.sql from the current working directory.");
  }
  return schemaPath;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to seed QuestLayer.");
  }

  const dataset = await seedDatabase(databaseUrl);
  console.log(
    `Seeded ${dataset.users.length} users, ${dataset.layers.length} layers, ${dataset.zones.length} zones, ${dataset.gridCells.length} grid cells, ${dataset.quests.length} quests.`
  );
}

if (process.argv[1] && /(?:^|[\\/])database[\\/]seed\.ts$/.test(process.argv[1])) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
