import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import type { PlaceReadSummaryDTO, QuestReadDetailDTO, QuestReadSummaryDTO } from "../../shared/dto";
import {
  adaptV2QuestDetailToLegacyQuest,
  adaptV2QuestSummaryToLegacyQuest
} from "../src/game/v2ContentAdapters";
import type { QuestSummary } from "../src/game/types";

function readFile(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("adaptV2QuestSummaryToLegacyQuest overlays runtime-aligned summary fields onto legacy quest state", () => {
  const fallbackQuest: QuestSummary = {
    questId: "quest-1",
    layerId: "core",
    zoneId: "zone-1",
    creatorWalletAddress: null,
    title: "Legacy quest",
    description: "Legacy description",
    xpReward: 30,
    questCategory: "standard",
    rewardUsdTier0: 0,
    rewardUsdTier10: 0,
    rewardUsdTier100: 0,
    resolvedRewardUsd: 0,
    rewardLockedTierUsd: 0,
    requiredConfirmation: "QUESTION",
    validationPayload: { prompt: "legacy" },
    isDefault: true,
    isActive: true,
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const placeSummary: PlaceReadSummaryDTO = {
    ref: { entityType: "place", entityId: "place-1" },
    placeId: "place-1",
    slug: "clocktower",
    name: "Clocktower",
    placeKind: "landmark",
    centroid: { lat: 49.75, lng: 13.37 },
    localityLabel: "Plzen",
    regionLabel: "West Bohemia",
    distanceMeters: 12,
    socialMeta: {
      followable: {
        enabled: true,
        slug: "clocktower",
        followerCount: 9,
        recentActivityAt: null
      },
      syncOrigin: null,
      externalRefs: {},
      coverImageUrl: null,
      activitySummary: null,
      overlay: null
    },
    linkedCounts: { zones: 1, quests: 1 },
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const v2Quest: QuestReadSummaryDTO = {
    ref: { entityType: "quest", entityId: "quest-1", layerId: "core" },
    questId: "quest-1",
    layerId: "core",
    title: "Runtime quest",
    questCategory: "money",
    requiredConfirmation: "AUTO",
    xpReward: 120,
    creatorNickname: "Rhea",
    imageUrl: "https://example.com/runtime-quest.jpg",
    location: { lat: 49.75, lng: 13.37 },
    zoneRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    placeRef: { entityType: "place", entityId: "place-1" },
    rewardPreview: {
      xpReward: 120,
      moneyUsd: 5,
      rewardLockedTierUsd: 0,
      claimHint: null
    },
    runtime: {
      availabilityState: "gated",
      progressState: "cooldown_active",
      gating: {
        isGated: true,
        reasons: ["stake_required"],
        unlockHint: "Stake more."
      },
      isRepeatable: true,
      cooldownUntilAt: "2026-03-21T10:00:00.000Z",
      nextEligibleAt: "2026-03-21T10:00:00.000Z",
      lastCompletedAt: "2026-03-20T10:00:00.000Z",
      autoCompletableNow: false,
      distanceMeters: 44
    },
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const adapted = adaptV2QuestSummaryToLegacyQuest(v2Quest, fallbackQuest, placeSummary);

  assert.equal(adapted.title, "Runtime quest");
  assert.equal(adapted.questCategory, "money");
  assert.equal(adapted.runtimeAvailabilityState, "gated");
  assert.equal(adapted.runtimeProgressState, "cooldown_active");
  assert.equal(adapted.isRepeatable, true);
  assert.equal(adapted.runtimeDistanceMeters, 44);
  assert.equal(adapted.placeSummary?.placeId, "place-1");
});

test("adaptV2QuestDetailToLegacyQuest preserves legacy validation payload while adopting v2 detail fields", () => {
  const fallbackQuest: QuestSummary = {
    questId: "quest-1",
    layerId: "core",
    zoneId: "zone-1",
    creatorWalletAddress: null,
    title: "Legacy quest",
    description: "Legacy description",
    xpReward: 30,
    questCategory: "standard",
    rewardUsdTier0: 0,
    rewardUsdTier10: 0,
    rewardUsdTier100: 0,
    resolvedRewardUsd: 0,
    rewardLockedTierUsd: 0,
    requiredConfirmation: "QUESTION",
    validationPayload: { prompt: "legacy prompt" },
    isDefault: true,
    isActive: true,
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const detail: QuestReadDetailDTO = {
    ref: { entityType: "quest", entityId: "quest-1", layerId: "core" },
    questId: "quest-1",
    layerId: "core",
    title: "Runtime quest",
    description: "Runtime description",
    questCategory: "standard",
    requiredConfirmation: "QUESTION",
    xpReward: 80,
    creatorWalletAddress: "0xcreator",
    creatorNickname: "Rhea",
    imageUrl: null,
    location: { lat: 49.75, lng: 13.37 },
    zoneRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    placeRef: null,
    routeRef: null,
    rewardPreview: {
      xpReward: 80,
      moneyUsd: 0,
      rewardLockedTierUsd: 0,
      claimHint: null
    },
    runtime: {
      availabilityState: "eligible",
      progressState: "not_started",
      gating: {
        isGated: false,
        reasons: [],
        unlockHint: null
      },
      isRepeatable: false,
      cooldownUntilAt: null,
      nextEligibleAt: null,
      lastCompletedAt: null,
      autoCompletableNow: true,
      distanceMeters: 9
    },
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const adapted = adaptV2QuestDetailToLegacyQuest(detail, fallbackQuest, null);

  assert.equal(adapted.description, "Legacy description");
  assert.deepEqual(adapted.validationPayload, { prompt: "legacy prompt" });
  assert.equal(adapted.creatorWalletAddress, "0xcreator");
  assert.equal(adapted.autoCompletableNow, true);
});

test("QuestLayerPage and standalone quest route adopt v2 quest seams with explicit legacy fallback", () => {
  const questLayerPage = readFile("frontend/src/components/QuestLayerPage.tsx");
  const questPage = readFile("frontend/src/pages/quest/[questId].tsx");
  const detailHook = readFile("frontend/src/runtime/useEntityDetailState.ts");

  assert.match(questLayerPage, /fetchV2QuestList\(/);
  assert.match(questLayerPage, /useEntityDetailState\(/);
  assert.match(detailHook, /fetchV2QuestDetail\(/);
  assert.match(detailHook, /adaptV2QuestDetailToLegacyQuest/);
  assert.match(detailHook, /apiRequest<QuestDetailsResponse>\(/);

  assert.match(questPage, /fetchV2QuestDetail\(/);
  assert.match(questPage, /fetchV2ZoneDetail\(/);
  assert.match(questPage, /adaptV2QuestDetailToLegacyQuest/);
  assert.match(questPage, /apiRequest<QuestDetailsResponse>\(/);
});
