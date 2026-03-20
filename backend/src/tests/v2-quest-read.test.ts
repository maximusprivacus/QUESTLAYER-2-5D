import { randomUUID } from "node:crypto";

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
    throw new Error("Expected an active core zone for v2 quest read tests.");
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

async function insertAutoQuest(
  db: DatabaseAdapter,
  input: {
    zone: ZoneSummary;
    title: string;
    location?: Coordinates | null;
    locationRadiusMeters?: number | null;
    isActive?: boolean;
    validationPayload?: Record<string, unknown>;
  }
) {
  const questId = randomUUID();
  const validationPayload = {
    mode: "proximity",
    requiredWithinMeters: 12,
    ...(input.validationPayload ?? {})
  };
  await db.query(
    `
      INSERT INTO quests (
        quest_id,
        layer_id,
        zone_id,
        creator_wallet_address,
        title,
        description,
        xp_reward,
        required_confirmation,
        validation_payload,
        quest_category,
        reward_usd_tier0,
        reward_usd_tier10,
        reward_usd_tier100,
        location_latitude,
        location_longitude,
        location_radius_meters,
        is_default,
        is_active
      )
      VALUES (
        $1, $2, $3, NULL, $4, $5, 3, 'AUTO', $6::jsonb, 'standard', 0, 0, 0, $7, $8, $9, FALSE, $10
      )
    `,
    [
      questId,
      input.zone.layerId,
      input.zone.zoneId,
      input.title,
      `${input.title} description`,
      JSON.stringify(validationPayload),
      input.location?.latitude ?? null,
      input.location?.longitude ?? null,
      input.locationRadiusMeters ?? null,
      input.isActive ?? true
    ]
  );
  return questId;
}

describe("v2 quest read endpoint", () => {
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

  it("returns projection-backed eligible quest state", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "V2 eligible AUTO"
    });

    const response = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.quest.questId).toBe(questId);
    expect(response.body.quest.runtime.availabilityState).toBe("eligible");
    expect(response.body.quest.runtime.progressState).toBe("not_started");
    expect(response.body.quest.runtime.autoCompletableNow).toBe(true);
    expect(response.body.quest.zoneRef.entityId).toBe(zone.zoneId);
  });

  it("returns completed/not eligible for a completed one-shot quest", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "V2 completed AUTO"
    });
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });

    const response = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.quest.runtime.availabilityState).toBe("completed");
    expect(response.body.quest.runtime.progressState).toBe("completed");
    expect(response.body.quest.runtime.autoCompletableNow).toBe(false);
  });

  it("returns cooldown-active runtime state for repeatable cooldown quest", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "V2 cooldown AUTO",
      validationPayload: {
        repeatable: true,
        successCooldownSec: 900
      }
    });
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });

    const response = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: ALT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.quest.runtime.availabilityState).toBe("gated");
    expect(response.body.quest.runtime.progressState).toBe("cooldown_active");
    expect(response.body.quest.runtime.gating.reasons).toContain("cooldown_active");
    expect(response.body.quest.runtime.cooldownUntilAt).toBeTruthy();
  });

  it("returns correct gating for stake-gated quest", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);
    const questId = await insertAutoQuest(db, {
      zone: {
        ...zone,
        minStakeUsd: 500
      },
      title: "V2 stake-gated AUTO"
    });

    const response = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(response.body.quest.runtime.availabilityState).toBe("gated");
    expect(response.body.quest.runtime.gating.reasons).toContain("stake_required");
    expect(response.body.quest.runtime.autoCompletableNow).toBe(false);
  });

  it("uses optional player lat/lng to affect distance and eligibility consistently", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "V2 distance-aware AUTO",
      location: {
        latitude: zone.latitude,
        longitude: zone.longitude
      },
      locationRadiusMeters: 12
    });
    const farPosition = {
      latitude: zone.latitude + 0.00024,
      longitude: zone.longitude + 0.00024
    };

    const nearResponse = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);
    const farResponse = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: farPosition.latitude,
        lng: farPosition.longitude
      })
      .expect(200);

    expect(nearResponse.body.quest.runtime.availabilityState).toBe("eligible");
    expect(farResponse.body.quest.runtime.availabilityState).toBe("gated");
    expect(farResponse.body.quest.runtime.gating.reasons).toContain("distance_too_far");
    expect(farResponse.body.quest.runtime.distanceMeters).toBeGreaterThan(
      nearResponse.body.quest.runtime.distanceMeters
    );
  });

  it("remains consistent with evaluate for the same player context", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "V2/evaluate consistent AUTO",
      validationPayload: {
        repeatable: true,
        successCooldownSec: 900
      }
    });
    const { currentCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    const evaluateResponse = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });
    const evaluateQuest = evaluateResponse.visibility.quests.find((quest) => quest.questId === questId);

    const readResponse = await request(app)
      .get(`/v2/quests/${questId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: zone.latitude,
        lng: zone.longitude
      })
      .expect(200);

    expect(readResponse.body.quest.runtime.availabilityState).toBe(evaluateQuest?.availabilityState);
    expect(readResponse.body.quest.runtime.progressState).toBe(evaluateQuest?.progressState);
    expect(readResponse.body.quest.runtime.cooldownUntilAt).toBe(evaluateQuest?.cooldownUntilAt);
    expect(readResponse.body.quest.runtime.autoCompletableNow).toBe(evaluateQuest?.autoCompletableNow);
    expect(readResponse.body.quest.runtime.gating.reasons).toEqual(
      evaluateQuest?.gating.reasons ?? []
    );
  });
});
