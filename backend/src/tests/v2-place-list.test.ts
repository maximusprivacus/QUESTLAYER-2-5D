import { randomUUID } from "node:crypto";

import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { listZones } from "../services/zoneService.js";
import type { DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import { createReusableTestDatabase } from "./testDb.js";

const DEFAULT_TEST_WALLET = "0x1111111111111111111111111111111111111111";

async function getActiveCoreZone(db: DatabaseAdapter): Promise<ZoneSummary> {
  const { zones } = await listZones(db, DEFAULT_TEST_WALLET, {
    latitude: 49.7475,
    longitude: 13.3776
  });
  const zone = zones.find((entry) => entry.layerId === "core" && entry.lifecycle === "active");
  if (!zone) {
    throw new Error("Expected an active core zone for v2 place list tests.");
  }
  return zone;
}

async function insertExternalOverlay(
  db: DatabaseAdapter,
  input: {
    placeId?: string | null;
    placeKey?: string | null;
  }
) {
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
        $1, $2, $3, TRUE, $4, 33, $5::timestamptz, 14, 6, $6::jsonb, $7::jsonb, TRUE, $8::jsonb, $9, $10::timestamptz
      )
    `,
    [
      randomUUID(),
      input.placeId ?? null,
      input.placeKey ?? null,
      "follow-map-list",
      "2026-03-20T11:00:00.000Z",
      JSON.stringify({
        mediaKind: "video",
        url: "https://example.com/media/place-video.mp4",
        thumbnailUrl: "https://example.com/media/place-video-thumb.jpg"
      }),
      JSON.stringify(["0xcurator000000000000000000000000000000000002"]),
      JSON.stringify(["external_feed"]),
      "map-follow-adapter",
      "2026-03-20T11:05:00.000Z"
    ]
  );
}

describe("v2 place list/search endpoint", () => {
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

  it("returns seeded and backfilled places", async () => {
    const response = await request(app).get("/v2/places").expect(200);

    expect(response.body.count).toBeGreaterThan(0);
    expect(response.body.places.length).toBeGreaterThan(0);
    expect(response.body.places[0]).toMatchObject({
      placeId: expect.any(String),
      name: expect.any(String),
      placeKind: expect.any(String),
      centroid: {
        lat: expect.any(Number),
        lng: expect.any(Number)
      },
      linkedCounts: {
        zones: expect.any(Number),
        quests: expect.any(Number)
      },
      socialMeta: {
        followable: {
          enabled: expect.any(Boolean),
          slug: expect.anything(),
          followerCount: null
        },
        externalRefs: expect.any(Object),
        overlay: {
          latestMediaPreview: null,
          curatorRefs: [],
          externalSurfaceHints: []
        }
      }
    });
  });

  it("supports text query filtering", async () => {
    const zone = await getActiveCoreZone(db);

    const response = await request(app)
      .get("/v2/places")
      .query({
        query: zone.name
      })
      .expect(200);

    expect(response.body.places.some((entry: { placeId: string }) => entry.placeId === zone.placeId)).toBe(true);
    expect(
      response.body.places.every(
        (entry: { name: string; localityLabel: string | null; regionLabel: string | null; slug: string }) =>
          [entry.name, entry.localityLabel ?? "", entry.regionLabel ?? "", entry.slug]
            .join(" ")
            .toLowerCase()
            .includes(zone.name.toLowerCase())
      )
    ).toBe(true);
  });

  it("supports place_kind filtering", async () => {
    const zone = await getActiveCoreZone(db);
    const detailResponse = await request(app).get(`/v2/places/${zone.placeId}`).expect(200);
    const placeKind = detailResponse.body.place.placeKind;

    const response = await request(app)
      .get("/v2/places")
      .query({
        place_kind: placeKind
      })
      .expect(200);

    expect(response.body.places.length).toBeGreaterThan(0);
    expect(response.body.places.every((entry: { placeKind: string }) => entry.placeKind === placeKind)).toBe(true);
    expect(response.body.places.some((entry: { placeId: string }) => entry.placeId === zone.placeId)).toBe(true);
  });

  it("supports region and locality filtering", async () => {
    const zone = await getActiveCoreZone(db);
    const detailResponse = await request(app).get(`/v2/places/${zone.placeId}`).expect(200);
    const target = detailResponse.body.place as {
      regionLabel: string | null;
      localityLabel: string | null;
      placeId: string;
    };

    const response = await request(app)
      .get("/v2/places")
      .query({
        region: target.regionLabel,
        locality: target.localityLabel
      })
      .expect(200);

    expect(response.body.places.length).toBeGreaterThan(0);
    expect(response.body.places.some((entry: { placeId: string }) => entry.placeId === target.placeId)).toBe(true);
    expect(
      response.body.places.every(
        (entry: { regionLabel: string | null; localityLabel: string | null }) =>
          entry.regionLabel === target.regionLabel && entry.localityLabel === target.localityLabel
      )
    ).toBe(true);
  });

  it("adds distanceMeters consistently when lat and lng are provided", async () => {
    const zone = await getActiveCoreZone(db);

    const response = await request(app)
      .get("/v2/places")
      .query({
        query: zone.name,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    const entry = response.body.places.find((place: { placeId: string }) => place.placeId === zone.placeId);
    expect(entry).toBeTruthy();
    expect(entry.distanceMeters).not.toBeNull();
    expect(entry.distanceMeters).toBeLessThanOrEqual(0.2);
    expect(entry.socialMeta.followable.enabled).toBe(true);
  });

  it("keeps place list summaries consistent with place detail", async () => {
    const zone = await getActiveCoreZone(db);

    const [listResponse, detailResponse] = await Promise.all([
      request(app)
        .get("/v2/places")
        .query({
          query: zone.name,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200),
      request(app).get(`/v2/places/${zone.placeId}`).expect(200)
    ]);

    const listEntry = listResponse.body.places.find((place: { placeId: string }) => place.placeId === zone.placeId);
    const detailPlace = detailResponse.body.place;

    expect(listEntry).toBeTruthy();
    expect(listEntry.name).toBe(detailPlace.name);
    expect(listEntry.slug).toBe(detailPlace.slug);
    expect(listEntry.placeKind).toBe(detailPlace.placeKind);
    expect(listEntry.localityLabel).toBe(detailPlace.localityLabel);
    expect(listEntry.regionLabel).toBe(detailPlace.regionLabel);
    expect(listEntry.linkedCounts).toEqual(detailPlace.linkedCounts);
    expect(listEntry.socialMeta).toEqual(detailPlace.socialMeta);
  });

  it("handles missing social metadata safely on place list", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(
      `
        UPDATE places
        SET followable_enabled = FALSE,
            followable_slug = NULL,
            sync_origin = NULL,
            external_refs_json = NULL,
            cover_image_url = NULL,
            activity_summary_json = NULL
        WHERE place_id = $1
      `,
      [zone.placeId]
    );

    const response = await request(app)
      .get("/v2/places")
      .query({
        query: zone.name
      })
      .expect(200);

    const entry = response.body.places.find((place: { placeId: string }) => place.placeId === zone.placeId);
    expect(entry.socialMeta).toEqual({
      followable: {
        enabled: false,
        slug: null,
        followerCount: null,
        recentActivityAt: null
      },
      syncOrigin: null,
      externalRefs: {},
      coverImageUrl: null,
      activitySummary: null,
      overlay: null
    });
  });

  it("maps external overlay data into place list", async () => {
    const zone = await getActiveCoreZone(db);
    await insertExternalOverlay(db, {
      placeId: zone.placeId
    });

    const response = await request(app)
      .get("/v2/places")
      .query({
        query: zone.name
      })
      .expect(200);

    const entry = response.body.places.find((place: { placeId: string }) => place.placeId === zone.placeId);
    expect(entry.socialMeta.followable.slug).toBe("follow-map-list");
    expect(entry.socialMeta.followable.followerCount).toBe(33);
    expect(entry.socialMeta.overlay).toEqual({
      followerCount: 33,
      recentActivityAt: "2026-03-20T11:00:00.000Z",
      postCount: 14,
      collectionCount: 6,
      latestMediaPreview: {
        mediaKind: "video",
        url: "https://example.com/media/place-video.mp4",
        thumbnailUrl: "https://example.com/media/place-video-thumb.jpg"
      },
      curatorRefs: [
        {
          entityType: "profile",
          entityId: "0xcurator000000000000000000000000000000000002"
        }
      ],
      hasExternalFeed: true,
      externalSurfaceHints: ["external_feed"],
      source: "map-follow-adapter",
      updatedAt: "2026-03-20T11:05:00.000Z"
    });
  });
});
