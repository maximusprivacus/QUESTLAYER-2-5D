import type { Coordinates, DatabaseAdapter, PlaceSummary } from "../types/domain.js";
import type {
  PlaceReadDetailDTO,
  PlaceReadLinkedQuestDTO,
  PlaceReadLinkedZoneDTO,
  PlaceReadSummaryDTO,
  V2PlaceListResponseDTO,
  V2PlaceReadResponseDTO,
} from "../../../shared/dto/index.js";
import { ApiError } from "./errors.js";
import {
  loadExternalPlaceOverlayMap,
  type ExternalPlaceOverlayPayload
} from "./externalPlaceOverlayAdapter.js";
import { distanceBetween } from "./geo.js";
import { mapPlaceSocialMetadata } from "./placeMetaService.js";

function makeEntityRef(entityType: "place" | "zone" | "quest", entityId: string, layerId?: string) {
  return {
    entityType,
    entityId,
    layerId
  } as const;
}

function buildMeta() {
  return {
    serverTime: new Date().toISOString(),
    evalId: null,
    layerId: "canonical",
    clientSeqEcho: null,
    warnings: []
  };
}

function mapPlaceSummary(
  place: PlaceSummary,
  counts: { zones: number; quests: number },
  distanceMeters: number | null = null,
  externalOverlay: ExternalPlaceOverlayPayload | null = null
): PlaceReadSummaryDTO {
  return {
    ref: makeEntityRef("place", place.placeId),
    placeId: place.placeId,
    slug: place.slug,
    name: place.name,
    placeKind: place.placeKind,
    centroid: {
      lat: place.latitude,
      lng: place.longitude
    },
    localityLabel: place.localityLabel,
    regionLabel: place.regionLabel,
    distanceMeters,
    socialMeta: mapPlaceSocialMetadata(place, externalOverlay),
    linkedCounts: counts,
    createdAt: place.createdAt
  };
}

function mapPlaceRow(row: Record<string, unknown>): PlaceSummary {
  return {
    placeId: String(row.place_id),
    placeKey: String(row.place_key),
    slug: String(row.slug),
    name: String(row.name),
    placeKind: String(row.place_kind) as PlaceSummary["placeKind"],
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    localityLabel: row.locality_label ? String(row.locality_label) : null,
    regionLabel: row.region_label ? String(row.region_label) : null,
    description: row.description ? String(row.description) : null,
    displayGeometryGeoJson:
      row.display_geometry_geojson && typeof row.display_geometry_geojson === "object"
        ? (row.display_geometry_geojson as Record<string, unknown>)
        : null,
    followableEnabled: Boolean(row.followable_enabled),
    followableSlug: row.followable_slug ? String(row.followable_slug) : null,
    syncOrigin: row.sync_origin ? String(row.sync_origin) : null,
    externalRefsJson:
      row.external_refs_json && typeof row.external_refs_json === "object"
        ? (row.external_refs_json as Record<string, unknown>)
        : null,
    coverImageUrl: row.cover_image_url ? String(row.cover_image_url) : null,
    activitySummaryJson:
      row.activity_summary_json && typeof row.activity_summary_json === "object"
        ? (row.activity_summary_json as Record<string, unknown>)
        : null,
    isEnabled: Boolean(row.is_enabled),
    createdAt: String(row.created_at)
  };
}

async function getPlaceById(db: DatabaseAdapter, placeId: string) {
  const result = await db.query(
    `
      SELECT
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
        is_enabled,
        created_at
      FROM places
      WHERE place_id = $1
        AND is_enabled = TRUE
      LIMIT 1
    `,
    [placeId]
  );

  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return null;
  }

  const [zoneCountResult, questCountResult] = await Promise.all([
    db.query(
      `
        SELECT COUNT(*)::int AS count
        FROM zones
        WHERE place_id = $1
      `,
      [placeId]
    ),
    db.query(
      `
        SELECT COUNT(*)::int AS count
        FROM quests q
        JOIN zones z ON z.zone_id = q.zone_id
        WHERE z.place_id = $1
          AND q.is_active = TRUE
      `,
      [placeId]
    )
  ]);

  return {
    place: mapPlaceRow(row),
    counts: {
      zones: Number((zoneCountResult.rows[0] as { count?: string | number } | undefined)?.count ?? 0),
      quests: Number((questCountResult.rows[0] as { count?: string | number } | undefined)?.count ?? 0)
    }
  };
}

async function listPlaceCounts(
  db: DatabaseAdapter,
  placeIds: string[]
): Promise<Map<string, { zones: number; quests: number }>> {
  const countsByPlaceId = new Map<string, { zones: number; quests: number }>();
  if (placeIds.length === 0) {
    return countsByPlaceId;
  }

  const [zoneCountsResult, questCountsResult] = await Promise.all([
    db.query<{ place_id: string; count: string | number }>(
      `
        SELECT place_id, COUNT(*)::int AS count
        FROM zones
        WHERE place_id IS NOT NULL
        GROUP BY place_id
      `
    ),
    db.query<{ place_id: string; count: string | number }>(
      `
        SELECT z.place_id, COUNT(*)::int AS count
        FROM quests q
        JOIN zones z ON z.zone_id = q.zone_id
        WHERE z.place_id IS NOT NULL
          AND q.is_active = TRUE
        GROUP BY z.place_id
      `
    )
  ]);

  for (const placeId of placeIds) {
    countsByPlaceId.set(placeId, {
      zones: 0,
      quests: 0
    });
  }

  for (const row of zoneCountsResult.rows) {
    const placeId = String(row.place_id);
    const entry = countsByPlaceId.get(placeId) ?? { zones: 0, quests: 0 };
    entry.zones = Number(row.count ?? 0);
    countsByPlaceId.set(placeId, entry);
  }

  for (const row of questCountsResult.rows) {
    const placeId = String(row.place_id);
    const entry = countsByPlaceId.get(placeId) ?? { zones: 0, quests: 0 };
    entry.quests = Number(row.count ?? 0);
    countsByPlaceId.set(placeId, entry);
  }

  return countsByPlaceId;
}

async function listPlaces(
  db: DatabaseAdapter,
  input: {
    query?: string;
    placeKind?: PlaceSummary["placeKind"];
    region?: string;
    locality?: string;
  }
): Promise<PlaceSummary[]> {
  const params: unknown[] = [];
  const whereClauses = ["is_enabled = TRUE"];

  if (input.placeKind) {
    params.push(input.placeKind);
    whereClauses.push(`place_kind = $${params.length}`);
  }
  if (input.region?.trim()) {
    params.push(input.region.trim().toLowerCase());
    whereClauses.push(`LOWER(COALESCE(region_label, '')) = $${params.length}`);
  }
  if (input.locality?.trim()) {
    params.push(input.locality.trim().toLowerCase());
    whereClauses.push(`LOWER(COALESCE(locality_label, '')) = $${params.length}`);
  }
  if (input.query?.trim()) {
    params.push(`%${input.query.trim().toLowerCase()}%`);
    const placeholder = `$${params.length}`;
    whereClauses.push(
      `(
        LOWER(name) LIKE ${placeholder}
        OR LOWER(slug) LIKE ${placeholder}
        OR LOWER(COALESCE(locality_label, '')) LIKE ${placeholder}
        OR LOWER(COALESCE(region_label, '')) LIKE ${placeholder}
      )`
    );
  }

  const result = await db.query(
    `
      SELECT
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
        is_enabled,
        created_at
      FROM places
      WHERE ${whereClauses.join(" AND ")}
      ORDER BY name ASC
    `,
    params
  );

  return result.rows.map((row) => mapPlaceRow(row as Record<string, unknown>));
}

async function listLinkedZones(
  db: DatabaseAdapter,
  placeId: string
): Promise<PlaceReadLinkedZoneDTO[]> {
  const result = await db.query(
    `
      SELECT zone_id, layer_id, name, slug, zone_kind
      FROM zones
      WHERE place_id = $1
      ORDER BY layer_id ASC, name ASC
    `,
    [placeId]
  );

  return result.rows.map((row) => {
    const typed = row as Record<string, unknown>;
    const zoneId = String(typed.zone_id);
    const layerId = String(typed.layer_id);

    return {
      ref: makeEntityRef("zone", zoneId, layerId),
      zoneId,
      layerId,
      name: String(typed.name),
      slug: String(typed.slug),
      zoneKind: String(typed.zone_kind) as PlaceReadLinkedZoneDTO["zoneKind"]
    };
  });
}

async function listLinkedQuests(
  db: DatabaseAdapter,
  placeId: string
): Promise<PlaceReadLinkedQuestDTO[]> {
  const result = await db.query(
    `
      SELECT
        q.quest_id,
        q.layer_id,
        q.title,
        q.zone_id
      FROM quests q
      JOIN zones z ON z.zone_id = q.zone_id
      WHERE z.place_id = $1
        AND q.is_active = TRUE
      ORDER BY q.layer_id ASC, q.created_at ASC
    `,
    [placeId]
  );

  return result.rows.map((row) => {
    const typed = row as Record<string, unknown>;
    const questId = String(typed.quest_id);
    const layerId = String(typed.layer_id);
    const zoneId = String(typed.zone_id);

    return {
      ref: makeEntityRef("quest", questId, layerId),
      questId,
      layerId,
      title: String(typed.title),
      zoneRef: makeEntityRef("zone", zoneId, layerId)
    };
  });
}

export async function buildV2PlaceReadResponse(
  db: DatabaseAdapter,
  input: { placeId: string }
): Promise<V2PlaceReadResponseDTO> {
  const placeResult = await getPlaceById(db, input.placeId);
  if (!placeResult) {
    throw new ApiError(404, "Place not found.");
  }

  const [relatedZones, relatedQuests, overlayMap] = await Promise.all([
    listLinkedZones(db, input.placeId),
    listLinkedQuests(db, input.placeId),
    loadExternalPlaceOverlayMap(db, [placeResult.place])
  ]);
  const externalOverlay = overlayMap.get(placeResult.place.placeId) ?? null;

  const place: PlaceReadDetailDTO = {
    ...mapPlaceSummary(placeResult.place, placeResult.counts, null, externalOverlay),
    description: placeResult.place.description,
    displayGeometryGeoJson: placeResult.place.displayGeometryGeoJson,
    relatedZones,
    relatedQuests
  };

  return {
    meta: buildMeta(),
    place
  };
}

export async function buildV2PlaceListResponse(
  db: DatabaseAdapter,
  input: {
    query?: string;
    placeKind?: PlaceSummary["placeKind"];
    region?: string;
    locality?: string;
    lat?: number;
    lng?: number;
    limit?: number;
  }
): Promise<V2PlaceListResponseDTO> {
  const playerPosition: Coordinates | undefined =
    input.lat !== undefined && input.lng !== undefined
      ? {
          latitude: input.lat,
          longitude: input.lng
        }
      : undefined;
  const places = await listPlaces(db, input);
  const countsByPlaceId = await listPlaceCounts(
    db,
    places.map((place) => place.placeId)
  );
  const overlayMap = await loadExternalPlaceOverlayMap(db, places);

  let summaries = places.map((place) => {
    const distanceMeters = playerPosition
      ? Number(
          distanceBetween(playerPosition, {
            latitude: place.latitude,
            longitude: place.longitude
          }).toFixed(1)
        )
      : null;

    return mapPlaceSummary(
      place,
      countsByPlaceId.get(place.placeId) ?? { zones: 0, quests: 0 },
      distanceMeters,
      overlayMap.get(place.placeId) ?? null
    );
  });

  summaries.sort((left, right) => {
    if (left.distanceMeters != null && right.distanceMeters != null && left.distanceMeters !== right.distanceMeters) {
      return left.distanceMeters - right.distanceMeters;
    }
    return left.name.localeCompare(right.name);
  });

  if (input.limit !== undefined) {
    summaries = summaries.slice(0, Math.max(0, input.limit));
  }

  return {
    meta: buildMeta(),
    count: summaries.length,
    places: summaries
  };
}
