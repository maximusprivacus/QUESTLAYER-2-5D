import type { DatabaseAdapter } from "../types/domain.js";
import type { V2EncounterListResponseDTO, VisibilityEncounterSummaryDTO } from "../../../shared/dto/index.js";
import { mapEncounterProjectionToSummary, projectEncounterById } from "./encounterRuntimeService.js";

function buildMeta(layerId: string) {
  return {
    serverTime: new Date().toISOString(),
    evalId: null,
    layerId,
    clientSeqEcho: null,
    warnings: []
  };
}

export async function buildV2EncounterListResponse(
  db: DatabaseAdapter,
  input: {
    walletAddress?: string;
    layerId?: string;
    zoneId?: string;
    query?: string;
    availability?: "active" | "gated" | "expired";
    engageable?: boolean;
    cooldownActive?: boolean;
    lat?: number;
    lng?: number;
  }
): Promise<V2EncounterListResponseDTO> {
  const layerId = input.layerId ?? "core";
  if (!input.walletAddress) {
    return {
      meta: buildMeta(layerId),
      count: 0,
      encounters: []
    };
  }

  const playerPosition =
    input.lat !== undefined && input.lng !== undefined
      ? {
          latitude: input.lat,
          longitude: input.lng
        }
      : undefined;

  const rows = await db.query<{ encounter_id: string }>(
    `
      SELECT encounter_id
      FROM encounter_runtime_spawns
      WHERE wallet_address = $1
        AND layer_id = $2
        AND status NOT IN ('despawned', 'expired')
        AND ($3::uuid IS NULL OR source_zone_id = $3::uuid)
      ORDER BY spawned_at DESC
    `,
    [input.walletAddress, layerId, input.zoneId ?? null]
  );

  const projected = (
    await Promise.all(
      rows.rows.map((row) =>
        projectEncounterById(db, {
          encounterId: row.encounter_id,
          walletAddress: input.walletAddress,
          layerId,
          playerPosition
        })
      )
    )
  ).filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  let encounters = projected.map((entry) => ({
    summary: mapEncounterProjectionToSummary(entry.projection, entry.projection.layerId),
    projection: entry.projection,
    zoneName: entry.zone.name
  }));

  if (input.query?.trim()) {
    const normalizedQuery = input.query.trim().toLowerCase();
    encounters = encounters.filter((entry) =>
      [
        entry.summary.encounterKind,
        entry.summary.difficultyLabel ?? "",
        entry.summary.kind,
        entry.zoneName
      ].some((value) => value.toLowerCase().includes(normalizedQuery))
    );
  }

  if (input.availability) {
    encounters = encounters.filter(
      (entry) =>
        (entry.projection.availabilityState === "spawnable"
          ? "active"
          : entry.projection.availabilityState) === input.availability
    );
  }

  if (input.engageable !== undefined) {
    encounters = encounters.filter((entry) => entry.summary.engageable === input.engageable);
  }

  if (input.cooldownActive !== undefined) {
    encounters = encounters.filter(
      (entry) =>
        ((entry.summary.cooldownUntilAt != null) &&
          entry.summary.gating.reasons.includes("cooldown_active")) === input.cooldownActive
    );
  }

  encounters.sort((left, right) => {
    const leftDistance = left.summary.distanceMeters ?? Number.POSITIVE_INFINITY;
    const rightDistance = right.summary.distanceMeters ?? Number.POSITIVE_INFINITY;
    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance;
    }
    return left.summary.encounterId.localeCompare(right.summary.encounterId);
  });

  return {
    meta: buildMeta(layerId),
    count: encounters.length,
    encounters: encounters.map((entry): VisibilityEncounterSummaryDTO => entry.summary)
  };
}
