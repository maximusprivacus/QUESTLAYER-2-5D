import type { DatabaseAdapter, PlaceSummary } from "../types/domain.js";
import { normalizeDbTimestamp } from "./questRuntimeService.js";

export interface ExternalPlaceOverlayPayload {
  placeId: string | null;
  placeKey: string | null;
  followable: {
    enabled: boolean | null;
    slug: string | null;
  };
  followerCount: number | null;
  recentActivityAt: string | null;
  postCount: number | null;
  collectionCount: number | null;
  latestMediaPreview: {
    mediaKind: "image" | "video" | null;
    url: string | null;
    thumbnailUrl: string | null;
  } | null;
  curatorRefs: Array<{
    entityType: "profile";
    entityId: string;
    layerId?: string;
  }>;
  hasExternalFeed: boolean | null;
  externalSurfaceHints: string[];
  source: string | null;
  updatedAt: string | null;
}

interface ExternalPlaceOverlayRow {
  snapshot_id: string;
  place_id: string | null;
  place_key: string | null;
  followable_enabled: boolean | null;
  followable_slug: string | null;
  follower_count: number | string | null;
  recent_activity_at: string | Date | null;
  post_count: number | string | null;
  collection_count: number | string | null;
  latest_media_preview_json: Record<string, unknown> | null;
  curator_refs_json: unknown;
  has_external_feed: boolean | null;
  external_surface_hints: unknown;
  source: string;
  updated_at: string | Date | null;
}

function mapLatestMediaPreview(
  value: Record<string, unknown> | null
): ExternalPlaceOverlayPayload["latestMediaPreview"] {
  if (!value) {
    return null;
  }

  return {
    mediaKind: value.mediaKind === "image" || value.mediaKind === "video" ? value.mediaKind : null,
    url: value.url === null || value.url === undefined ? null : String(value.url),
    thumbnailUrl:
      value.thumbnailUrl === null || value.thumbnailUrl === undefined
        ? null
        : String(value.thumbnailUrl)
  };
}

function mapCuratorRefs(value: unknown): ExternalPlaceOverlayPayload["curatorRefs"] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => {
      if (typeof entry === "string") {
        return {
          entityType: "profile" as const,
          entityId: entry
        };
      }
      if (!entry || typeof entry !== "object") {
        return null;
      }
      const record = entry as Record<string, unknown>;
      if (!record.entityId) {
        return null;
      }
      return {
        entityType: "profile" as const,
        entityId: String(record.entityId),
        layerId: record.layerId === null || record.layerId === undefined ? undefined : String(record.layerId)
      };
    })
    .filter(
      (
        entry
      ): entry is {
        entityType: "profile";
        entityId: string;
        layerId?: string;
      } => entry !== null
    );
}

function mapSurfaceHints(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry)) : [];
}

function mapRowToPayload(row: ExternalPlaceOverlayRow): ExternalPlaceOverlayPayload {
  return {
    placeId: row.place_id,
    placeKey: row.place_key,
    followable: {
      enabled: row.followable_enabled,
      slug: row.followable_slug
    },
    followerCount:
      row.follower_count === null || row.follower_count === undefined
        ? null
        : Number(row.follower_count),
    recentActivityAt: normalizeDbTimestamp(row.recent_activity_at),
    postCount: row.post_count === null || row.post_count === undefined ? null : Number(row.post_count),
    collectionCount:
      row.collection_count === null || row.collection_count === undefined
        ? null
        : Number(row.collection_count),
    latestMediaPreview: mapLatestMediaPreview(row.latest_media_preview_json),
    curatorRefs: mapCuratorRefs(row.curator_refs_json),
    hasExternalFeed: row.has_external_feed,
    externalSurfaceHints: mapSurfaceHints(row.external_surface_hints),
    source: row.source ?? null,
    updatedAt: normalizeDbTimestamp(row.updated_at)
  };
}

function buildInClause(values: string[], startIndex: number) {
  const placeholders = values.map((_, index) => `$${startIndex + index}`);
  return {
    clause: `(${placeholders.join(", ")})`,
    nextIndex: startIndex + values.length
  };
}

export async function loadExternalPlaceOverlayMap(
  db: DatabaseAdapter,
  places: Array<Pick<PlaceSummary, "placeId" | "placeKey">>
): Promise<Map<string, ExternalPlaceOverlayPayload>> {
  const overlaysByPlaceId = new Map<string, ExternalPlaceOverlayPayload>();
  if (places.length === 0) {
    return overlaysByPlaceId;
  }

  const placeIds = [...new Set(places.map((place) => place.placeId).filter(Boolean))];
  const placeKeys = [...new Set(places.map((place) => place.placeKey).filter(Boolean))];
  const whereClauses: string[] = [];
  const params: unknown[] = [];
  let nextIndex = 1;

  if (placeIds.length > 0) {
    const clause = buildInClause(placeIds, nextIndex);
    whereClauses.push(`place_id IN ${clause.clause}`);
    params.push(...placeIds);
    nextIndex = clause.nextIndex;
  }
  if (placeKeys.length > 0) {
    const clause = buildInClause(placeKeys, nextIndex);
    whereClauses.push(`place_key IN ${clause.clause}`);
    params.push(...placeKeys);
  }
  if (whereClauses.length === 0) {
    return overlaysByPlaceId;
  }

  const result = await db.query<ExternalPlaceOverlayRow>(
    `
      SELECT
        snapshot_id,
        place_id,
        place_key,
        followable_enabled,
        followable_slug,
        follower_count,
        recent_activity_at,
        post_count,
        collection_count,
        latest_media_preview_json,
        curator_refs_json,
        has_external_feed,
        external_surface_hints,
        source,
        updated_at
      FROM external_place_overlay_snapshots
      WHERE ${whereClauses.join(" OR ")}
      ORDER BY updated_at DESC, snapshot_id DESC
    `,
    params
  );

  for (const place of places) {
    const exactRow = result.rows.find((row) => row.place_id === place.placeId);
    const fallbackRow = !exactRow
      ? result.rows.find((row) => row.place_key !== null && row.place_key === place.placeKey)
      : null;
    const resolved = exactRow ?? fallbackRow;
    if (resolved) {
      overlaysByPlaceId.set(place.placeId, mapRowToPayload(resolved));
    }
  }

  return overlaysByPlaceId;
}
