import { newDb } from "pg-mem";
import { beforeAll, describe, expect, it } from "vitest";

import { initializeDatabase } from "../db/init.js";
import { DEFAULT_WALLET_ADDRESS, getProfile, upsertProfile } from "../services/profileService.js";
import { completeQuest, createQuest } from "../services/questService.js";
import { getMessageThread, sendMessage } from "../services/messageService.js";
import { listZones } from "../services/zoneService.js";
import { getLayerWorld, listLayerDefinitions } from "../services/layerService.js";
import { listGridCells } from "../services/gridService.js";
import {
  getStakingOverview,
  listRewardEvents,
  stakeUsd,
  withdrawYield
} from "../services/stakingService.js";
import type { DatabaseAdapter } from "../types/domain.js";

const SECOND_WALLET = "0x7a1e2c3b4d5f60718293a4b5c6d7e8f901234002";

async function createTestDatabase() {
  const database = newDb({
    autoCreateForeignKeyIndices: true
  });
  const adapter = database.adapters.createPg();
  const pool = new adapter.Pool() as unknown as DatabaseAdapter;
  await initializeDatabase(pool);
  return pool;
}

describe("QuestLayer backend services", () => {
  let db: DatabaseAdapter;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 120_000);

  it("returns seeded zones with distance data for discovery", async () => {
    const { zones } = await listZones(db, DEFAULT_WALLET_ADDRESS, {
      latitude: 49.7475,
      longitude: 13.3776
    });

    expect(zones.length).toBeGreaterThan(80);
    expect(zones[0]?.distanceMeters).toBeTypeOf("number");
  });

  it("returns layer definitions and a world bootstrap payload", async () => {
    const layers = await listLayerDefinitions(db);
    const layerIds = new Set(layers.map((layer) => layer.layerId));

    expect(layerIds.has("core")).toBe(true);
    expect(layerIds.has("ghost")).toBe(true);

    const coreWorld = await getLayerWorld(db, {
      layerId: "core",
      walletAddress: DEFAULT_WALLET_ADDRESS
    });
    const ghostWorld = await getLayerWorld(db, {
      layerId: "ghost",
      walletAddress: DEFAULT_WALLET_ADDRESS
    });

    expect(coreWorld.world.zoneCount).toBeGreaterThan(80);
    expect(coreWorld.world.standaloneQuests?.length ?? 0).toBeGreaterThan(0);
    expect(coreWorld.world.grid.cellSizeMeters).toBe(10);
    expect(coreWorld.world.grid.cellsPreview.length).toBeGreaterThan(0);
    expect(ghostWorld.world.zoneCount).toBeGreaterThanOrEqual(20);
    expect(
      ghostWorld.world.zones.every((zone) => zone.layerId === "ghost")
    ).toBe(true);
  });

  it("returns nearby grid cells from the persisted grid table", async () => {
    const cells = await listGridCells(db, {
      layerId: "core",
      playerPosition: {
        latitude: 49.7475,
        longitude: 13.3776
      },
      maxDistanceMeters: 160
    });

    expect(cells.length).toBeGreaterThan(0);
    expect(cells[0].distanceMeters).toBeTypeOf("number");
    expect(cells.every((cell) => cell.layerId === "core")).toBe(true);
  });

  it("completes an AUTO quest and updates XP", async () => {
    const { zones } = await listZones(db, DEFAULT_WALLET_ADDRESS);
    const autoZone = zones.find((zone) => zone.quests[0]?.requiredConfirmation === "AUTO");
    if (!autoZone) {
      throw new Error("Expected an AUTO quest in seed data.");
    }

    const beforeProfile = await getProfile(db, DEFAULT_WALLET_ADDRESS);
    await completeQuest(db, {
      questId: autoZone.quests[0].questId,
      walletAddress: DEFAULT_WALLET_ADDRESS,
      playerPosition: {
        latitude: autoZone.latitude,
        longitude: autoZone.longitude
      }
    });
    const afterProfile = await getProfile(db, DEFAULT_WALLET_ADDRESS);

    expect(afterProfile.xp).toBe(beforeProfile.xp + 1);
  });

  it("rewards the creator when another player completes a community quest", async () => {
    const beforeCreate = await getProfile(db, DEFAULT_WALLET_ADDRESS);
    const { zones } = await listZones(db);
    const zone = zones[0];

    const createdQuest = await createQuest(db, {
      creatorWalletAddress: DEFAULT_WALLET_ADDRESS,
      zoneId: zone.zoneId,
      title: "Community pulse check",
      description: "Drop into the node and stabilize the signal shimmer.",
      requiredConfirmation: "AUTO",
      validationPayload: {
        requiredWithinMeters: 12
      }
    });
    const afterCreate = await getProfile(db, DEFAULT_WALLET_ADDRESS);

    const completion = await completeQuest(db, {
      questId: createdQuest.quest?.questId ?? "",
      walletAddress: SECOND_WALLET,
      playerPosition: {
        latitude: zone.latitude,
        longitude: zone.longitude
      }
    });
    const afterReward = await getProfile(db, DEFAULT_WALLET_ADDRESS);

    expect(afterCreate.xp).toBe(beforeCreate.xp - 10);
    expect(completion.creatorRewardGranted).toBe(true);
    expect(afterReward.xp).toBe(afterCreate.xp + 1);
  });

  it("stores and fetches encrypted message payloads", async () => {
    await sendMessage(db, {
      fromAddress: DEFAULT_WALLET_ADDRESS,
      toAddress: SECOND_WALLET,
      encryptedContent: "ZW5jcnlwdGVkLXBheWxvYWQ="
    });
    const thread = await getMessageThread(db, DEFAULT_WALLET_ADDRESS, SECOND_WALLET);

    expect(thread).toHaveLength(1);
    expect(thread[0].encryptedContent).toBe("ZW5jcnlwdGVkLXBheWxvYWQ=");
  });

  it("creates a profile with a chosen nickname for the login flow", async () => {
    const walletAddress = "0x1111111111111111111111111111111111111111";
    const overview = await upsertProfile(db, walletAddress, "Quest Rookie");

    expect(overview.profile.walletAddress).toBe(walletAddress);
    expect(overview.profile.nickname).toBe("Quest Rookie");
    expect(overview.profile.xp).toBeGreaterThanOrEqual(14);
  });

  it("supports staking tiers, yield withdraw, and money quest rewards", async () => {
    const wallet = DEFAULT_WALLET_ADDRESS;
    const beforeStaking = await getStakingOverview(db, wallet);
    expect(beforeStaking.tier).toBe("none");

    const afterStake = await stakeUsd(db, wallet, 125);
    expect(afterStake.tier).toBe("tier100");

    const { zones } = await listZones(db, wallet);
    const moneyQuestZone = zones.find(
      (zone) =>
        zone.lifecycle === "active" &&
        zone.quests.some(
          (quest) =>
            quest.questCategory === "money" &&
            quest.requiredConfirmation === "AUTO" &&
            !quest.completedByUser
        )
    );
    if (!moneyQuestZone) {
      throw new Error("Expected at least one active AUTO money quest.");
    }

    const moneyQuest = moneyQuestZone.quests.find(
      (quest) => quest.questCategory === "money" && quest.requiredConfirmation === "AUTO"
    );
    if (!moneyQuest) {
      throw new Error("Expected money quest.");
    }

    const completion = await completeQuest(db, {
      questId: moneyQuest.questId,
      walletAddress: wallet,
      playerPosition: {
        latitude: moneyQuestZone.latitude,
        longitude: moneyQuestZone.longitude
      }
    });

    expect(completion.moneyRewardUsd).toBeGreaterThan(0);

    const withdrawn = await withdrawYield(db, SECOND_WALLET);
    expect(withdrawn.withdrawnUsd).toBeGreaterThan(0);

    const rewardEvents = await listRewardEvents(db, wallet, 20);
    const secondWalletEvents = await listRewardEvents(db, SECOND_WALLET, 20);
    expect(rewardEvents.some((event) => event.source === "money_quest")).toBe(true);
    expect(secondWalletEvents.some((event) => event.source === "staking_yield_withdraw")).toBe(true);
  });

  it("blocks quest completion for scheduled temporary zones", async () => {
    const { zones } = await listZones(db, DEFAULT_WALLET_ADDRESS);
    const scheduledZone = zones.find((zone) => zone.lifecycle === "scheduled" && zone.quests.length > 0);
    if (!scheduledZone) {
      throw new Error("Expected at least one scheduled temporary zone.");
    }

    const quest = scheduledZone.quests[0];
    if (!quest) {
      throw new Error("Expected quest in scheduled zone.");
    }

    const completionInput =
      quest.requiredConfirmation === "QUESTION"
        ? { answer: String(quest.validationPayload.answer ?? "unknown") }
        : quest.requiredConfirmation === "SCAN_QR"
          ? { qrToken: String(quest.validationPayload.token ?? "unknown") }
          : quest.requiredConfirmation === "PHOTO"
            ? { photoReference: "proof-photo.jpg" }
            : {};

    await expect(
      completeQuest(db, {
        questId: quest.questId,
        walletAddress: DEFAULT_WALLET_ADDRESS,
        playerPosition: {
          latitude: scheduledZone.latitude,
          longitude: scheduledZone.longitude
        },
        ...completionInput
      })
    ).rejects.toThrow(/not active yet/i);
  });
});
