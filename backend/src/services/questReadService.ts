import type { DatabaseAdapter, QuestSummary } from "../types/domain.js";
import type {
  V2QuestListResponseDTO,
  V2QuestReadResponseDTO,
  QuestReadDetailDTO,
  QuestReadRewardPreviewDTO,
  QuestReadRuntimeDTO,
  QuestReadSummaryDTO
} from "../../../shared/dto/index.js";
import { ApiError } from "./errors.js";
import { projectQuestRuntimeById } from "./questRuntimeService.js";
import { listZones } from "./zoneService.js";

function makeEntityRef(
  entityType: "place" | "quest" | "zone",
  entityId: string,
  layerId?: string
) {
  return {
    entityType,
    entityId,
    layerId
  } as const;
}

function buildMeta(layerId: string) {
  return {
    serverTime: new Date().toISOString(),
    evalId: null,
    layerId,
    clientSeqEcho: null,
    warnings: []
  };
}

function mapRewardPreview(quest: QuestSummary): QuestReadRewardPreviewDTO {
  return {
    xpReward: quest.xpReward,
    moneyUsd: quest.resolvedRewardUsd,
    rewardLockedTierUsd: quest.rewardLockedTierUsd,
    claimHint: quest.runtime?.claimSummaryHint ?? null
  };
}

function mapRuntime(quest: QuestSummary): QuestReadRuntimeDTO {
  return {
    availabilityState: quest.runtime?.availabilityState ?? "gated",
    progressState: quest.runtime?.progressState ?? "not_started",
    gating: {
      isGated: (quest.runtime?.gatingReasons.length ?? 0) > 0,
      reasons: quest.runtime?.gatingReasons ?? [],
      unlockHint: quest.runtime?.unlockHint ?? null
    },
    isRepeatable: quest.runtime?.isRepeatable ?? false,
    cooldownUntilAt: quest.runtime?.cooldownUntilAt ?? null,
    nextEligibleAt: quest.runtime?.nextEligibleAt ?? null,
    lastCompletedAt: quest.runtime?.lastCompletedAt ?? null,
    autoCompletableNow: quest.runtime?.autoCompletableNow ?? false,
    distanceMeters: quest.runtime?.distanceMeters ?? null
  };
}

export function mapQuestSummary(quest: QuestSummary): QuestReadSummaryDTO {
  return {
    ref: makeEntityRef("quest", quest.questId, quest.layerId),
    questId: quest.questId,
    layerId: quest.layerId,
    title: quest.title,
    questCategory: quest.questCategory,
    requiredConfirmation: quest.requiredConfirmation,
    xpReward: quest.xpReward,
    creatorNickname: quest.creatorNickname ?? null,
    imageUrl: quest.imageUrl ?? null,
    location:
      quest.locationLatitude != null && quest.locationLongitude != null
        ? {
            lat: quest.locationLatitude,
            lng: quest.locationLongitude
          }
        : null,
    zoneRef: makeEntityRef("zone", quest.zoneId, quest.layerId),
    placeRef: quest.placeId ? makeEntityRef("place", quest.placeId) : null,
    rewardPreview: mapRewardPreview(quest),
    runtime: mapRuntime(quest),
    createdAt: quest.createdAt
  };
}

function mapQuestDetail(quest: QuestSummary): QuestReadDetailDTO {
  return {
    ...mapQuestSummary(quest),
    description: quest.description,
    creatorWalletAddress: quest.creatorWalletAddress,
    placeRef: quest.placeId ? makeEntityRef("place", quest.placeId) : null,
    routeRef: null
  };
}

export async function buildV2QuestReadResponse(
  db: DatabaseAdapter,
  input: {
    questId: string;
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
  }
): Promise<V2QuestReadResponseDTO> {
  const playerPosition =
    input.lat !== undefined && input.lng !== undefined
      ? {
          latitude: input.lat,
          longitude: input.lng
        }
      : undefined;

  const projected = await projectQuestRuntimeById(db, {
    questId: input.questId,
    walletAddress: input.walletAddress,
    layerId: input.layerId,
    playerPosition
  });
  if (!projected) {
    throw new ApiError(404, "Quest not found.");
  }

  return {
    meta: buildMeta(projected.zone.layerId),
    quest: mapQuestDetail({
      ...projected.quest,
      runtime: {
        availabilityState: projected.projection.availabilityState,
        progressState: projected.projection.progressState,
        gatingReasons: projected.projection.gatingReasons,
        unlockHint: projected.projection.unlockHint,
        isRepeatable: projected.projection.isRepeatable,
        cooldownUntilAt: projected.projection.cooldownUntilAt,
        nextEligibleAt: projected.projection.nextEligibleAt,
        lastCompletedAt: projected.projection.lastCompletedAt,
        claimSummaryHint: projected.projection.claimSummaryHint,
        autoCompletableNow: projected.projection.autoCompletableNow,
        distanceMeters: projected.projection.distanceMeters
      }
    })
  };
}

export async function buildV2QuestListResponse(
  db: DatabaseAdapter,
  input: {
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
    zoneId?: string;
    query?: string;
    availability?: "eligible" | "gated" | "completed";
    repeatable?: boolean;
    autoCompletable?: boolean;
    cooldownActive?: boolean;
  }
): Promise<V2QuestListResponseDTO> {
  const playerPosition =
    input.lat !== undefined && input.lng !== undefined
      ? {
          latitude: input.lat,
          longitude: input.lng
        }
      : undefined;
  const layerId = input.layerId ?? "core";
  const { zones, standaloneQuests } = await listZones(db, input.walletAddress, playerPosition, layerId);

  let quests = [...zones.flatMap((zone) => zone.quests), ...standaloneQuests];
  if (input.zoneId) {
    quests = quests.filter((quest) => quest.zoneId === input.zoneId);
  }
  if (input.query?.trim()) {
    const normalizedQuery = input.query.trim().toLowerCase();
    quests = quests.filter((quest) =>
      [
        quest.title,
        quest.description,
        quest.creatorNickname ?? "",
        quest.questCategory,
        quest.requiredConfirmation
      ].some((value) => value.toLowerCase().includes(normalizedQuery))
    );
  }
  if (input.availability) {
    quests = quests.filter((quest) => quest.runtime?.availabilityState === input.availability);
  }
  if (input.repeatable !== undefined) {
    quests = quests.filter((quest) => (quest.runtime?.isRepeatable ?? false) === input.repeatable);
  }
  if (input.autoCompletable !== undefined) {
    quests = quests.filter(
      (quest) => (quest.runtime?.autoCompletableNow ?? false) === input.autoCompletable
    );
  }
  if (input.cooldownActive !== undefined) {
    quests = quests.filter(
      (quest) =>
        ((quest.runtime?.progressState ?? "not_started") === "cooldown_active") ===
        input.cooldownActive
    );
  }

  quests.sort((left, right) => {
    const leftDistance = left.runtime?.distanceMeters ?? Number.POSITIVE_INFINITY;
    const rightDistance = right.runtime?.distanceMeters ?? Number.POSITIVE_INFINITY;
    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance;
    }
    return left.title.localeCompare(right.title);
  });

  return {
    meta: buildMeta(layerId),
    count: quests.length,
    quests: quests.map(mapQuestSummary)
  };
}
