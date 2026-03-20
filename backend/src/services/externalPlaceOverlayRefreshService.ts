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
  latestMediaPreview: z
    .object({
      mediaKind: z.enum(["image", "video"]).nullable().optional(),
      url: z.string().url().nullable().optional(),
      thumbnailUrl: z.string().url().nullable().optional()
    })
    .nullable()
    .optional(),
  curatorRefs: z
    .array(
      z.union([
        z.string(),
        z.object({
          entityType: z.literal("profile").optional(),
          entityId: z.string(),
          layerId: z.string().optional()
        })
      ])
    )
    .optional(),
  hasExternalFeed: z.boolean().nullable().optional(),
  externalSurfaceHints: z.array(z.string()).optional(),
  source: z.string().nullable().optional(),
  updatedAt: z.string().datetime().nullable().optional()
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

function normalizeFetchedPayload(
  payload: z.infer<typeof externalOverlaySchema>,
  identity: PlaceIdentityRow
): ExternalPlaceOverlayPayload {
  const curatorRefs = (payload.curatorRefs ?? [])
    .map((entry) => {
      if (typeof entry === "string") {
        return {
          entityType: "profile" as const,
          entityId: entry
        };
      }
      return {
        entityType: "profile" as const,
        entityId: entry.entityId,
        layerId: entry.layerId
      };
    });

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
    latestMediaPreview: payload.latestMediaPreview
      ? {
          mediaKind: payload.latestMediaPreview.mediaKind ?? null,
          url: payload.latestMediaPreview.url ?? null,
          thumbnailUrl: payload.latestMediaPreview.thumbnailUrl ?? null
        }
      : null,
    curatorRefs,
    hasExternalFeed: payload.hasExternalFeed ?? null,
    externalSurfaceHints: payload.externalSurfaceHints ?? [],
    source: payload.source ?? "map-follow-overlay",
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
