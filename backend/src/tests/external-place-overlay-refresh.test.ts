import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import {
  refreshExternalPlaceOverlay,
  refreshExternalPlaceOverlaysBulk
} from "../services/externalPlaceOverlayRefreshService.js";
import { listZones } from "../services/zoneService.js";
import type { DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import { createReusableTestDatabase } from "./testDb.js";

const DEFAULT_TEST_WALLET = "0x1111111111111111111111111111111111111111";
const BASE_URL = "https://map-follow.example";

type MockResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

async function getActiveCoreZone(db: DatabaseAdapter): Promise<ZoneSummary> {
  const { zones } = await listZones(db, DEFAULT_TEST_WALLET, {
    latitude: 49.7475,
    longitude: 13.3776
  });
  const zone = zones.find((entry) => entry.layerId === "core" && entry.lifecycle === "active");
  if (!zone) {
    throw new Error("Expected an active core zone for external overlay refresh tests.");
  }
  return zone;
}

async function getEnabledPlaceIdentities(db: DatabaseAdapter): Promise<
  Array<{
    place_id: string;
    place_key: string;
    name: string;
  }>
> {
  const result = await db.query<{
    place_id: string;
    place_key: string;
    name: string;
  }>(
    `
      SELECT place_id, place_key, name
      FROM places
      WHERE is_enabled = TRUE
      ORDER BY name ASC
    `
  );

  return result.rows;
}

function makeJsonResponse(status: number, payload: unknown): MockResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

function normalizeIso(value: string | Date | null | undefined) {
  if (!value) {
    return null;
  }
  return new Date(value).toISOString();
}

describe("external place overlay refresh service", () => {
  let db: DatabaseAdapter;
  let resetDb: () => void;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const harness = await createReusableTestDatabase();
    db = harness.db;
    resetDb = harness.reset;
    app = createApp(db);
  }, 120_000);

  beforeEach(() => {
    resetDb();
  });

  it("imports and upserts external overlay snapshots from placeId lookup", async () => {
    const zone = await getActiveCoreZone(db);
    const fetcher = async (url: string) => {
      if (url === `${BASE_URL}/api/places/${encodeURIComponent(zone.placeId!)}/overlay`) {
        return makeJsonResponse(200, {
          placeId: zone.placeId,
          followable: {
            enabled: true,
            slug: "external-place-alpha"
          },
          followerCount: 21,
          recentActivityAt: "2026-03-20T12:00:00.000Z",
          postCount: 9,
          collectionCount: 3,
          latestMediaPreview: {
            mediaKind: "image",
            url: "https://example.com/media/alpha.jpg",
            thumbnailUrl: "https://example.com/media/alpha-thumb.jpg"
          },
          curatorRefs: ["0xcurator-alpha"],
          hasExternalFeed: true,
          externalSurfaceHints: ["feed"],
          source: "map-follow-live",
          updatedAt: "2026-03-20T12:05:00.000Z"
        });
      }
      return makeJsonResponse(404, {
        error: "Not found"
      });
    };

    const first = await refreshExternalPlaceOverlay(db, {
      placeId: zone.placeId!,
      baseUrl: BASE_URL,
      fetcher
    });
    expect(first.fetchPath).toBe("placeId");
    expect(first.importedOverlay.followable.slug).toBe("external-place-alpha");
    expect(first.importedOverlay.followerCount).toBe(21);

    const firstCount = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM external_place_overlay_snapshots WHERE place_id = $1`,
      [zone.placeId]
    );
    expect(Number(firstCount.rows[0]?.count ?? 0)).toBe(1);

    const second = await refreshExternalPlaceOverlay(db, {
      placeId: zone.placeId!,
      baseUrl: BASE_URL,
      fetcher: async (url: string) => {
        if (url === `${BASE_URL}/api/places/${encodeURIComponent(zone.placeId!)}/overlay`) {
          return makeJsonResponse(200, {
            placeId: zone.placeId,
            followable: {
              enabled: true,
              slug: "external-place-beta"
            },
            followerCount: 34,
            recentActivityAt: "2026-03-20T13:00:00.000Z",
            postCount: 15,
            collectionCount: 4,
            latestMediaPreview: null,
            curatorRefs: [],
            hasExternalFeed: true,
            externalSurfaceHints: ["feed", "collections"],
            source: "map-follow-live",
            updatedAt: "2026-03-20T13:05:00.000Z"
          });
        }
        return makeJsonResponse(404, {
          error: "Not found"
        });
      }
    });

    expect(second.importedOverlay.followable.slug).toBe("external-place-beta");
    expect(second.importedOverlay.followerCount).toBe(34);
    const secondCount = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM external_place_overlay_snapshots WHERE place_id = $1`,
      [zone.placeId]
    );
    expect(Number(secondCount.rows[0]?.count ?? 0)).toBe(1);
  });

  it("falls back to placeKey lookup when placeId lookup is unavailable", async () => {
    const zone = await getActiveCoreZone(db);
    const placeKeyResult = await db.query<{ place_key: string }>(
      `SELECT place_key FROM places WHERE place_id = $1`,
      [zone.placeId]
    );
    const placeKey = placeKeyResult.rows[0]?.place_key;
    if (!placeKey) {
      throw new Error("Expected place_key for fallback refresh test.");
    }

    const result = await refreshExternalPlaceOverlay(db, {
      placeId: zone.placeId!,
      baseUrl: BASE_URL,
      fetcher: async (url: string) => {
        if (url === `${BASE_URL}/api/places/${encodeURIComponent(zone.placeId!)}/overlay`) {
          return makeJsonResponse(404, {
            error: "Not found"
          });
        }
        if (url === `${BASE_URL}/api/places/by-key/${encodeURIComponent(placeKey)}/overlay`) {
          return makeJsonResponse(200, {
            placeKey,
            followable: {
              enabled: true,
              slug: "follow-by-key"
            },
            followerCount: 18,
            source: "map-follow-live",
            updatedAt: "2026-03-20T14:00:00.000Z"
          });
        }
        return makeJsonResponse(404, {
          error: "Not found"
        });
      }
    });

    expect(result.fetchPath).toBe("placeKey");
    expect(result.importedOverlay.followable.slug).toBe("follow-by-key");
    expect(result.importedOverlay.placeKey).toBe(placeKey);
  });

  it("accepts partial external payloads and maps safe null defaults", async () => {
    const zone = await getActiveCoreZone(db);

    const result = await refreshExternalPlaceOverlay(db, {
      placeId: zone.placeId!,
      baseUrl: BASE_URL,
      fetcher: async (url: string) => {
        if (url === `${BASE_URL}/api/places/${encodeURIComponent(zone.placeId!)}/overlay`) {
          return makeJsonResponse(200, {
            placeId: zone.placeId,
            followable: {
              enabled: false
            },
            source: "map-follow-live"
          });
        }
        return makeJsonResponse(404, {
          error: "Not found"
        });
      }
    });

    expect(result.importedOverlay.followable.enabled).toBe(false);
    expect(result.importedOverlay.followable.slug).toBeNull();
    expect(result.importedOverlay.followerCount).toBeNull();
    expect(result.importedOverlay.externalSurfaceHints).toEqual([]);
  });

  it("rejects invalid external payloads without corrupting existing snapshots", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(
      `
        INSERT INTO external_place_overlay_snapshots (
          snapshot_id,
          place_id,
          place_key,
          followable_enabled,
          followable_slug,
          follower_count,
          source,
          updated_at
        )
        VALUES ($1, $2, $3, TRUE, $4, 11, $5, $6::timestamptz)
      `,
      [
        "11111111-1111-4111-8111-111111111111",
        zone.placeId,
        null,
        "existing-overlay",
        "seeded",
        "2026-03-20T09:00:00.000Z"
      ]
    );

    await expect(
      refreshExternalPlaceOverlay(db, {
        placeId: zone.placeId!,
        baseUrl: BASE_URL,
        fetcher: async (url: string) => {
          if (url === `${BASE_URL}/api/places/${encodeURIComponent(zone.placeId!)}/overlay`) {
            return makeJsonResponse(200, {
              placeId: zone.placeId,
              followerCount: "bad-type"
            });
          }
          return makeJsonResponse(404, {
            error: "Not found"
          });
        }
      })
    ).rejects.toThrow();

    const preserved = await db.query<{
      followable_slug: string | null;
      follower_count: string | number | null;
    }>(
      `
        SELECT followable_slug, follower_count
        FROM external_place_overlay_snapshots
        WHERE place_id = $1
        LIMIT 1
      `,
      [zone.placeId]
    );
    expect(preserved.rows[0]?.followable_slug).toBe("existing-overlay");
    expect(Number(preserved.rows[0]?.follower_count ?? 0)).toBe(11);
  });

  it("shows refreshed overlay data through place detail and list after import", async () => {
    const zone = await getActiveCoreZone(db);

    await refreshExternalPlaceOverlay(db, {
      placeId: zone.placeId!,
      baseUrl: BASE_URL,
      fetcher: async (url: string) => {
        if (url === `${BASE_URL}/api/places/${encodeURIComponent(zone.placeId!)}/overlay`) {
          return makeJsonResponse(200, {
            placeId: zone.placeId,
            followable: {
              enabled: true,
              slug: "refreshed-place"
            },
            followerCount: 45,
            recentActivityAt: "2026-03-20T15:00:00.000Z",
            postCount: 20,
            collectionCount: 8,
            latestMediaPreview: {
              mediaKind: "image",
              url: "https://example.com/media/refreshed.jpg",
              thumbnailUrl: "https://example.com/media/refreshed-thumb.jpg"
            },
            curatorRefs: [
              {
                entityType: "profile",
                entityId: "0xrefreshcurator"
              }
            ],
            hasExternalFeed: true,
            externalSurfaceHints: ["feed", "topics"],
            source: "map-follow-live",
            updatedAt: "2026-03-20T15:05:00.000Z"
          });
        }
        return makeJsonResponse(404, {
          error: "Not found"
        });
      }
    });

    const [detailResponse, listResponse, bootstrapResponse] = await Promise.all([
      request(app).get(`/v2/places/${zone.placeId}`).expect(200),
      request(app)
        .get("/v2/places")
        .query({
          query: zone.name
        })
        .expect(200),
      request(app)
        .get(`/v2/layers/${zone.layerId}/bootstrap`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200)
    ]);

    expect(detailResponse.body.place.socialMeta.followable.followerCount).toBe(45);
    expect(detailResponse.body.place.socialMeta.overlay.source).toBe("map-follow-live");
    const listEntry = listResponse.body.places.find((entry: { placeId: string }) => entry.placeId === zone.placeId);
    expect(listEntry.socialMeta.followable.slug).toBe("refreshed-place");
    expect(listEntry.socialMeta.overlay.externalSurfaceHints).toEqual(["feed", "topics"]);
    expect(
      bootstrapResponse.body.visibility.zones.find((entry: { zoneId: string }) => entry.zoneId === zone.zoneId)
        ?.placeRef?.entityId
    ).toBe(zone.placeId);
  });

  it("imports multiple overlays through bulk refresh and updates the checkpoint", async () => {
    const places = await getEnabledPlaceIdentities(db);
    const [firstPlace, secondPlace] = places;
    if (!firstPlace || !secondPlace) {
      throw new Error("Expected at least two enabled places for bulk refresh test.");
    }

    const result = await refreshExternalPlaceOverlaysBulk(db, {
      baseUrl: BASE_URL,
      fetcher: async (url: string) => {
        expect(url).toBe(`${BASE_URL}/api/place-overlays`);
        return makeJsonResponse(200, {
          items: [
            {
              placeId: firstPlace.place_id,
              followable: {
                enabled: true,
                slug: "bulk-alpha"
              },
              followerCount: 17,
              recentActivityAt: "2026-03-21T09:00:00.000Z",
              postCount: 4,
              collectionCount: 1,
              latestMediaPreview: {
                mediaKind: "image",
                url: "https://example.com/media/bulk-alpha.jpg",
                thumbnailUrl: "https://example.com/media/bulk-alpha-thumb.jpg"
              },
              curatorRefs: ["0xalpha"],
              hasExternalFeed: true,
              externalSurfaceHints: ["feed"],
              source: "map-follow-live",
              updatedAt: "2026-03-21T09:05:00.000Z"
            },
            {
              placeKey: secondPlace.place_key,
              followable: {
                enabled: true,
                slug: "bulk-beta"
              },
              followerCount: 9,
              recentActivityAt: "2026-03-21T10:00:00.000Z",
              postCount: 2,
              collectionCount: 0,
              latestMediaPreview: {
                mediaType: "video",
                mediaUrl: "https://example.com/media/bulk-beta.mp4"
              },
              curatorRefs: [
                {
                  userId: "0xbeta"
                }
              ],
              hasExternalFeed: false,
              externalSurfaceHints: {
                surfaces: ["collections"],
                primaryTopicSlugs: ["hidden-spots"],
                sampleTags: ["lake"]
              },
              source: "database",
              updatedAt: "2026-03-21T10:05:00.000Z"
            }
          ],
          count: 2,
          source: "database",
          generatedAt: "2026-03-21T10:06:00.000Z",
          maxUpdatedAt: "2026-03-21T10:05:00.000Z"
        });
      }
    });

    expect(result.importedCount).toBe(2);
    expect(result.invalidCount).toBe(0);
    expect(result.skippedCount).toBe(0);
    expect(result.partial).toBe(false);
    expect(result.checkpointAfter).toBe("2026-03-21T10:05:00.000Z");

    const snapshotCount = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM external_place_overlay_snapshots WHERE place_id IN ($1, $2)`,
      [firstPlace.place_id, secondPlace.place_id]
    );
    expect(Number(snapshotCount.rows[0]?.count ?? 0)).toBe(2);

    const checkpoint = await db.query<{
      last_successful_max_updated_at: string | Date | null;
      last_result_status: string | null;
      last_generated_at: string | Date | null;
    }>(
      `
        SELECT last_successful_max_updated_at, last_result_status, last_generated_at
        FROM external_place_overlay_refresh_checkpoints
        WHERE source_name = $1
      `,
      ["map-follow"]
    );
    expect(normalizeIso(checkpoint.rows[0]?.last_successful_max_updated_at)).toBe("2026-03-21T10:05:00.000Z");
    expect(checkpoint.rows[0]?.last_result_status).toBe("success");
    expect(normalizeIso(checkpoint.rows[0]?.last_generated_at)).toBe("2026-03-21T10:06:00.000Z");
  });

  it("passes checkpoint updatedAfter on later bulk refreshes and handles empty responses cleanly", async () => {
    const first = await refreshExternalPlaceOverlaysBulk(db, {
      baseUrl: BASE_URL,
      fetcher: async () =>
        makeJsonResponse(200, {
          items: [],
          count: 0,
          source: "database",
          generatedAt: "2026-03-22T08:00:00.000Z",
          maxUpdatedAt: "2026-03-22T07:55:00.000Z"
        })
    });

    expect(first.importedCount).toBe(0);
    expect(first.checkpointAfter).toBe("2026-03-22T07:55:00.000Z");

    let observedUrl: string | null = null;
    const second = await refreshExternalPlaceOverlaysBulk(db, {
      baseUrl: BASE_URL,
      fetcher: async (url: string) => {
        observedUrl = url;
        return makeJsonResponse(200, {
          items: [],
          count: 0,
          source: "database",
          generatedAt: "2026-03-22T09:00:00.000Z",
          maxUpdatedAt: null
        });
      }
    });

    expect(observedUrl).toContain("updatedAfter=2026-03-22T07%3A55%3A00.000Z");
    expect(second.importedCount).toBe(0);
    expect(second.checkpointBefore).toBe("2026-03-22T07:55:00.000Z");
    expect(second.checkpointAfter).toBe("2026-03-22T07:55:00.000Z");
    expect(second.maxUpdatedAt).toBeNull();
  });

  it("skips invalid bulk items without corrupting valid imports and preserves the checkpoint", async () => {
    const places = await getEnabledPlaceIdentities(db);
    const firstPlace = places[0];
    if (!firstPlace) {
      throw new Error("Expected at least one enabled place for partial bulk refresh test.");
    }

    const result = await refreshExternalPlaceOverlaysBulk(db, {
      baseUrl: BASE_URL,
      fetcher: async () =>
        makeJsonResponse(200, {
          items: [
            {
              placeId: firstPlace.place_id,
              followable: {
                enabled: true,
                slug: "bulk-valid"
              },
              followerCount: 12,
              updatedAt: "2026-03-23T11:00:00.000Z"
            },
            {
              placeId: firstPlace.place_id,
              followerCount: "bad-type"
            }
          ],
          count: 2,
          source: "database",
          generatedAt: "2026-03-23T11:05:00.000Z",
          maxUpdatedAt: "2026-03-23T11:00:00.000Z"
        })
    });

    expect(result.importedCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.partial).toBe(true);
    expect(result.checkpointAfter).toBeNull();

    const preservedSnapshot = await db.query<{
      followable_slug: string | null;
      follower_count: number | string | null;
    }>(
      `
        SELECT followable_slug, follower_count
        FROM external_place_overlay_snapshots
        WHERE place_id = $1
        LIMIT 1
      `,
      [firstPlace.place_id]
    );
    expect(preservedSnapshot.rows[0]?.followable_slug).toBe("bulk-valid");
    expect(Number(preservedSnapshot.rows[0]?.follower_count ?? 0)).toBe(12);

    const checkpoint = await db.query<{
      last_successful_max_updated_at: string | null;
      last_result_status: string | null;
      last_error: string | null;
    }>(
      `
        SELECT last_successful_max_updated_at, last_result_status, last_error
        FROM external_place_overlay_refresh_checkpoints
        WHERE source_name = $1
      `,
      ["map-follow"]
    );
    expect(checkpoint.rows[0]?.last_successful_max_updated_at).toBeNull();
    expect(checkpoint.rows[0]?.last_result_status).toBe("partial");
    expect(checkpoint.rows[0]?.last_error).toContain("1 bulk overlay item");
  });

  it("shows refreshed overlay data through place detail and list after bulk import", async () => {
    const zone = await getActiveCoreZone(db);

    await refreshExternalPlaceOverlaysBulk(db, {
      baseUrl: BASE_URL,
      fetcher: async () =>
        makeJsonResponse(200, {
          items: [
            {
              placeId: zone.placeId,
              followable: {
                enabled: true,
                slug: "bulk-refreshed-place"
              },
              followerCount: 63,
              recentActivityAt: "2026-03-24T15:00:00.000Z",
              postCount: 22,
              collectionCount: 9,
              latestMediaPreview: {
                mediaType: "image",
                mediaUrl: "https://example.com/media/bulk-refreshed.jpg"
              },
              curatorRefs: [
                {
                  userId: "0xbulkcurator"
                }
              ],
              hasExternalFeed: true,
              externalSurfaceHints: {
                surfaces: ["feed", "collections"],
                primaryTopicSlugs: ["viewpoints"],
                sampleTags: ["sunset"]
              },
              source: "database",
              updatedAt: "2026-03-24T15:05:00.000Z"
            }
          ],
          count: 1,
          source: "database",
          generatedAt: "2026-03-24T15:06:00.000Z",
          maxUpdatedAt: "2026-03-24T15:05:00.000Z"
        })
    });

    const [detailResponse, listResponse] = await Promise.all([
      request(app).get(`/v2/places/${zone.placeId}`).expect(200),
      request(app)
        .get("/v2/places")
        .query({
          query: zone.name
        })
        .expect(200)
    ]);

    expect(detailResponse.body.place.socialMeta.followable.followerCount).toBe(63);
    expect(detailResponse.body.place.socialMeta.overlay.source).toBe("database");
    expect(detailResponse.body.place.socialMeta.overlay.externalSurfaceHints).toEqual([
      "feed",
      "collections",
      "topic:viewpoints",
      "tag:sunset"
    ]);

    const listEntry = listResponse.body.places.find((entry: { placeId: string }) => entry.placeId === zone.placeId);
    expect(listEntry.socialMeta.followable.slug).toBe("bulk-refreshed-place");
    expect(listEntry.socialMeta.overlay.latestMediaPreview.url).toBe("https://example.com/media/bulk-refreshed.jpg");
  });
});
