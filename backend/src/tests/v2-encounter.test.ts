import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { listZones } from "../services/zoneService.js";
import type { Coordinates, DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import { createReusableTestDatabase } from "./testDb.js";

const DEFAULT_TEST_WALLET = "0x1111111111111111111111111111111111111111";
const ALT_TEST_WALLET = "0x2222222222222222222222222222222222222222";

async function getActiveCoreZone(db: DatabaseAdapter): Promise<ZoneSummary> {
  const { zones } = await listZones(db, DEFAULT_TEST_WALLET, {
    latitude: 49.7475,
    longitude: 13.3776
  });
  const zone = zones.find((entry) => entry.layerId === "core" && entry.lifecycle === "active");
  if (!zone) {
    throw new Error("Expected an active core zone for v2 encounter tests.");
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

async function spawnEncounter(
  db: DatabaseAdapter,
  walletAddress: string
) {
  const zone = await getActiveCoreZone(db);
  const position = {
    latitude: zone.latitude,
    longitude: zone.longitude
  };
  const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);
  const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
    walletAddress,
    prevCellCode: alternateCell.cellCode,
    lat: position.latitude,
    lng: position.longitude
  });
  const encounter = response.visibility.encounters[0];
  if (!encounter) {
    throw new Error("Expected encounter to spawn for v2 encounter tests.");
  }

  return {
    zone,
    position,
    response,
    encounterId: encounter.encounterId
  };
}

async function countEncounterEngagements(
  db: DatabaseAdapter,
  encounterId: string,
  walletAddress: string
) {
  const result = await db.query<{ count: number | string }>(
    `
      SELECT COUNT(*)::int AS count
      FROM encounter_engagements
      WHERE encounter_id = $1
        AND wallet_address = $2
    `,
    [encounterId, walletAddress]
  );
  return Number(result.rows[0]?.count ?? 0);
}

describe("v2 encounter read and engage endpoints", () => {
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

  it("returns projection-backed encounter runtime state", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const response = await request(app)
      .get(`/v2/encounters/${spawned.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(response.body.encounter.encounterId).toBe(spawned.encounterId);
    expect(response.body.encounter.sourceRef.entityId).toBe(spawned.zone.zoneId);
    expect(response.body.encounter.runtime.availabilityState).toBe("active");
    expect(response.body.encounter.runtime.visibilityState).toBe("engageable");
    expect(response.body.encounter.runtime.engageable).toBe(true);
    expect(response.body.encounter.runtime.gating.reasons).toEqual([]);
  });

  it("engages an encounter successfully when it is engageable", async () => {
    const spawned = await spawnEncounter(db, ALT_TEST_WALLET);

    const response = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/engage`)
      .send({
        wallet_address: ALT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude,
        client_request_id: "encounter-engage-success"
      })
      .expect(200);

    expect(response.body.engagement.encounterId).toBe(spawned.encounterId);
    expect(response.body.engagement.status).toBe("active");
    expect(response.body.encounter.runtime.visibilityState).toBe("engaged");
    expect(response.body.encounter.activeEngagement.engagementId).toBe(
      response.body.engagement.engagementId
    );
    expect(await countEncounterEngagements(db, spawned.encounterId, ALT_TEST_WALLET)).toBe(1);
  });

  it("blocks engage when encounter gating fails", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const response = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/engage`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(409);

    expect(response.body.error).toMatch(/not currently engageable/i);
    expect(await countEncounterEngagements(db, spawned.encounterId, DEFAULT_TEST_WALLET)).toBe(0);
  });

  it("does not create duplicate active engagement records on duplicate engage", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const first = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/engage`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const second = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/engage`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(second.body.engagement.engagementId).toBe(first.body.engagement.engagementId);
    expect(await countEncounterEngagements(db, spawned.encounterId, DEFAULT_TEST_WALLET)).toBe(1);
  });

  it("blocks engage for expired encounters", async () => {
    const spawned = await spawnEncounter(db, ALT_TEST_WALLET);
    await db.query(
      `
        UPDATE encounter_runtime_spawns
        SET visible_until_at = NOW() - INTERVAL '1 second'
        WHERE encounter_id = $1
      `,
      [spawned.encounterId]
    );

    const response = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/engage`)
      .send({
        wallet_address: ALT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(409);

    expect(response.body.error).toMatch(/expired/i);
    expect(await countEncounterEngagements(db, spawned.encounterId, ALT_TEST_WALLET)).toBe(0);
  });

  it("keeps encounter read consistent with evaluate for the same player context", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const evaluateEncounter = spawned.response.visibility.encounters[0];

    const response = await request(app)
      .get(`/v2/encounters/${spawned.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(response.body.encounter.encounterKind).toBe(evaluateEncounter?.encounterKind);
    expect(response.body.encounter.runtime.visibilityState).toBe(evaluateEncounter?.visibilityState);
    expect(response.body.encounter.runtime.engageable).toBe(evaluateEncounter?.engageable);
    expect(response.body.encounter.runtime.cooldownUntilAt).toBe(evaluateEncounter?.cooldownUntilAt);
  });
});
