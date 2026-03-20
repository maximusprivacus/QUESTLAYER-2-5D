import type { Coordinates, DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import type {
  V2ZoneListResponseDTO,
  V2ZoneReadResponseDTO,
  VisibilityEncounterSummaryDTO,
  VisibilityZoneSummaryDTO,
  ZoneReadDetailDTO,
  ZoneReadSummaryDTO,
  ZoneReadRuntimeDTO
} from "../../../shared/dto/index.js";
import { ApiError } from "./errors.js";
import { projectEncounterVisibilitySlice } from "./encounterRuntimeService.js";
import { mapQuestSummary } from "./questReadService.js";
import { listZones } from "./zoneService.js";

function makeEntityRef(entityType: "place" | "zone", entityId: string, layerId?: string) {
  return {
    entityType,
    entityId,
    layerId
  } as const;
}

function buildMeta(layerId: string) {
  return {
    serverTime: new Date().toISOString(),
    evalId: null,
    layerId,
    clientSeqEcho: null,
    warnings: []
  };
}

function normalizePlayerPosition(input: { lat?: number; lng?: number }): Coordinates | undefined {
  return input.lat !== undefined && input.lng !== undefined
    ? {
        latitude: input.lat,
        longitude: input.lng
      }
    : undefined;
}

function toPresenceState(zone: ZoneSummary): ZoneReadRuntimeDTO["presenceState"] {
  if (zone.status === "inside") {
    return "inside";
  }
  if (zone.status === "nearby") {
    return "nearby";
  }
  if (zone.status === "completed") {
    return "completed";
  }
  return "outside";
}

function mapZoneTiming(zone: ZoneSummary): ZoneReadSummaryDTO["timing"] {
  return {
    lifecycle: zone.lifecycle,
    startsAt: zone.activeFrom,
    endsAt: zone.activeUntil,
    timeRemainingSec: zone.endsInSeconds ?? null
  };
}

function mapZoneLootPreview(zone: ZoneSummary): ZoneReadSummaryDTO["lootPreview"] {
  return {
    lootTier: zone.lootTier,
    lootTable: zone.lootTable,
    dropRatePct: zone.dropRatePct,
    pinXpTotal: zone.pinXpTotal ?? 0
  };
}

function toVisibilityZone(zone: ZoneSummary, stakeUsd: number): VisibilityZoneSummaryDTO {
  const gatingReasons = [
    ...(!zone.isLive ? (["zone_inactive"] as const) : []),
    ...(zone.minStakeUsd > stakeUsd ? (["stake_required"] as const) : [])
  ];

  return {
    zoneId: zone.zoneId,
    name: zone.name,
    slug: zone.slug,
    placeRef: zone.placeId ? makeEntityRef("place", zone.placeId) : null,
    lat: zone.latitude,
    lng: zone.longitude,
    radius: zone.radius,
    lifecycle: zone.lifecycle,
    isLive: zone.isLive,
    sizeTier: zone.sizeTier,
    zoneKind: zone.zoneKind,
    questCount: zone.quests.length,
    lootTier: zone.lootTier,
    distanceMeters: zone.distanceMeters ?? null,
    status: zone.status ?? null,
    gating: {
      isGated: gatingReasons.length > 0,
      reasons: gatingReasons,
      unlockHint: gatingReasons.includes("stake_required")
        ? `Stake at least $${zone.minStakeUsd.toFixed(0)} to fully engage this zone.`
        : gatingReasons.includes("zone_inactive")
          ? "This zone is not currently live."
          : null
    },
    affordances: {
      canOpen: true,
      canTrack: true,
      canEngage: false,
      canResolve: false,
      canClaim: false,
      canAbandon: false,
      canNavigate: true,
      canFollow: false,
      canReview: true
    }
  };
}

async function loadStakeUsd(db: DatabaseAdapter, walletAddress?: string) {
  if (!walletAddress) {
    return 0;
  }

  const result = await db.query<{ staked_usd: string | number }>(
    `
      SELECT staked_usd
      FROM staking_positions
      WHERE wallet_address = $1
      LIMIT 1
    `,
    [walletAddress]
  );

  return result.rows[0] ? Number(result.rows[0].staked_usd) : 0;
}

function mapZoneRuntime(zone: ZoneSummary, stakeUsd: number): ZoneReadRuntimeDTO {
  const gatingReasons = [
    ...(!zone.isLive ? (["zone_inactive"] as const) : []),
    ...(zone.minStakeUsd > stakeUsd ? (["stake_required"] as const) : [])
  ];

  return {
    availabilityState: !zone.isLive ? "inactive" : gatingReasons.length > 0 ? "gated" : "active",
    presenceState: toPresenceState(zone),
    gating: {
      isGated: gatingReasons.length > 0,
      reasons: gatingReasons,
      unlockHint: gatingReasons.includes("stake_required")
        ? `Stake at least $${zone.minStakeUsd.toFixed(0)} to fully engage this zone.`
        : gatingReasons.includes("zone_inactive")
          ? "This zone is not currently live."
          : null
    },
    distanceMeters: zone.distanceMeters ?? null
  };
}

async function projectVisibleEncountersByZone(
  db: DatabaseAdapter,
  input: {
    zones: ZoneSummary[];
    walletAddress?: string;
    playerPosition?: Coordinates;
    stakeUsd: number;
  }
): Promise<Map<string, VisibilityEncounterSummaryDTO[]>> {
  const encountersByZoneId = new Map<string, VisibilityEncounterSummaryDTO[]>();
  for (const zone of input.zones) {
    encountersByZoneId.set(zone.zoneId, []);
  }

  if (!input.walletAddress || input.zones.length === 0) {
    return encountersByZoneId;
  }

  const projected = await projectEncounterVisibilitySlice(db, {
    layerId: input.zones[0]!.layerId,
    walletAddress: input.walletAddress,
    playerPosition: input.playerPosition,
    zones: input.zones.map((zone) => toVisibilityZone(zone, input.stakeUsd))
  });

  for (const encounter of projected) {
    if (encounter.sourceRef?.entityType !== "zone") {
      continue;
    }
    const zoneId = encounter.sourceRef.entityId;
    const existing = encountersByZoneId.get(zoneId) ?? [];
    existing.push(encounter);
    encountersByZoneId.set(zoneId, existing);
  }

  return encountersByZoneId;
}

function mapZoneSummary(
  zone: ZoneSummary,
  stakeUsd: number,
  visibleEncounterCount: number
): ZoneReadSummaryDTO {
  return {
    ref: makeEntityRef("zone", zone.zoneId, zone.layerId),
    zoneId: zone.zoneId,
    layerId: zone.layerId,
    name: zone.name,
    slug: zone.slug,
    zoneKind: zone.zoneKind,
    placeRef: zone.placeId ? makeEntityRef("place", zone.placeId) : null,
    location: {
      lat: zone.latitude,
      lng: zone.longitude
    },
    radius: zone.radius,
    sizeTier: zone.sizeTier,
    timing: mapZoneTiming(zone),
    runtime: mapZoneRuntime(zone, stakeUsd),
    lootPreview: mapZoneLootPreview(zone),
    activeQuestCount: zone.quests.length,
    visibleEncounterCount,
    createdAt: zone.createdAt
  };
}

function mapZoneDetail(
  zone: ZoneSummary,
  stakeUsd: number,
  linkedEncounters: VisibilityEncounterSummaryDTO[]
): ZoneReadDetailDTO {
  return {
    ...mapZoneSummary(zone, stakeUsd, linkedEncounters.length),
    linkedQuests: zone.quests.map(mapQuestSummary),
    linkedEncounters
  };
}

function matchesZoneQuery(zone: ZoneSummary, query?: string) {
  if (!query?.trim()) {
    return true;
  }

  const needle = query.trim().toLowerCase();
  return [zone.name, zone.slug, zone.district ?? "", zone.eventTag ?? "", zone.zoneKind]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export async function buildV2ZoneListResponse(
  db: DatabaseAdapter,
  input: {
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
    query?: string;
    availability?: ZoneReadRuntimeDTO["availabilityState"];
    placeId?: string;
    zoneKind?: ZoneSummary["zoneKind"];
    limit?: number;
  }
): Promise<V2ZoneListResponseDTO> {
  const playerPosition = normalizePlayerPosition(input);
  const layerId = input.layerId ?? "core";
  const stakeUsd = await loadStakeUsd(db, input.walletAddress);
  const { zones } = await listZones(db, input.walletAddress, playerPosition, layerId);

  const filteredZones = zones.filter((zone) => {
    if (input.placeId && zone.placeId !== input.placeId) {
      return false;
    }
    if (input.zoneKind && zone.zoneKind !== input.zoneKind) {
      return false;
    }
    if (!matchesZoneQuery(zone, input.query)) {
      return false;
    }
    return true;
  });

  const encountersByZoneId = await projectVisibleEncountersByZone(db, {
    zones: filteredZones,
    walletAddress: input.walletAddress,
    playerPosition,
    stakeUsd
  });

  let summaries = filteredZones.map((zone) =>
    mapZoneSummary(zone, stakeUsd, encountersByZoneId.get(zone.zoneId)?.length ?? 0)
  );

  if (input.availability) {
    summaries = summaries.filter((zone) => zone.runtime.availabilityState === input.availability);
  }

  if (input.limit !== undefined) {
    summaries = summaries.slice(0, input.limit);
  }

  return {
    meta: buildMeta(layerId),
    count: summaries.length,
    zones: summaries
  };
}

export async function buildV2ZoneReadResponse(
  db: DatabaseAdapter,
  input: {
    zoneId: string;
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
  }
): Promise<V2ZoneReadResponseDTO> {
  const playerPosition = normalizePlayerPosition(input);
  const layerId = input.layerId ?? "core";
  const stakeUsd = await loadStakeUsd(db, input.walletAddress);
  const { zones } = await listZones(db, input.walletAddress, playerPosition, layerId);
  const zone = zones.find((entry) => entry.zoneId === input.zoneId);
  if (!zone) {
    throw new ApiError(404, "Zone not found.");
  }

  const encountersByZoneId = await projectVisibleEncountersByZone(db, {
    zones: [zone],
    walletAddress: input.walletAddress,
    playerPosition,
    stakeUsd
  });

  const detail = mapZoneDetail(zone, stakeUsd, encountersByZoneId.get(zone.zoneId) ?? []);

  return {
    meta: buildMeta(zone.layerId),
    zone: detail
  };
}
