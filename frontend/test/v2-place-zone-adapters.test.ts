import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import type { PlaceReadSummaryDTO, ZoneReadDetailDTO, ZoneReadSummaryDTO } from "../../shared/dto";
import {
  adaptV2ZoneDetailToLegacyZoneDetails,
  mergeLegacyZoneWithV2Summary
} from "../src/game/v2ContentAdapters";
import type { QuestSummary, ZoneSummary } from "../src/game/types";

function readQuestLayerPage() {
  return readFileSync(
    resolve(process.cwd(), "frontend/src/components/QuestLayerPage.tsx"),
    "utf8"
  );
}

test("mergeLegacyZoneWithV2Summary overlays runtime-aligned v2 zone fields onto legacy zone state", () => {
  const legacyZone: ZoneSummary = {
    zoneId: "zone-1",
    layerId: "core",
    name: "Legacy Zone",
    slug: "legacy-zone",
    latitude: 49.75,
    longitude: 13.37,
    radius: 120,
    lootScore: 20,
    lootTier: "low",
    lootTable: ["legacy"],
    shapeSeed: 4,
    isTemporary: false,
    activeFrom: null,
    activeUntil: null,
    lifecycle: "active",
    startsInSeconds: null,
    endsInSeconds: null,
    isLive: true,
    eventTag: null,
    district: "Legacy district",
    createdAt: "2026-03-20T10:00:00.000Z",
    quests: [],
    distanceMeters: 90
  };
  const placeSummary: PlaceReadSummaryDTO = {
    ref: { entityType: "place", entityId: "place-1" },
    placeId: "place-1",
    slug: "river-gate",
    name: "River Gate",
    placeKind: "landmark",
    centroid: { lat: 49.75, lng: 13.37 },
    localityLabel: "Plzen",
    regionLabel: "West Bohemia",
    distanceMeters: 12,
    socialMeta: {
      followable: {
        enabled: true,
        slug: "river-gate",
        followerCount: 12,
        recentActivityAt: null
      },
      syncOrigin: null,
      externalRefs: {},
      coverImageUrl: null,
      activitySummary: null,
      overlay: null
    },
    linkedCounts: { zones: 1, quests: 2 },
    createdAt: "2026-03-20T10:00:00.000Z"
  };
  const v2Zone: ZoneReadSummaryDTO = {
    ref: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    zoneId: "zone-1",
    layerId: "core",
    name: "Runtime Zone",
    slug: "runtime-zone",
    zoneKind: "event",
    placeRef: { entityType: "place", entityId: "place-1" },
    location: { lat: 49.751, lng: 13.371 },
    radius: 180,
    sizeTier: "L",
    timing: {
      lifecycle: "scheduled",
      startsAt: "2026-03-21T09:00:00.000Z",
      endsAt: "2026-03-21T12:00:00.000Z",
      timeRemainingSec: null
    },
    runtime: {
      availabilityState: "gated",
      presenceState: "nearby",
      gating: {
        isGated: true,
        reasons: ["stake_required"],
        unlockHint: "Stake more."
      },
      distanceMeters: 25
    },
    lootPreview: {
      lootTier: "high",
      lootTable: ["signal", "shard"],
      dropRatePct: 55,
      pinXpTotal: 180
    },
    activeQuestCount: 3,
    visibleEncounterCount: 2,
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const merged = mergeLegacyZoneWithV2Summary(legacyZone, v2Zone, placeSummary);

  assert.equal(merged.name, "Runtime Zone");
  assert.equal(merged.zoneKind, "event");
  assert.equal(merged.runtimeAvailabilityState, "gated");
  assert.equal(merged.status, "nearby");
  assert.equal(merged.visibleEncounterCount, 2);
  assert.equal(merged.placeSummary?.placeId, "place-1");
  assert.deepEqual(merged.gating?.reasons, ["stake_required"]);
});

test("adaptV2ZoneDetailToLegacyZoneDetails preserves legacy quest fields while attaching v2 linked encounters", () => {
  const fallbackQuest: QuestSummary = {
    questId: "quest-1",
    layerId: "core",
    zoneId: "zone-1",
    creatorWalletAddress: null,
    title: "Legacy quest",
    description: "Legacy description",
    xpReward: 40,
    questCategory: "standard",
    rewardUsdTier0: 0,
    rewardUsdTier10: 0,
    rewardUsdTier100: 0,
    resolvedRewardUsd: 0,
    rewardLockedTierUsd: 0,
    requiredConfirmation: "QUESTION",
    validationPayload: {},
    isDefault: true,
    isActive: true,
    createdAt: "2026-03-20T10:00:00.000Z",
    completedByUser: false
  };
  const fallbackZone: ZoneSummary = {
    zoneId: "zone-1",
    layerId: "core",
    name: "Legacy Zone",
    slug: "legacy-zone",
    latitude: 49.75,
    longitude: 13.37,
    radius: 120,
    lootScore: 20,
    lootTier: "low",
    lootTable: ["legacy"],
    shapeSeed: 4,
    isTemporary: false,
    activeFrom: null,
    activeUntil: null,
    lifecycle: "active",
    startsInSeconds: null,
    endsInSeconds: null,
    isLive: true,
    eventTag: null,
    district: null,
    createdAt: "2026-03-20T10:00:00.000Z",
    quests: [fallbackQuest]
  };
  const v2Detail: ZoneReadDetailDTO = {
    ref: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    zoneId: "zone-1",
    layerId: "core",
    name: "Runtime Zone",
    slug: "runtime-zone",
    zoneKind: "standard",
    placeRef: null,
    location: { lat: 49.75, lng: 13.37 },
    radius: 120,
    sizeTier: "M",
    timing: {
      lifecycle: "active",
      startsAt: null,
      endsAt: null,
      timeRemainingSec: 1200
    },
    runtime: {
      availabilityState: "active",
      presenceState: "inside",
      gating: {
        isGated: false,
        reasons: [],
        unlockHint: null
      },
      distanceMeters: 5
    },
    lootPreview: {
      lootTier: "medium",
      lootTable: ["signal"],
      dropRatePct: 30,
      pinXpTotal: 90
    },
    activeQuestCount: 1,
    visibleEncounterCount: 1,
    linkedQuests: [
      {
        ref: { entityType: "quest", entityId: "quest-1", layerId: "core" },
        questId: "quest-1",
        layerId: "core",
        title: "Runtime quest",
        questCategory: "money",
        requiredConfirmation: "AUTO",
        xpReward: 120,
        creatorNickname: "Guide",
        imageUrl: null,
        location: null,
        zoneRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
        placeRef: null,
        rewardPreview: {
          xpReward: 120,
          moneyUsd: 4,
          rewardLockedTierUsd: 0,
          claimHint: null
        },
        runtime: {
          availabilityState: "eligible",
          progressState: "not_started",
          gating: { isGated: false, reasons: [], unlockHint: null },
          isRepeatable: false,
          cooldownUntilAt: null,
          nextEligibleAt: null,
          lastCompletedAt: null,
          autoCompletableNow: true,
          distanceMeters: 5
        },
        createdAt: "2026-03-20T10:00:00.000Z"
      }
    ],
    linkedEncounters: [
      {
        encounterId: "enc-1",
        kind: "rift",
        location: { lat: 49.75, lng: 13.37 },
        status: "visible",
        despawnsAt: null,
        encounterKind: "anomaly",
        spawnState: "active",
        visibilityState: "engageable",
        difficultyLabel: "mid",
        distanceMeters: 9,
        expiresAt: null,
        cooldownUntilAt: null,
        engageable: true,
        isVisibleInSlice: true,
        gating: { isGated: false, reasons: [], unlockHint: null },
        sourceRef: { entityType: "zone", entityId: "zone-1", layerId: "core" }
      }
    ],
    createdAt: "2026-03-20T10:00:00.000Z"
  };

  const merged = adaptV2ZoneDetailToLegacyZoneDetails({
    zone: v2Detail,
    fallback: fallbackZone,
    reviews: [],
    reviewStats: {
      averageRating: 4.8,
      reviewCount: 3
    }
  });

  assert.equal(merged.quests[0]?.description, "Legacy description");
  assert.equal(merged.quests[0]?.resolvedRewardUsd, 4);
  assert.equal(merged.linkedEncounters?.length, 1);
  assert.equal(merged.reviewStats.reviewCount, 3);
});

test("QuestLayerPage adopts v2 place and zone content seams with legacy fallback still present", () => {
  const source = readQuestLayerPage();
  const detailHook = readFileSync(
    resolve(process.cwd(), "frontend/src/runtime/useEntityDetailState.ts"),
    "utf8"
  );

  assert.match(source, /fetchV2ZoneList\(/);
  assert.match(source, /fetchV2PlaceList\(/);
  assert.match(source, /useEntityDetailState\(/);
  assert.match(detailHook, /fetchV2ZoneDetail\(/);
  assert.match(detailHook, /fetchV2PlaceDetail\(/);
  assert.match(detailHook, /adaptV2ZoneDetailToLegacyZoneDetails/);
  assert.match(detailHook, /apiRequest<ZoneDetails>\(/);
});
