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
    throw new Error("Expected an active core zone for v2 place read tests.");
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
        $1, $2, $3, TRUE, $4, 27, $5::timestamptz, 12, 4, $6::jsonb, $7::jsonb, TRUE, $8::jsonb, $9, $10::timestamptz
      )
    `,
    [
      randomUUID(),
      input.placeId ?? null,
      input.placeKey ?? null,
      "follow-map-node",
      "2026-03-20T10:00:00.000Z",
      JSON.stringify({
        mediaKind: "image",
        url: "https://example.com/media/place-cover.jpg",
        thumbnailUrl: "https://example.com/media/place-cover-thumb.jpg"
      }),
      JSON.stringify([
        {
          entityType: "profile",
          entityId: "0xcurator000000000000000000000000000000000001"
        }
      ]),
      JSON.stringify(["social_feed", "collections"]),
      "map-follow-adapter",
      "2026-03-20T10:05:00.000Z"
    ]
  );
}

describe("v2 place read endpoint", () => {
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

  it("reads a seeded canonical place and links related zones and quests", async () => {
    const zone = await getActiveCoreZone(db);
    expect(zone.placeId).toBeTruthy();

    const response = await request(app).get(`/v2/places/${zone.placeId}`).expect(200);

    expect(response.body.place.placeId).toBe(zone.placeId);
    expect(response.body.place.slug).toBe(zone.slug);
    expect(response.body.place.socialMeta).toMatchObject({
      followable: {
        enabled: true,
        slug: zone.slug,
        followerCount: null
      },
      syncOrigin: expect.any(String),
      externalRefs: expect.any(Object),
      overlay: {
        followerCount: null,
        recentActivityAt: null,
        postCount: 0,
        collectionCount: 0,
        latestMediaPreview: null,
        curatorRefs: [],
        hasExternalFeed: false,
        externalSurfaceHints: []
      }
    });
    expect(response.body.place.relatedZones.some((entry: { zoneId: string }) => entry.zoneId === zone.zoneId)).toBe(
      true
    );
    expect(
      response.body.place.relatedQuests.some(
        (entry: { zoneRef: { entityId: string } | null }) => entry.zoneRef?.entityId === zone.zoneId
      )
    ).toBe(true);
    expect(response.body.place.linkedCounts.zones).toBeGreaterThanOrEqual(1);
    expect(response.body.place.linkedCounts.quests).toBeGreaterThanOrEqual(1);
  });

  it("keeps quest and zone seams linked to the same place", async () => {
    const zone = await getActiveCoreZone(db);
    const questResult = await db.query<{
      quest_id: string;
    }>(
      `
        SELECT quest_id
        FROM quests
        WHERE zone_id = $1
          AND is_active = TRUE
        ORDER BY created_at ASC
        LIMIT 1
      `,
      [zone.zoneId]
    );
    const questId = questResult.rows[0]?.quest_id;
    if (!questId) {
      throw new Error("Expected a seeded quest linked to the active place zone.");
    }

    const [placeResponse, questReadResponse, questListResponse, zonesResponse, bootstrapResponse] = await Promise.all([
      request(app).get(`/v2/places/${zone.placeId}`).expect(200),
      request(app)
        .get(`/v2/quests/${questId}`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200),
      request(app)
        .get("/v2/quests")
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          zone_id: zone.zoneId,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200),
      request(app)
        .get("/zones")
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          layer_id: zone.layerId,
          latitude: zone.latitude,
          longitude: zone.longitude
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

    expect(questReadResponse.body.quest.placeRef?.entityId).toBe(zone.placeId);
    expect(questListResponse.body.quests[0].placeRef?.entityId).toBe(zone.placeId);
    expect(
      zonesResponse.body.zones.find((entry: { zoneId: string }) => entry.zoneId === zone.zoneId)?.placeId
    ).toBe(zone.placeId);
    expect(
      placeResponse.body.place.relatedQuests.some((entry: { questId: string }) => entry.questId === questId)
    ).toBe(true);
    expect(
      bootstrapResponse.body.visibility.places.some((entry: { entityId: string }) => entry.entityId === zone.placeId)
    ).toBe(true);
    expect(
      bootstrapResponse.body.visibility.zones.find((entry: { zoneId: string }) => entry.zoneId === zone.zoneId)
        ?.placeRef?.entityId
    ).toBe(zone.placeId);
  });

  it("preserves current quest and zone behavior when place linkage is missing", async () => {
    const zone = await getActiveCoreZone(db);
    const questResult = await db.query<{
      quest_id: string;
    }>(
      `
        SELECT quest_id
        FROM quests
        WHERE zone_id = $1
          AND is_active = TRUE
        ORDER BY created_at ASC
        LIMIT 1
      `,
      [zone.zoneId]
    );
    const questId = questResult.rows[0]?.quest_id;
    if (!questId) {
      throw new Error("Expected a seeded quest for null place linkage test.");
    }

    await db.query(`UPDATE zones SET place_id = NULL WHERE zone_id = $1`, [zone.zoneId]);

    const [questResponse, zoneResponse] = await Promise.all([
      request(app)
        .get(`/v2/quests/${questId}`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200),
      request(app)
        .get(`/zones/${zone.zoneId}`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          layer_id: zone.layerId,
          latitude: zone.latitude,
          longitude: zone.longitude
        })
        .expect(200)
    ]);

    expect(questResponse.body.quest.placeRef).toBeNull();
    expect(zoneResponse.body.placeId).toBeNull();
    expect(zoneResponse.body.zoneId).toBe(zone.zoneId);
    expect(zoneResponse.body.name).toBe(zone.name);
  });

  it("handles missing social metadata safely on place detail", async () => {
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

    const response = await request(app).get(`/v2/places/${zone.placeId}`).expect(200);

    expect(response.body.place.socialMeta).toEqual({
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

  it("maps external overlay data into place detail using placeId or placeKey", async () => {
    const zone = await getActiveCoreZone(db);
    const placeKeyResult = await db.query<{ place_key: string }>(
      `SELECT place_key FROM places WHERE place_id = $1`,
      [zone.placeId]
    );
    const placeKey = placeKeyResult.rows[0]?.place_key;
    if (!placeKey) {
      throw new Error("Expected place_key for external overlay test.");
    }

    await insertExternalOverlay(db, {
      placeId: null,
      placeKey
    });

    const response = await request(app).get(`/v2/places/${zone.placeId}`).expect(200);

    expect(response.body.place.socialMeta.followable.enabled).toBe(true);
    expect(response.body.place.socialMeta.followable.slug).toBe("follow-map-node");
    expect(response.body.place.socialMeta.followable.followerCount).toBe(27);
    expect(response.body.place.socialMeta.overlay).toEqual({
      followerCount: 27,
      recentActivityAt: "2026-03-20T10:00:00.000Z",
      postCount: 12,
      collectionCount: 4,
      latestMediaPreview: {
        mediaKind: "image",
        url: "https://example.com/media/place-cover.jpg",
        thumbnailUrl: "https://example.com/media/place-cover-thumb.jpg"
      },
      curatorRefs: [
        {
          entityType: "profile",
          entityId: "0xcurator000000000000000000000000000000000001"
        }
      ],
      hasExternalFeed: true,
      externalSurfaceHints: ["social_feed", "collections"],
      source: "map-follow-adapter",
      updatedAt: "2026-03-20T10:05:00.000Z"
    });
  });
});
