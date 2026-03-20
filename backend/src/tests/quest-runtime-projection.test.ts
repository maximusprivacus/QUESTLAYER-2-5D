import { randomUUID } from "node:crypto";

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { projectQuestRuntimeById } from "../services/questRuntimeService.js";
import { getQuestById, listZones } from "../services/zoneService.js";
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
    throw new Error("Expected an active core zone for runtime projection tests.");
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

describe("quest runtime projection", () => {
  let db: DatabaseAdapter;
  let resetDb: () => void;

  beforeAll(async () => {
    const harness = await createReusableTestDatabase();
    db = harness.db;
    resetDb = harness.reset;
  }, 120_000);

  beforeEach(() => {
    resetEvaluateReplayCache();
    resetDb();
  });

  it("projects a one-shot AUTO quest as eligible when valid", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Projected eligible AUTO"
    });

    const projected = await projectQuestRuntimeById(db, {
      questId,
      walletAddress: DEFAULT_TEST_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });

    expect(projected?.projection.availabilityState).toBe("eligible");
    expect(projected?.projection.progressState).toBe("not_started");
    expect(projected?.projection.autoCompletableNow).toBe(true);
    expect(projected?.projection.gatingReasons).toEqual([]);
  });

  it("projects a completed one-shot AUTO quest as completed and not eligible", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Projected completed AUTO"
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

    const projected = await projectQuestRuntimeById(db, {
      questId,
      walletAddress: DEFAULT_TEST_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });

    expect(projected?.projection.availabilityState).toBe("completed");
    expect(projected?.projection.progressState).toBe("completed");
    expect(projected?.projection.autoCompletableNow).toBe(false);
    expect(projected?.projection.lastCompletedAt).toBeTruthy();
  });

  it("projects a repeatable AUTO quest as gated during active cooldown", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Projected cooldown AUTO",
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

    const projected = await projectQuestRuntimeById(db, {
      questId,
      walletAddress: ALT_TEST_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });

    expect(projected?.projection.isRepeatable).toBe(true);
    expect(projected?.projection.availabilityState).toBe("gated");
    expect(projected?.projection.progressState).toBe("cooldown_active");
    expect(projected?.projection.gatingReasons).toContain("cooldown_active");
    expect(projected?.projection.cooldownUntilAt).toBeTruthy();
    expect(projected?.projection.autoCompletableNow).toBe(false);
  });

  it("projects a repeatable AUTO quest as eligible again after cooldown expiry", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Projected cooldown expiry AUTO",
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
    await db.query(
      `
        UPDATE quest_cooldowns
        SET cooldown_until_at = NOW() - INTERVAL '1 second',
            status = 'expired'
        WHERE quest_id = $1
          AND wallet_address = $2
      `,
      [questId, ALT_TEST_WALLET]
    );

    const projected = await projectQuestRuntimeById(db, {
      questId,
      walletAddress: ALT_TEST_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });

    expect(projected?.projection.availabilityState).toBe("eligible");
    expect(projected?.projection.progressState).toBe("not_started");
    expect(projected?.projection.gatingReasons).not.toContain("cooldown_active");
    expect(projected?.projection.nextEligibleAt).toBeNull();
    expect(projected?.projection.autoCompletableNow).toBe(true);
  });

  it("projects a stake-gated AUTO quest with the correct gating reason", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);
    const questId = await insertAutoQuest(db, {
      zone: {
        ...zone,
        minStakeUsd: 500
      },
      title: "Projected stake-gated AUTO"
    });

    const projected = await projectQuestRuntimeById(db, {
      questId,
      walletAddress: DEFAULT_TEST_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });

    expect(projected?.projection.availabilityState).toBe("gated");
    expect(projected?.projection.gatingReasons).toContain("stake_required");
    expect(projected?.projection.autoCompletableNow).toBe(false);
  });

  it("projects inactive and expired quests correctly", async () => {
    const zone = await getActiveCoreZone(db);
    const inactiveQuestId = await insertAutoQuest(db, {
      zone,
      title: "Projected inactive AUTO",
      isActive: false
    });
    const expiredQuestId = await insertAutoQuest(db, {
      zone,
      title: "Projected expired AUTO"
    });
    await db.query(
      `
        UPDATE zones
        SET is_temporary = TRUE,
            active_from = NOW() - INTERVAL '2 day',
            active_until = NOW() - INTERVAL '1 hour'
        WHERE zone_id = $1
      `,
      [zone.zoneId]
    );

    const [inactiveProjected, expiredProjected] = await Promise.all([
      projectQuestRuntimeById(db, {
        questId: inactiveQuestId,
        walletAddress: DEFAULT_TEST_WALLET,
        playerPosition: {
          latitude: zone.latitude,
          longitude: zone.longitude
        }
      }),
      projectQuestRuntimeById(db, {
        questId: expiredQuestId,
        walletAddress: DEFAULT_TEST_WALLET,
        playerPosition: {
          latitude: zone.latitude,
          longitude: zone.longitude
        }
      })
    ]);

    expect(inactiveProjected?.projection.gatingReasons).toContain("zone_inactive");
    expect(inactiveProjected?.projection.availabilityState).toBe("gated");
    expect(expiredProjected?.projection.gatingReasons).toContain("zone_inactive");
    expect(expiredProjected?.projection.availabilityState).toBe("gated");
  });

  it("evaluate still completes AUTO quests correctly through the projection-backed path", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Projection-backed evaluate AUTO"
    });
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });
    const projected = await projectQuestRuntimeById(db, {
      questId,
      walletAddress: DEFAULT_TEST_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });

    expect(
      response.events.events.some(
        (event) => event.kind === "quest_completed" && event.ref?.entityId === questId
      )
    ).toBe(true);
    expect(projected?.projection.availabilityState).toBe("completed");
    expect(projected?.projection.lastCompletedAt).toBeTruthy();
  });

  it("quest detail read path returns projection-backed runtime state for an eligible quest", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Detail eligible AUTO"
    });

    const detail = await getQuestById(
      db,
      questId,
      DEFAULT_TEST_WALLET,
      zone.layerId,
      {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    );

    expect(detail?.quest.runtime?.availabilityState).toBe("eligible");
    expect(detail?.quest.runtime?.progressState).toBe("not_started");
    expect(detail?.quest.runtime?.autoCompletableNow).toBe(true);
  });

  it("quest detail read path shows completed one-shot quests as completed and not eligible", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Detail completed AUTO"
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
    const detail = await getQuestById(
      db,
      questId,
      DEFAULT_TEST_WALLET,
      zone.layerId,
      {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    );

    expect(detail?.quest.runtime?.availabilityState).toBe("completed");
    expect(detail?.quest.runtime?.progressState).toBe("completed");
    expect(detail?.quest.runtime?.autoCompletableNow).toBe(false);
  });

  it("quest detail read path shows repeatable cooldown state correctly", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Detail cooldown AUTO",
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
    const detail = await getQuestById(
      db,
      questId,
      ALT_TEST_WALLET,
      zone.layerId,
      {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    );

    expect(detail?.quest.runtime?.availabilityState).toBe("gated");
    expect(detail?.quest.runtime?.progressState).toBe("cooldown_active");
    expect(detail?.quest.runtime?.gatingReasons).toContain("cooldown_active");
    expect(detail?.quest.runtime?.cooldownUntilAt).toBeTruthy();
  });

  it("quest list read path shows stake gating correctly", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);
    const questId = await insertAutoQuest(db, {
      zone: {
        ...zone,
        minStakeUsd: 500
      },
      title: "List stake-gated AUTO"
    });

    const { zones } = await listZones(
      db,
      DEFAULT_TEST_WALLET,
      {
        latitude: zone.latitude,
        longitude: zone.longitude
      },
      zone.layerId
    );
    const listedQuest = zones
      .flatMap((entry) => entry.quests)
      .find((quest) => quest.questId === questId);

    expect(listedQuest?.runtime?.availabilityState).toBe("gated");
    expect(listedQuest?.runtime?.gatingReasons).toContain("stake_required");
    expect(listedQuest?.runtime?.autoCompletableNow).toBe(false);
  });

  it("quest detail shaping remains consistent with evaluate for the same quest/player context", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Read/evaluate consistent AUTO",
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
    const detail = await getQuestById(
      db,
      questId,
      DEFAULT_TEST_WALLET,
      zone.layerId,
      {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    );

    expect(detail?.quest.runtime?.availabilityState).toBe(evaluateQuest?.availabilityState);
    expect(detail?.quest.runtime?.progressState).toBe(evaluateQuest?.progressState);
    expect(detail?.quest.runtime?.cooldownUntilAt).toBe(evaluateQuest?.cooldownUntilAt);
    expect(detail?.quest.runtime?.autoCompletableNow).toBe(evaluateQuest?.autoCompletableNow);
    expect(detail?.quest.runtime?.gatingReasons).toEqual(evaluateQuest?.gating.reasons ?? []);
  });
});
