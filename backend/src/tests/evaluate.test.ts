import { randomUUID } from "node:crypto";

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { getProfile } from "../services/profileService.js";
import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { listRewardEvents, stakeUsd } from "../services/stakingService.js";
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
    throw new Error("Expected an active core zone for evaluate tests.");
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
    moneyRewardUsd?: number;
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
        $1, $2, $3, NULL, $4, $5, 3, 'AUTO', $6::jsonb, $7, $8, $9, $10, $11, $12, $13, FALSE, $14
      )
    `,
    [
      questId,
      input.zone.layerId,
      input.zone.zoneId,
      input.title,
      `${input.title} description`,
      JSON.stringify(validationPayload),
      input.moneyRewardUsd && input.moneyRewardUsd > 0 ? "money" : "standard",
      input.moneyRewardUsd ?? 0,
      input.moneyRewardUsd ?? 0,
      input.moneyRewardUsd ?? 0,
      input.location?.latitude ?? null,
      input.location?.longitude ?? null,
      input.locationRadiusMeters ?? null,
      input.isActive ?? true
    ]
  );
  return questId;
}

async function countQuestCompletions(db: DatabaseAdapter, questId: string, walletAddress: string) {
  const result = await db.query(
    `
      SELECT COUNT(*)::int AS count
      FROM quest_completions
      WHERE quest_id = $1
        AND wallet_address = $2
    `,
    [questId, walletAddress]
  );
  return Number((result.rows[0] as { count: number | string }).count);
}

async function countQuestRuntimeCompletions(
  db: DatabaseAdapter,
  questId: string,
  walletAddress: string
) {
  const result = await db.query(
    `
      SELECT COUNT(*)::int AS count
      FROM quest_runtime_completions
      WHERE quest_id = $1
        AND wallet_address = $2
    `,
    [questId, walletAddress]
  );
  return Number((result.rows[0] as { count: number | string }).count);
}

async function countQuestRewardClaims(
  db: DatabaseAdapter,
  questId: string,
  walletAddress: string
) {
  const result = await db.query(
    `
      SELECT COUNT(*)::int AS count
      FROM quest_reward_claims
      WHERE quest_id = $1
        AND wallet_address = $2
    `,
    [questId, walletAddress]
  );
  return Number((result.rows[0] as { count: number | string }).count);
}

async function countQuestCooldowns(
  db: DatabaseAdapter,
  questId: string,
  walletAddress: string
) {
  const result = await db.query(
    `
      SELECT COUNT(*)::int AS count
      FROM quest_cooldowns
      WHERE quest_id = $1
        AND wallet_address = $2
    `,
    [questId, walletAddress]
  );
  return Number((result.rows[0] as { count: number | string }).count);
}

async function getLatestQuestRewardClaim(
  db: DatabaseAdapter,
  questId: string,
  walletAddress: string
) {
  const result = await db.query<{
    claim_id: string;
    status: string;
    reward_preview: {
      xp?: number;
      reputation?: number;
      moneyUsd?: number;
      label?: string;
    };
  }>(
    `
      SELECT claim_id, status, reward_preview
      FROM quest_reward_claims
      WHERE quest_id = $1
        AND wallet_address = $2
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [questId, walletAddress]
  );
  return result.rows[0] ?? null;
}

async function getLatestQuestCooldown(
  db: DatabaseAdapter,
  questId: string,
  walletAddress: string
) {
  const result = await db.query<{
    cooldown_until_at: string | Date;
    reason_code: string;
    status: string;
  }>(
    `
      SELECT cooldown_until_at, reason_code, status
      FROM quest_cooldowns
      WHERE quest_id = $1
        AND wallet_address = $2
      ORDER BY started_at DESC
      LIMIT 1
    `,
    [questId, walletAddress]
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    ...row,
    cooldown_until_at:
      row.cooldown_until_at instanceof Date
        ? row.cooldown_until_at.toISOString()
        : row.cooldown_until_at
  };
}

describe("evaluateCell AUTO quest progression", () => {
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

  it("completes a zone-anchored AUTO quest when entering a valid authoritative position", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Zone anchored AUTO"
    });
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });
    const beforeProfile = await getProfile(db, DEFAULT_TEST_WALLET);

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });

    const afterProfile = await getProfile(db, DEFAULT_TEST_WALLET);
    const questPatch = response.deltas.questProgressPatches.find((patch) => patch.questId === questId);

    expect(response.events.events.some((event) => event.kind === "quest_completed")).toBe(true);
    expect(questPatch).toMatchObject({
      questId,
      status: "completed",
      xpAwarded: 3,
      rewardClaimed: true
    });
    expect(response.deltas.profileOverlayDelta?.xpDelta).toBe(afterProfile.xp - beforeProfile.xp);
    const targetClaims =
      response.deltas.profileOverlayDelta?.claimsAdded.filter(
        (claim) => claim.sourceRef.entityId === questId
      ) ?? [];
    expect(targetClaims).toHaveLength(1);
    expect(targetClaims[0]?.status).toBe("granted");
    const persistedClaim = await getLatestQuestRewardClaim(db, questId, DEFAULT_TEST_WALLET);
    expect(targetClaims[0]?.claimId).toBe(persistedClaim?.claim_id);
    expect(afterProfile.xp - beforeProfile.xp).toBeGreaterThanOrEqual(3);
    expect(await countQuestCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestRuntimeCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestRewardClaims(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
  });

  it("completes a point AUTO quest when entering the quest pin radius", async () => {
    const zone = await getActiveCoreZone(db);
    const pinPosition = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Pin AUTO",
      location: pinPosition,
      locationRadiusMeters: 18
    });
    const { currentCell } = await getCurrentAndAlternateCell(db, zone.layerId, pinPosition);

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      lat: pinPosition.latitude,
      lng: pinPosition.longitude
    });

    expect(response.events.events.some((event) => event.kind === "quest_completed")).toBe(true);
    expect(
      response.deltas.questProgressPatches.some(
        (patch) => patch.questId === questId && patch.status === "completed"
      )
    ).toBe(true);
    expect(await countQuestCompletions(db, questId, ALT_TEST_WALLET)).toBe(1);
  });

  it("replays the same evaluate transition without duplicate quest completion", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Replay-safe AUTO",
      moneyRewardUsd: 2.5,
      location: {
        latitude: zone.latitude,
        longitude: zone.longitude
      },
      locationRadiusMeters: 20
    });
    await stakeUsd(db, DEFAULT_TEST_WALLET, 25);
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });
    const beforeProfile = await getProfile(db, DEFAULT_TEST_WALLET);

    const first = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });
    const afterFirstProfile = await getProfile(db, DEFAULT_TEST_WALLET);
    const second = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });
    const afterProfile = await getProfile(db, DEFAULT_TEST_WALLET);
    const rewardEvents = await listRewardEvents(db, DEFAULT_TEST_WALLET, 20);

    expect(first.meta.evalId).toBeTruthy();
    expect(second.meta.evalId).toBe(first.meta.evalId);
    expect(second.position.idempotentReplay).toBe(true);
    expect(await countQuestCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestRuntimeCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestRewardClaims(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestCooldowns(db, questId, DEFAULT_TEST_WALLET)).toBe(0);
    expect(afterFirstProfile.xp).toBeGreaterThan(beforeProfile.xp);
    expect(afterProfile.xp).toBe(afterFirstProfile.xp);
    expect(rewardEvents.filter((event) => event.questId === questId)).toHaveLength(1);
  });

  it("does not grant an already-completed AUTO quest again on a later non-replay evaluate", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Already completed AUTO"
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
    const afterFirstProfile = await getProfile(db, DEFAULT_TEST_WALLET);

    const second = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });
    const afterSecondProfile = await getProfile(db, DEFAULT_TEST_WALLET);

    expect(second.position.idempotentReplay).toBe(false);
    expect(
      second.events.events.some(
        (event) => event.kind === "quest_completed" && event.ref?.entityId === questId
      )
    ).toBe(false);
    expect(
      second.deltas.questProgressPatches.some(
        (patch) => patch.questId === questId && patch.status === "completed"
      )
    ).toBe(false);
    expect(second.deltas.profileOverlayDelta).toBeNull();
    expect(afterSecondProfile.xp).toBe(afterFirstProfile.xp);
    expect(await countQuestCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
  });

  it("does not complete a stake-gated AUTO quest when the stake gate fails", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);
    const questId = await insertAutoQuest(db, {
      zone: {
        ...zone,
        minStakeUsd: 500
      },
      title: "Stake gated AUTO"
    });
    const { currentCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });

    const gatedQuest = response.visibility.quests.find((quest) => quest.questId === questId);
    expect(gatedQuest?.gating.reasons).toContain("stake_required");
    expect(
      response.events.events.some(
        (event) => event.kind === "quest_completed" && event.ref?.entityId === questId
      )
    ).toBe(false);
    expect(response.deltas.profileOverlayDelta).toBeNull();
    expect(await countQuestCompletions(db, questId, ALT_TEST_WALLET)).toBe(0);
  });

  it("does not complete an expired AUTO quest", async () => {
    const zone = await getActiveCoreZone(db);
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
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Expired AUTO"
    });
    const { currentCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });

    expect(response.events.events.some((event) => event.kind === "quest_completed")).toBe(false);
    expect(
      response.deltas.questProgressPatches.some(
        (patch) => patch.questId === questId && patch.status === "completed"
      )
    ).toBe(false);
    expect(response.deltas.profileOverlayDelta).toBeNull();
    expect(await countQuestCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(0);
  });

  it("does not complete an inactive AUTO quest", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Inactive AUTO",
      isActive: false
    });
    const { currentCell } = await getCurrentAndAlternateCell(db, zone.layerId, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });

    expect(response.visibility.quests.some((quest) => quest.questId === questId)).toBe(false);
    expect(
      response.events.events.some(
        (event) => event.kind === "quest_completed" && event.ref?.entityId === questId
      )
    ).toBe(false);
    expect(
      response.deltas.questProgressPatches.some(
        (patch) => patch.questId === questId && patch.status === "completed"
      )
    ).toBe(false);
    expect(await countQuestCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(0);
  });

  it("returns no success delta when the player is outside a point AUTO quest radius", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Far pin AUTO",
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
    const { currentCell: focusCell } = await getCurrentAndAlternateCell(db, zone.layerId, farPosition);

    const response = await evaluateCell(db, zone.layerId, focusCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      lat: farPosition.latitude,
      lng: farPosition.longitude
    });

    const quest = response.visibility.quests.find((entry) => entry.questId === questId);
    expect(quest?.gating.reasons).toContain("distance_too_far");
    expect(
      response.events.events.some(
        (event) => event.kind === "quest_completed" && event.ref?.entityId === questId
      )
    ).toBe(false);
    expect(
      response.deltas.questProgressPatches.some(
        (patch) => patch.questId === questId && patch.status === "completed"
      )
    ).toBe(false);
    expect(await countQuestCompletions(db, questId, ALT_TEST_WALLET)).toBe(0);
  });

  it("persists claim rows and cooldown rows for repeatable AUTO quest completion", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Repeatable AUTO with cooldown",
      validationPayload: {
        repeatable: true,
        successCooldownSec: 900
      }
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

    expect(await countQuestCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(0);
    expect(await countQuestRuntimeCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestRewardClaims(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestCooldowns(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    const targetClaims =
      response.deltas.profileOverlayDelta?.claimsAdded.filter(
        (claim) => claim.sourceRef.entityId === questId
      ) ?? [];
    const targetCooldowns =
      response.deltas.profileOverlayDelta?.cooldownsStarted.filter(
        (cooldown) => cooldown.ref.entityId === questId
      ) ?? [];
    expect(targetClaims).toHaveLength(1);
    expect(targetCooldowns).toHaveLength(1);
    const persistedClaim = await getLatestQuestRewardClaim(db, questId, DEFAULT_TEST_WALLET);
    const persistedCooldown = await getLatestQuestCooldown(db, questId, DEFAULT_TEST_WALLET);
    expect(targetClaims[0]?.claimId).toBe(persistedClaim?.claim_id);
    expect(targetCooldowns[0]?.expiresAt).toBe(persistedCooldown?.cooldown_until_at);
    expect(
      response.events.events.some(
        (event) => event.kind === "cooldown_started" && event.ref?.entityId === questId
      )
    ).toBe(true);
  });

  it("does not create duplicate persisted claim or cooldown rows on replay for repeatable AUTO quests", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Replay-safe repeatable AUTO",
      validationPayload: {
        repeatable: true,
        successCooldownSec: 600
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
    const replay = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });

    expect(replay.position.idempotentReplay).toBe(true);
    expect(await countQuestRuntimeCompletions(db, questId, ALT_TEST_WALLET)).toBe(1);
    expect(await countQuestRewardClaims(db, questId, ALT_TEST_WALLET)).toBe(1);
    expect(await countQuestCooldowns(db, questId, ALT_TEST_WALLET)).toBe(1);
  });

  it("blocks repeatable AUTO quest progression while persisted cooldown is active", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Cooldown blocked AUTO",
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
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zone.latitude,
      lng: zone.longitude
    });
    resetEvaluateReplayCache();

    const blocked = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });
    const blockedQuest = blocked.visibility.quests.find((quest) => quest.questId === questId);

    expect(blockedQuest?.gating.reasons).toContain("cooldown_active");
    expect(blocked.events.events.some((event) => event.kind === "quest_completed")).toBe(false);
    expect(blocked.deltas.profileOverlayDelta).toBeNull();
    expect(await countQuestRuntimeCompletions(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestRewardClaims(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
    expect(await countQuestCooldowns(db, questId, DEFAULT_TEST_WALLET)).toBe(1);
  });

  it("allows repeatable AUTO quest progression again after persisted cooldown expiry", async () => {
    const zone = await getActiveCoreZone(db);
    const questId = await insertAutoQuest(db, {
      zone,
      title: "Cooldown expiry AUTO",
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
    resetEvaluateReplayCache();

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      lat: zone.latitude,
      lng: zone.longitude
    });

    const targetClaims =
      response.deltas.profileOverlayDelta?.claimsAdded.filter(
        (claim) => claim.sourceRef.entityId === questId
      ) ?? [];
    const targetCooldowns =
      response.deltas.profileOverlayDelta?.cooldownsStarted.filter(
        (cooldown) => cooldown.ref.entityId === questId
      ) ?? [];
    expect(
      response.events.events.some(
        (event) => event.kind === "quest_completed" && event.ref?.entityId === questId
      )
    ).toBe(true);
    expect(targetClaims).toHaveLength(1);
    expect(targetCooldowns).toHaveLength(1);
    expect(await countQuestRuntimeCompletions(db, questId, ALT_TEST_WALLET)).toBe(2);
    expect(await countQuestRewardClaims(db, questId, ALT_TEST_WALLET)).toBe(2);
    expect(await countQuestCooldowns(db, questId, ALT_TEST_WALLET)).toBe(2);
  });
});
