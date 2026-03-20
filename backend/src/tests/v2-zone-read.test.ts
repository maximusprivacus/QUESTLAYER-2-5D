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
    throw new Error("Expected an active core zone for v2 zone read tests.");
  }
  return zone;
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

describe("v2 zone detail endpoint", () => {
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

  it("returns aligned active runtime state with the linked placeRef", async () => {
    const zone = await getActiveCoreZone(db);

    const response = await request(app)
      .get(`/v2/zones/${zone.zoneId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        layer_id: zone.layerId,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.zone.zoneId).toBe(zone.zoneId);
    expect(response.body.zone.placeRef?.entityId).toBe(zone.placeId);
    expect(response.body.zone.runtime.availabilityState).toBe("active");
    expect(response.body.zone.runtime.presenceState).toBe("inside");
    expect(response.body.zone.linkedQuests.length).toBeGreaterThan(0);
    expect(response.body.zone.lootPreview.lootTier).toBe(zone.lootTier);
  });

  it("represents stake-gated zone state correctly", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);

    const response = await request(app)
      .get(`/v2/zones/${zone.zoneId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        layer_id: zone.layerId,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.zone.runtime.availabilityState).toBe("gated");
    expect(response.body.zone.runtime.gating.reasons).toContain("stake_required");
  });

  it("represents timed scheduled zone state correctly", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(
      `
        UPDATE zones
        SET is_temporary = TRUE,
            active_from = NOW() + INTERVAL '15 minutes',
            active_until = NOW() + INTERVAL '45 minutes'
        WHERE zone_id = $1
      `,
      [zone.zoneId]
    );

    const response = await request(app)
      .get(`/v2/zones/${zone.zoneId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        layer_id: zone.layerId,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.zone.timing.lifecycle).toBe("scheduled");
    expect(response.body.zone.timing.startsAt).toBeTruthy();
    expect(response.body.zone.timing.endsAt).toBeTruthy();
    expect(response.body.zone.runtime.availabilityState).toBe("inactive");
    expect(response.body.zone.runtime.gating.reasons).toContain("zone_inactive");
  });

  it("returns linked quest and encounter summaries when an encounter is visible", async () => {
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

    const response = await request(app)
      .get(`/v2/zones/${zone.zoneId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        layer_id: zone.layerId,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.zone.linkedQuests.length).toBeGreaterThan(0);
    expect(response.body.zone.linkedEncounters).toHaveLength(1);
    expect(response.body.zone.visibleEncounterCount).toBe(1);
    expect(response.body.zone.linkedEncounters[0].encounterId).toBe(
      evaluateResponse.visibility.encounters[0]?.encounterId
    );
  });

  it("remains consistent with evaluate visibility for the same player context", async () => {
    const zone = await getActiveCoreZone(db);
    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const currentCell = await getFocusGridCell(db, {
      layerId: zone.layerId,
      playerPosition: position
    });
    if (!currentCell) {
      throw new Error("Expected focus cell for zone/evaluate consistency test.");
    }

    const [zoneResponse, evaluateResponse] = await Promise.all([
      request(app)
        .get(`/v2/zones/${zone.zoneId}`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          layer_id: zone.layerId,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200),
      request(app)
        .get(`/v2/layers/${zone.layerId}/cells/${currentCell.cellCode}/evaluate`)
        .query({
          wallet_address: DEFAULT_TEST_WALLET,
          prev_cell_code: currentCell.cellCode,
          lat: zone.latitude,
          lng: zone.longitude
        })
        .expect(200)
    ]);

    const evaluateZone = evaluateResponse.body.visibility.zones.find(
      (entry: { zoneId: string }) => entry.zoneId === zone.zoneId
    );
    expect(evaluateZone).toBeTruthy();
    expect(zoneResponse.body.zone.placeRef?.entityId).toBe(evaluateZone.placeRef?.entityId);
    expect(zoneResponse.body.zone.runtime.gating.reasons).toEqual(evaluateZone.gating.reasons);
    expect(zoneResponse.body.zone.runtime.presenceState).toBe("inside");
  });
});
