import { randomUUID } from "node:crypto";

import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import type { ExternalPlaceOverlayPayload } from "./externalPlaceOverlayAdapter.js";
import { normalizeDbTimestamp } from "./questRuntimeService.js";

const externalOverlaySchema = z.object({
  placeId: z.string().nullable().optional(),
  placeKey: z.string().nullable().optional(),
  followable: z
    .object({
      enabled: z.boolean().nullable().optional(),
      slug: z.string().nullable().optional()
    })
    .optional(),
  followerCount: z.number().int().nonnegative().nullable().optional(),
  recentActivityAt: z.string().datetime().nullable().optional(),
  postCount: z.number().int().nonnegative().nullable().optional(),
  collectionCount: z.number().int().nonnegative().nullable().optional(),
  latestMediaPreview: z.unknown().nullable().optional(),
  curatorRefs: z.array(z.unknown()).optional(),
  hasExternalFeed: z.boolean().nullable().optional(),
  externalSurfaceHints: z.unknown().optional(),
  source: z.string().nullable().optional(),
  updatedAt: z.string().datetime().nullable().optional()
});

const externalOverlayBulkSchema = z.object({
  items: z.array(z.unknown()),
  count: z.number().int().nonnegative().optional(),
  source: z.string().nullable().optional(),
  generatedAt: z.string().datetime().nullable().optional(),
  maxUpdatedAt: z.string().datetime().nullable().optional()
});

type ExternalOverlayFetchResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

type ExternalOverlayFetcher = (
  input: string,
  init?: { method?: string; headers?: Record<string, string> }
) => Promise<ExternalOverlayFetchResponse>;

interface PlaceIdentityRow {
  place_id: string;
  place_key: string;
}

interface ExternalOverlayRefreshCheckpointRow {
  source_name: string;
  last_successful_max_updated_at: string | Date | null;
  last_refresh_attempted_at: string | Date | null;
  last_refresh_completed_at: string | Date | null;
  last_generated_at: string | Date | null;
  last_result_status: "success" | "partial" | "failed" | null;
  last_error: string | null;
}

export interface RefreshExternalPlaceOverlayOptions {
  placeId: string;
  baseUrl?: string;
  fetcher?: ExternalOverlayFetcher;
}

export interface RefreshExternalPlaceOverlayResult {
  placeId: string;
  placeKey: string;
  fetchPath: "placeId" | "placeKey";
  snapshotId: string;
  importedOverlay: ExternalPlaceOverlayPayload;
}

export interface RefreshExternalPlaceOverlayBulkOptions {
  sourceName?: string;
  baseUrl?: string;
  fetcher?: ExternalOverlayFetcher;
  updatedAfter?: string | null;
  limit?: number | null;
}

export interface RefreshExternalPlaceOverlayBulkResult {
  sourceName: string;
  fetchedCount: number;
  importedCount: number;
  skippedCount: number;
  invalidCount: number;
  checkpointBefore: string | null;
  checkpointAfter: string | null;
  generatedAt: string | null;
  maxUpdatedAt: string | null;
  attemptedAt: string;
  completedAt: string;
  partial: boolean;
}

function resolveBaseUrl(input?: string) {
  return input ?? process.env.MAP_FOLLOW_BASE_URL ?? null;
}

function resolveFetcher(input?: ExternalOverlayFetcher): ExternalOverlayFetcher {
  if (input) {
    return input;
  }
  if (typeof fetch !== "function") {
    throw new Error("No external overlay fetcher available.");
  }
  return (url, init) => fetch(url, init) as Promise<ExternalOverlayFetchResponse>;
}

async function loadPlaceIdentity(db: DatabaseAdapter, placeId: string) {
  const result = await db.query<PlaceIdentityRow>(
    `
      SELECT place_id, place_key
      FROM places
      WHERE place_id = $1
        AND is_enabled = TRUE
      LIMIT 1
    `,
    [placeId]
  );

  return result.rows[0] ?? null;
}

async function loadEnabledPlaceIdentities(db: DatabaseAdapter) {
  const result = await db.query<PlaceIdentityRow>(
    `
      SELECT place_id, place_key
      FROM places
      WHERE is_enabled = TRUE
    `
  );

  const byPlaceId = new Map<string, PlaceIdentityRow>();
  const byPlaceKey = new Map<string, PlaceIdentityRow>();
  for (const row of result.rows) {
    byPlaceId.set(row.place_id, row);
    byPlaceKey.set(row.place_key, row);
  }

  return {
    byPlaceId,
    byPlaceKey
  };
}

async function loadRefreshCheckpoint(db: DatabaseAdapter, sourceName: string) {
  const result = await db.query<ExternalOverlayRefreshCheckpointRow>(
    `
      SELECT
        source_name,
        last_successful_max_updated_at,
        last_refresh_attempted_at,
        last_refresh_completed_at,
        last_generated_at,
        last_result_status,
        last_error
      FROM external_place_overlay_refresh_checkpoints
      WHERE source_name = $1
      LIMIT 1
    `,
    [sourceName]
  );

  return result.rows[0] ?? null;
}

async function upsertRefreshCheckpoint(
  db: DatabaseAdapter,
  input: {
    sourceName: string;
    lastSuccessfulMaxUpdatedAt?: string | null;
    lastRefreshAttemptedAt?: string | null;
    lastRefreshCompletedAt?: string | null;
    lastGeneratedAt?: string | null;
    lastResultStatus?: "success" | "partial" | "failed" | null;
    lastError?: string | null;
  }
) {
  await db.query(
    `
      INSERT INTO external_place_overlay_refresh_checkpoints (
        source_name,
        last_successful_max_updated_at,
        last_refresh_attempted_at,
        last_refresh_completed_at,
        last_generated_at,
        last_result_status,
        last_error
      )
      VALUES (
        $1,
        $2::timestamptz,
        $3::timestamptz,
        $4::timestamptz,
        $5::timestamptz,
        $6,
        $7
      )
      ON CONFLICT (source_name) DO UPDATE
      SET last_successful_max_updated_at = $2::timestamptz,
          last_refresh_attempted_at = $3::timestamptz,
          last_refresh_completed_at = $4::timestamptz,
          last_generated_at = $5::timestamptz,
          last_result_status = $6,
          last_error = $7
    `,
    [
      input.sourceName,
      input.lastSuccessfulMaxUpdatedAt ?? null,
      input.lastRefreshAttemptedAt ?? null,
      input.lastRefreshCompletedAt ?? null,
      input.lastGeneratedAt ?? null,
      input.lastResultStatus ?? null,
      input.lastError ?? null
    ]
  );
}

function normalizeLatestMediaPreview(value: unknown): ExternalPlaceOverlayPayload["latestMediaPreview"] {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const mediaKind =
    record.mediaKind === "image" || record.mediaKind === "video"
      ? record.mediaKind
      : record.mediaType === "image" || record.mediaType === "video"
        ? record.mediaType
        : null;
  const urlValue = record.url ?? record.mediaUrl ?? null;
  const thumbnailUrlValue = record.thumbnailUrl ?? null;

  if (mediaKind === null && urlValue === null && thumbnailUrlValue === null) {
    return null;
  }

  return {
    mediaKind,
    url: urlValue === null || urlValue === undefined ? null : String(urlValue),
    thumbnailUrl:
      thumbnailUrlValue === null || thumbnailUrlValue === undefined ? null : String(thumbnailUrlValue)
  };
}

function normalizeCuratorRefs(value: unknown): ExternalPlaceOverlayPayload["curatorRefs"] {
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
      if (record.entityId) {
        return {
          entityType: "profile" as const,
          entityId: String(record.entityId),
          layerId: record.layerId === null || record.layerId === undefined ? undefined : String(record.layerId)
        };
      }
      if (record.userId) {
        return {
          entityType: "profile" as const,
          entityId: String(record.userId)
        };
      }
      return null;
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

function normalizeSurfaceHints(value: unknown) {
  if (Array.isArray(value)) {
    return [...new Set(value.map((entry) => String(entry)))];
  }
  if (!value || typeof value !== "object") {
    return [];
  }

  const record = value as Record<string, unknown>;
  const surfaces = Array.isArray(record.surfaces) ? record.surfaces.map((entry) => String(entry)) : [];
  const topicSlugs = Array.isArray(record.primaryTopicSlugs)
    ? record.primaryTopicSlugs.map((entry) => `topic:${String(entry)}`)
    : [];
  const sampleTags = Array.isArray(record.sampleTags)
    ? record.sampleTags.map((entry) => `tag:${String(entry)}`)
    : [];

  return [...new Set([...surfaces, ...topicSlugs, ...sampleTags])];
}

function normalizeFetchedPayload(
  payload: z.infer<typeof externalOverlaySchema>,
  identity: PlaceIdentityRow,
  envelopeSource?: string | null
): ExternalPlaceOverlayPayload {
  return {
    placeId: payload.placeId ?? identity.place_id,
    placeKey: payload.placeKey ?? identity.place_key,
    followable: {
      enabled: payload.followable?.enabled ?? null,
      slug: payload.followable?.slug ?? null
    },
    followerCount: payload.followerCount ?? null,
    recentActivityAt: payload.recentActivityAt ?? null,
    postCount: payload.postCount ?? null,
    collectionCount: payload.collectionCount ?? null,
    latestMediaPreview: normalizeLatestMediaPreview(payload.latestMediaPreview),
    curatorRefs: normalizeCuratorRefs(payload.curatorRefs),
    hasExternalFeed: payload.hasExternalFeed ?? null,
    externalSurfaceHints: normalizeSurfaceHints(payload.externalSurfaceHints),
    source: payload.source ?? envelopeSource ?? "map-follow-overlay",
    updatedAt: payload.updatedAt ?? new Date().toISOString()
  };
}

async function fetchOverlayByUrl(
  fetcher: ExternalOverlayFetcher,
  url: string
): Promise<{ status: number; payload?: unknown }> {
  const response = await fetcher(url, {
    method: "GET",
    headers: {
      accept: "application/json"
    }
  });

  if (!response.ok) {
    return {
      status: response.status
    };
  }

  return {
    status: response.status,
    payload: await response.json()
  };
}

async function fetchExternalOverlayPayload(
  identity: PlaceIdentityRow,
  input: {
    baseUrl: string;
    fetcher: ExternalOverlayFetcher;
  }
): Promise<{ payload: ExternalPlaceOverlayPayload; fetchPath: "placeId" | "placeKey" }> {
  const baseUrl = input.baseUrl.replace(/\/+$/, "");
  const byIdResult = await fetchOverlayByUrl(
    input.fetcher,
    `${baseUrl}/api/places/${encodeURIComponent(identity.place_id)}/overlay`
  );
  if (byIdResult.payload !== undefined) {
    const parsed = externalOverlaySchema.parse(byIdResult.payload);
    return {
      payload: normalizeFetchedPayload(parsed, identity),
      fetchPath: "placeId"
    };
  }

  if (byIdResult.status !== 404) {
    throw new Error(`External overlay fetch failed for placeId with status ${byIdResult.status}.`);
  }

  const byKeyResult = await fetchOverlayByUrl(
    input.fetcher,
    `${baseUrl}/api/places/by-key/${encodeURIComponent(identity.place_key)}/overlay`
  );
  if (byKeyResult.payload !== undefined) {
    const parsed = externalOverlaySchema.parse(byKeyResult.payload);
    return {
      payload: normalizeFetchedPayload(parsed, identity),
      fetchPath: "placeKey"
    };
  }

  throw new Error(
    `External overlay fetch failed for placeId and placeKey with status ${byKeyResult.status}.`
  );
}

async function fetchExternalOverlayBulkPayload(
  input: {
    baseUrl: string;
    fetcher: ExternalOverlayFetcher;
    updatedAfter?: string | null;
    limit?: number | null;
  }
) {
  const baseUrl = input.baseUrl.replace(/\/+$/, "");
  const searchParams = new URLSearchParams();
  if (input.updatedAfter) {
    searchParams.set("updatedAfter", input.updatedAfter);
  }
  if (input.limit != null) {
    searchParams.set("limit", String(input.limit));
  }

  const query = searchParams.toString();
  const result = await fetchOverlayByUrl(
    input.fetcher,
    `${baseUrl}/api/place-overlays${query ? `?${query}` : ""}`
  );

  if (result.payload === undefined) {
    throw new Error(`External bulk overlay fetch failed with status ${result.status}.`);
  }

  return externalOverlayBulkSchema.parse(result.payload);
}

function resolveBulkOverlayIdentity(
  payload: z.infer<typeof externalOverlaySchema>,
  identities: {
    byPlaceId: Map<string, PlaceIdentityRow>;
    byPlaceKey: Map<string, PlaceIdentityRow>;
  }
) {
  if (payload.placeId && identities.byPlaceId.has(payload.placeId)) {
    return identities.byPlaceId.get(payload.placeId) ?? null;
  }
  if (payload.placeKey && identities.byPlaceKey.has(payload.placeKey)) {
    return identities.byPlaceKey.get(payload.placeKey) ?? null;
  }
  return null;
}

async function upsertExternalOverlaySnapshot(
  db: DatabaseAdapter,
  identity: PlaceIdentityRow,
  payload: ExternalPlaceOverlayPayload
) {
  const existingResult = await db.query<{ snapshot_id: string }>(
    `
      SELECT snapshot_id
      FROM external_place_overlay_snapshots
      WHERE place_id = $1
         OR place_key = $2
      ORDER BY updated_at DESC, snapshot_id DESC
      LIMIT 1
    `,
    [identity.place_id, identity.place_key]
  );

  const snapshotId = existingResult.rows[0]?.snapshot_id ?? randomUUID();
  const normalizedUpdatedAt = payload.updatedAt ?? new Date().toISOString();

  if (existingResult.rows[0]) {
    await db.query(
      `
        UPDATE external_place_overlay_snapshots
        SET place_id = $2,
            place_key = $3,
            followable_enabled = $4,
            followable_slug = $5,
            follower_count = $6,
            recent_activity_at = $7::timestamptz,
            post_count = $8,
            collection_count = $9,
            latest_media_preview_json = $10::jsonb,
            curator_refs_json = $11::jsonb,
            has_external_feed = $12,
            external_surface_hints = $13::jsonb,
            source = $14,
            updated_at = $15::timestamptz
        WHERE snapshot_id = $1
      `,
      [
        snapshotId,
        identity.place_id,
        identity.place_key,
        payload.followable.enabled,
        payload.followable.slug,
        payload.followerCount,
        payload.recentActivityAt,
        payload.postCount,
        payload.collectionCount,
        JSON.stringify(payload.latestMediaPreview),
        JSON.stringify(payload.curatorRefs),
        payload.hasExternalFeed,
        JSON.stringify(payload.externalSurfaceHints),
        payload.source,
        normalizedUpdatedAt
      ]
    );
    return snapshotId;
  }

  await db.query(
    `
      INSERT INTO external_place_overlay_snapshots (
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
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7::timestamptz, $8, $9,
        $10::jsonb, $11::jsonb, $12, $13::jsonb, $14, $15::timestamptz
      )
    `,
    [
      snapshotId,
      identity.place_id,
      identity.place_key,
      payload.followable.enabled,
      payload.followable.slug,
      payload.followerCount,
      payload.recentActivityAt,
      payload.postCount,
      payload.collectionCount,
      JSON.stringify(payload.latestMediaPreview),
      JSON.stringify(payload.curatorRefs),
      payload.hasExternalFeed,
      JSON.stringify(payload.externalSurfaceHints),
      payload.source,
      normalizedUpdatedAt
    ]
  );

  return snapshotId;
}

async function runInTransaction<T>(db: DatabaseAdapter, work: () => Promise<T>) {
  await db.query("BEGIN");
  try {
    const result = await work();
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

export async function refreshExternalPlaceOverlay(
  db: DatabaseAdapter,
  input: RefreshExternalPlaceOverlayOptions
): Promise<RefreshExternalPlaceOverlayResult> {
  const identity = await loadPlaceIdentity(db, input.placeId);
  if (!identity) {
    throw new Error("Place not found for external overlay refresh.");
  }

  const baseUrl = resolveBaseUrl(input.baseUrl);
  if (!baseUrl) {
    throw new Error("MAP_FOLLOW_BASE_URL is not configured.");
  }

  const fetcher = resolveFetcher(input.fetcher);
  const fetched = await fetchExternalOverlayPayload(identity, {
    baseUrl,
    fetcher
  });

  const snapshotId = await upsertExternalOverlaySnapshot(db, identity, fetched.payload);
  return {
    placeId: identity.place_id,
    placeKey: identity.place_key,
    fetchPath: fetched.fetchPath,
    snapshotId,
    importedOverlay: {
      ...fetched.payload,
      updatedAt: normalizeDbTimestamp(fetched.payload.updatedAt) ?? fetched.payload.updatedAt
    }
  };
}

export async function refreshExternalPlaceOverlaysBulk(
  db: DatabaseAdapter,
  input: RefreshExternalPlaceOverlayBulkOptions = {}
): Promise<RefreshExternalPlaceOverlayBulkResult> {
  const sourceName = input.sourceName ?? "map-follow";
  const attemptedAt = new Date().toISOString();
  const checkpoint = await loadRefreshCheckpoint(db, sourceName);
  const checkpointBefore = normalizeDbTimestamp(checkpoint?.last_successful_max_updated_at) ?? null;

  await upsertRefreshCheckpoint(db, {
    sourceName,
    lastSuccessfulMaxUpdatedAt: checkpointBefore,
    lastRefreshAttemptedAt: attemptedAt,
    lastRefreshCompletedAt: normalizeDbTimestamp(checkpoint?.last_refresh_completed_at) ?? null,
    lastGeneratedAt: normalizeDbTimestamp(checkpoint?.last_generated_at) ?? null,
    lastResultStatus: checkpoint?.last_result_status ?? null,
    lastError: checkpoint?.last_error ?? null
  });

  try {
    const baseUrl = resolveBaseUrl(input.baseUrl);
    if (!baseUrl) {
      throw new Error("MAP_FOLLOW_BASE_URL is not configured.");
    }

    const fetcher = resolveFetcher(input.fetcher);
    const effectiveUpdatedAfter = input.updatedAfter ?? checkpointBefore;
    const bulkPayload = await fetchExternalOverlayBulkPayload({
      baseUrl,
      fetcher,
      updatedAfter: effectiveUpdatedAfter,
      limit: input.limit ?? null
    });
    const identities = await loadEnabledPlaceIdentities(db);
    const validRows: Array<{
      identity: PlaceIdentityRow;
      payload: ExternalPlaceOverlayPayload;
    }> = [];
    let invalidCount = 0;
    let skippedCount = 0;

    for (const entry of bulkPayload.items) {
      const parsed = externalOverlaySchema.safeParse(entry);
      if (!parsed.success) {
        invalidCount += 1;
        continue;
      }

      const identity = resolveBulkOverlayIdentity(parsed.data, identities);
      if (!identity) {
        skippedCount += 1;
        continue;
      }

      validRows.push({
        identity,
        payload: normalizeFetchedPayload(parsed.data, identity, bulkPayload.source ?? null)
      });
    }

    await runInTransaction(db, async () => {
      for (const row of validRows) {
        await upsertExternalOverlaySnapshot(db, row.identity, row.payload);
      }
    });

    const completedAt = new Date().toISOString();
    const partial = invalidCount > 0;
    const checkpointAfter =
      !partial && bulkPayload.maxUpdatedAt
        ? bulkPayload.maxUpdatedAt
        : checkpointBefore;

    await upsertRefreshCheckpoint(db, {
      sourceName,
      lastSuccessfulMaxUpdatedAt: checkpointAfter,
      lastRefreshAttemptedAt: attemptedAt,
      lastRefreshCompletedAt: completedAt,
      lastGeneratedAt: bulkPayload.generatedAt ?? null,
      lastResultStatus: partial ? "partial" : "success",
      lastError: partial ? `${invalidCount} bulk overlay item(s) were skipped as invalid.` : null
    });

    return {
      sourceName,
      fetchedCount: bulkPayload.items.length,
      importedCount: validRows.length,
      skippedCount,
      invalidCount,
      checkpointBefore,
      checkpointAfter,
      generatedAt: bulkPayload.generatedAt ?? null,
      maxUpdatedAt: bulkPayload.maxUpdatedAt ?? null,
      attemptedAt,
      completedAt,
      partial
    };
  } catch (error) {
    const completedAt = new Date().toISOString();
    await upsertRefreshCheckpoint(db, {
      sourceName,
      lastSuccessfulMaxUpdatedAt: checkpointBefore,
      lastRefreshAttemptedAt: attemptedAt,
      lastRefreshCompletedAt: completedAt,
      lastGeneratedAt: normalizeDbTimestamp(checkpoint?.last_generated_at) ?? null,
      lastResultStatus: "failed",
      lastError: error instanceof Error ? error.message : String(error)
    });
    throw error;
  }
}
