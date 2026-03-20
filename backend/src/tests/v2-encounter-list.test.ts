import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { buildEncounterTemplateKey, deriveEncounterTemplateDefaults } from "../services/encounterTemplateService.js";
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
    throw new Error("Expected an active core zone for v2 encounter list tests.");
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

async function spawnEncounter(db: DatabaseAdapter, walletAddress: string) {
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
    throw new Error("Expected encounter to spawn.");
  }

  return {
    zone,
    position,
    currentCellCode: currentCell.cellCode,
    encounter
  };
}

describe("v2 encounter list/search endpoint", () => {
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

  it("returns projection-backed encounter runtime summaries", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const response = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(response.body.count).toBeGreaterThanOrEqual(1);
    expect(response.body.encounters[0].encounterId).toBe(spawned.encounter.encounterId);
    expect(response.body.encounters[0].engageable).toBe(true);
    expect(response.body.encounters[0].visibilityState).toBe("engageable");
  });

  it("supports query filtering", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const hit = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        query: spawned.zone.name.slice(0, 6)
      })
      .expect(200);
    const miss = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        query: "no-such-encounter-query"
      })
      .expect(200);

    expect(hit.body.encounters.some((entry: { encounterId: string }) => entry.encounterId === spawned.encounter.encounterId)).toBe(true);
    expect(miss.body.count).toBe(0);
  });

  it("supports engageable and cooldown-active filters", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const engageableList = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        engageable: true,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const engaged = await request(app)
      .post(`/v2/encounters/${spawned.encounter.encounterId}/engage`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    await request(app)
      .post(`/v2/encounters/${spawned.encounter.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.body.engagement.engagementId,
        engagement_revision: engaged.body.engagement.engagementRevision,
        answer: spawned.encounter.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    const cooldownList = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        cooldown_active: true,
        engageable: false,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(engageableList.body.encounters.some((entry: { encounterId: string }) => entry.encounterId === spawned.encounter.encounterId)).toBe(true);
    expect(cooldownList.body.encounters.some((entry: { encounterId: string }) => entry.encounterId === spawned.encounter.encounterId)).toBe(true);
  });

  it("uses distance-sensitive ordering consistently with encounter read and evaluate", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const nearList = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const farPosition = {
      latitude: spawned.position.latitude + 0.00024,
      longitude: spawned.position.longitude + 0.00024
    };
    const farList = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: farPosition.latitude,
        lng: farPosition.longitude
      })
      .expect(200);
    const readNear = await request(app)
      .get(`/v2/encounters/${spawned.encounter.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(farList.body.encounters[0].distanceMeters).toBeGreaterThan(
      nearList.body.encounters[0].distanceMeters
    );
    expect(nearList.body.encounters[0].distanceMeters).toBe(
      readNear.body.encounter.runtime.distanceMeters
    );
  });

  it("uses extracted encounter template defaults consistently across runtime, read, and resolve", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(
      `
        UPDATE zones
        SET zone_kind = 'event',
            loot_tier = 'high'
        WHERE zone_id = $1
      `,
      [zone.zoneId]
    );
    const expectedDefaults = deriveEncounterTemplateDefaults({
      ...zone,
      zoneKind: "event",
      lootTier: "high"
    });
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);

    const listResponse = await request(app)
      .get("/v2/encounters")
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const readResponse = await request(app)
      .get(`/v2/encounters/${spawned.encounter.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const engageResponse = await request(app)
      .post(`/v2/encounters/${spawned.encounter.encounterId}/engage`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const resolveResponse = await request(app)
      .post(`/v2/encounters/${spawned.encounter.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engageResponse.body.engagement.engagementId,
        engagement_revision: engageResponse.body.engagement.engagementRevision,
        answer: expectedDefaults.promptDefaults.expectedAnswer,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(listResponse.body.encounters[0].encounterKind).toBe(expectedDefaults.encounterKind);
    expect(listResponse.body.encounters[0].difficultyLabel).toBe(expectedDefaults.difficultyLabel);
    expect(readResponse.body.encounter.encounterKind).toBe(expectedDefaults.encounterKind);
    expect(engageResponse.body.prompt.promptText).toBe(expectedDefaults.promptDefaults.promptText);
    expect(resolveResponse.body.profileOverlayDelta.xpDelta).toBe(expectedDefaults.rewardDefaults.xpReward);
  });

  it("falls back to derived defaults when no persisted template exists", async () => {
    const zone = await getActiveCoreZone(db);
    const templateKey = buildEncounterTemplateKey({
      zoneKind: zone.zoneKind,
      lootTier: zone.lootTier
    });
    await db.query(`DELETE FROM encounter_templates WHERE template_key = $1`, [templateKey]);

    const expectedDefaults = deriveEncounterTemplateDefaults(zone);
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const readResponse = await request(app)
      .get(`/v2/encounters/${spawned.encounter.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const engageResponse = await request(app)
      .post(`/v2/encounters/${spawned.encounter.encounterId}/engage`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(readResponse.body.encounter.encounterKind).toBe(expectedDefaults.encounterKind);
    expect(readResponse.body.encounter.difficultyLabel).toBe(expectedDefaults.difficultyLabel);
    expect(engageResponse.body.prompt.promptText).toBe(expectedDefaults.promptDefaults.promptText);
  });
});
