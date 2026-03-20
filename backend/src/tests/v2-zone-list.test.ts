import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { listZones } from "../services/zoneService.js";
import type { Coordinates, DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import { createReusableTestDatabase } from "./testDb.js";

const DEFAULT_TEST_WALLET = "0x1111111111111111111111111111111111111111";

async function getActiveCoreZone(db: DatabaseAdapter): Promise<ZoneSummary> {
  const { zones } = await listZones(db, DEFAULT_TEST_WALLET, {
    latitude: 49.7475,
    longitude: 13.3776
  });
  const zone = zones.find((entry) => entry.layerId === "core" && entry.lifecycle === "active");
  if (!zone) {
    throw new Error("Expected an active core zone for v2 zone list tests.");
  }
  return zone;
}

async function getFirstCoreZones(db: DatabaseAdapter, count: number) {
  const { zones } = await listZones(db, DEFAULT_TEST_WALLET, {
    latitude: 49.7475,
    longitude: 13.3776
  });
  const coreZones = zones.filter((entry) => entry.layerId === "core");
  if (coreZones.length < count) {
    throw new Error(`Expected at least ${count} core zones for v2 zone list tests.`);
  }
  return coreZones.slice(0, count);
}

async function getCurrentAndAlternateCell(
  db: DatabaseAdapter,
  layerId: string,
  playerPosition: Coordinates
) {
  const currentCell = await getFocusGridCell(db, { layerId, playerPosition });
  if (!currentCell) {
    throw new Error("Expected current focus cell.");
  }

  const nearbyCells = await listGridCells(db, {
    layerId,
    playerPosition,
    maxDistanceMeters: 60,
    limit: 12
  });
  const alternateCell = nearbyCells.find((cell) => cell.cellCode !== currentCell.cellCode);
  if (!alternateCell) {
    throw new Error("Expected alternate nearby cell.");
  }

  return {
    currentCell,
    alternateCell
  };
}

describe("v2 zone list/search endpoint", () => {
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
    resetEvaluateReplayCache();
    resetDb();
  });

  it("returns active, scheduled, and gated zones with correct runtime summary fields", async () => {
    const [activeZone, scheduledZone, gatedZone] = await getFirstCoreZones(db, 3);

    await db.query(
      `
        UPDATE zones
        SET is_temporary = TRUE,
            active_from = NOW() + INTERVAL '15 minutes',
            active_until = NOW() + INTERVAL '45 minutes'
        WHERE zone_id = $1
      `,
      [scheduledZone.zoneId]
    );
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [gatedZone.zoneId]);

    const response = await request(app)
      .get("/v2/zones")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        layer_id: "core",
        lat: activeZone.latitude,
        lng: activeZone.longitude
      })
      .expect(200);

    const activeEntry = response.body.zones.find((entry: { zoneId: string }) => entry.zoneId === activeZone.zoneId);
    const scheduledEntry = response.body.zones.find(
      (entry: { zoneId: string }) => entry.zoneId === scheduledZone.zoneId
    );
    const gatedEntry = response.body.zones.find((entry: { zoneId: string }) => entry.zoneId === gatedZone.zoneId);

    expect(activeEntry.runtime.availabilityState).toBe("active");
    expect(activeEntry.activeQuestCount).toBeGreaterThanOrEqual(0);
    expect(activeEntry.lootPreview.lootTier).toBeTruthy();

    expect(scheduledEntry.timing.lifecycle).toBe("scheduled");
    expect(scheduledEntry.runtime.availabilityState).toBe("inactive");
    expect(scheduledEntry.runtime.gating.reasons).toContain("zone_inactive");

    expect(gatedEntry.runtime.availabilityState).toBe("gated");
    expect(gatedEntry.runtime.gating.reasons).toContain("stake_required");
  });

  it("supports query filtering", async () => {
    const zone = await getActiveCoreZone(db);

    const response = await request(app)
      .get("/v2/zones")
      .query({
        query: zone.slug,
        layer_id: zone.layerId,
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.zones.some((entry: { zoneId: string }) => entry.zoneId === zone.zoneId)).toBe(true);
    expect(
      response.body.zones.every(
        (entry: { name: string; slug: string; zoneKind: string }) =>
          [entry.name, entry.slug, entry.zoneKind].join(" ").toLowerCase().includes(zone.slug.toLowerCase())
      )
    ).toBe(true);
  });

  it("supports availability filtering", async () => {
    const [targetZone] = await getFirstCoreZones(db, 1);
    await db.query(
      `
        UPDATE zones
        SET is_temporary = TRUE,
            active_from = NOW() + INTERVAL '15 minutes',
            active_until = NOW() + INTERVAL '45 minutes'
        WHERE zone_id = $1
      `,
      [targetZone.zoneId]
    );

    const response = await request(app)
      .get("/v2/zones")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        layer_id: "core",
        availability: "inactive",
        lat: targetZone.latitude,
        lng: targetZone.longitude
      })
      .expect(200);

    expect(response.body.zones.length).toBeGreaterThan(0);
    expect(response.body.zones.some((entry: { zoneId: string }) => entry.zoneId === targetZone.zoneId)).toBe(true);
    expect(
      response.body.zones.every(
        (entry: { runtime: { availabilityState: string } }) => entry.runtime.availabilityState === "inactive"
      )
    ).toBe(true);
  });

  it("supports place_id filtering", async () => {
    const zone = await getActiveCoreZone(db);

    const response = await request(app)
      .get("/v2/zones")
      .query({
        layer_id: zone.layerId,
        place_id: zone.placeId
      })
      .expect(200);

    expect(response.body.zones.length).toBeGreaterThan(0);
    expect(response.body.zones.some((entry: { zoneId: string }) => entry.zoneId === zone.zoneId)).toBe(true);
    expect(
      response.body.zones.every(
        (entry: { placeRef: { entityId: string } | null }) => entry.placeRef?.entityId === zone.placeId
      )
    ).toBe(true);
  });

  it("adds distanceMeters consistently when lat and lng are provided", async () => {
    const zone = await getActiveCoreZone(db);

    const response = await request(app)
      .get("/v2/zones")
      .query({
        query: zone.name,
        layer_id: zone.layerId,
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    const entry = response.body.zones.find((item: { zoneId: string }) => item.zoneId === zone.zoneId);
    expect(entry).toBeTruthy();
    expect(entry.runtime.distanceMeters).not.toBeNull();
    expect(entry.runtime.distanceMeters).toBeLessThanOrEqual(0.2);
  });

  it("keeps zone list summaries consistent with zone detail and evaluate", async () => {
    const zone = await getActiveCoreZone(db);
    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);
    const evaluateResponse = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: position.latitude,
      lng: position.longitude
    });

    const [listResponse, detailResponse] = await Promise.all([
      request(app)
        .get("/v2/zones")
        .query({
          query: zone.name,
          wallet_address: DEFAULT_TEST_WALLET,
          layer_id: zone.layerId,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200),
      request(app)
        .get(`/v2/zones/${zone.zoneId}`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          layer_id: zone.layerId,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200)
    ]);

    const listEntry = listResponse.body.zones.find((entry: { zoneId: string }) => entry.zoneId === zone.zoneId);
    const detailZone = detailResponse.body.zone;
    const evaluateZone = evaluateResponse.visibility.zones.find(
      (entry: { zoneId: string }) => entry.zoneId === zone.zoneId
    );

    expect(listEntry).toBeTruthy();
    expect(evaluateZone).toBeTruthy();
    if (!evaluateZone) {
      throw new Error("Expected evaluate visibility to include the target zone.");
    }
    expect(listEntry.name).toBe(detailZone.name);
    expect(listEntry.slug).toBe(detailZone.slug);
    expect(listEntry.placeRef?.entityId).toBe(detailZone.placeRef?.entityId);
    expect(listEntry.runtime).toEqual(detailZone.runtime);
    expect(listEntry.lootPreview).toEqual(detailZone.lootPreview);
    expect(listEntry.visibleEncounterCount).toBe(detailZone.visibleEncounterCount);
    expect(listEntry.runtime.gating.reasons).toEqual(evaluateZone.gating.reasons);
    expect(listEntry.placeRef?.entityId).toBe(evaluateZone.placeRef?.entityId);
  });
});
