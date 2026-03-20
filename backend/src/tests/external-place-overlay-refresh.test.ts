import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { refreshExternalPlaceOverlay } from "../services/externalPlaceOverlayRefreshService.js";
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

function makeJsonResponse(status: number, payload: unknown): MockResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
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
});
