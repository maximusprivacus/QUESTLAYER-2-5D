import type {
  EncounterReadDetailDTO,
  PlaceReadSummaryDTO,
  QuestReadDetailDTO,
  QuestReadSummaryDTO,
  RouteReadDetailDTO,
  RouteReadSummaryDTO,
  VisibilityEncounterSummaryDTO,
  ZoneReadDetailDTO,
  ZoneReadSummaryDTO
} from "../../../shared/dto";
import type {
  EncounterDetails,
  EncounterSummary,
  QuestSummary,
  ReviewRecord,
  RouteDetails,
  RouteSummary,
  ZoneDetails,
  ZoneSummary
} from "./types";

function mapPresenceStateToStatus(
  presenceState: ZoneReadSummaryDTO["runtime"]["presenceState"]
): ZoneSummary["status"] {
  switch (presenceState) {
    case "inside":
      return "inside";
    case "nearby":
      return "nearby";
    case "completed":
      return "completed";
    default:
      return "available";
  }
}

function deriveIsTemporary(input: {
  startsAt: string | null;
  endsAt: string | null;
  fallback?: ZoneSummary | null;
}) {
  if (input.startsAt || input.endsAt) {
    return true;
  }
  return input.fallback?.isTemporary ?? false;
}

export function adaptV2QuestSummaryToLegacyQuest(
  quest: QuestReadSummaryDTO,
  fallback?: QuestSummary | null,
  placeSummary: PlaceReadSummaryDTO | null = null
): QuestSummary {
  if (fallback) {
    return {
      ...fallback,
      zoneRef: quest.zoneRef,
      placeRef: quest.placeRef,
      title: quest.title,
      xpReward: quest.xpReward,
      questCategory: quest.questCategory,
      requiredConfirmation: quest.requiredConfirmation,
      createdAt: quest.createdAt,
      imageUrl: quest.imageUrl,
      creatorNickname: quest.creatorNickname,
      completedByUser: quest.runtime.progressState === "completed",
      resolvedRewardUsd: quest.rewardPreview.moneyUsd,
      rewardLockedTierUsd: quest.rewardPreview.rewardLockedTierUsd,
      runtimeAvailabilityState: quest.runtime.availabilityState,
      runtimeProgressState: quest.runtime.progressState,
      gating: quest.runtime.gating,
      isRepeatable: quest.runtime.isRepeatable,
      cooldownUntilAt: quest.runtime.cooldownUntilAt,
      nextEligibleAt: quest.runtime.nextEligibleAt,
      lastCompletedAt: quest.runtime.lastCompletedAt,
      autoCompletableNow: quest.runtime.autoCompletableNow,
      runtimeDistanceMeters: quest.runtime.distanceMeters,
      placeSummary
    };
  }

  return {
    questId: quest.questId,
    layerId: quest.layerId,
    zoneRef: quest.zoneRef,
    placeRef: quest.placeRef,
    zoneId: quest.zoneRef?.entityId ?? "",
    creatorWalletAddress: null,
    title: quest.title,
    description: "",
    xpReward: quest.xpReward,
    questCategory: quest.questCategory,
    rewardUsdTier0: quest.rewardPreview.moneyUsd,
    rewardUsdTier10: quest.rewardPreview.moneyUsd,
    rewardUsdTier100: quest.rewardPreview.moneyUsd,
    resolvedRewardUsd: quest.rewardPreview.moneyUsd,
    rewardLockedTierUsd: quest.rewardPreview.rewardLockedTierUsd,
    requiredConfirmation: quest.requiredConfirmation,
    validationPayload: {},
    locationLatitude: quest.location?.lat ?? null,
    locationLongitude: quest.location?.lng ?? null,
    locationRadiusMeters: null,
    imageUrl: quest.imageUrl,
    isDefault: false,
    isActive: quest.runtime.availabilityState !== "completed",
    createdAt: quest.createdAt,
    completedByUser: quest.runtime.progressState === "completed",
    creatorNickname: quest.creatorNickname,
    runtimeAvailabilityState: quest.runtime.availabilityState,
    runtimeProgressState: quest.runtime.progressState,
    gating: quest.runtime.gating,
    isRepeatable: quest.runtime.isRepeatable,
    cooldownUntilAt: quest.runtime.cooldownUntilAt,
    nextEligibleAt: quest.runtime.nextEligibleAt,
    lastCompletedAt: quest.runtime.lastCompletedAt,
    autoCompletableNow: quest.runtime.autoCompletableNow,
    runtimeDistanceMeters: quest.runtime.distanceMeters,
    placeSummary
  };
}

export function adaptV2QuestDetailToLegacyQuest(
  quest: QuestReadDetailDTO,
  fallback?: QuestSummary | null,
  placeSummary: PlaceReadSummaryDTO | null = null
): QuestSummary {
  const base = adaptV2QuestSummaryToLegacyQuest(quest, fallback, placeSummary);

  return {
    ...base,
    creatorWalletAddress: quest.creatorWalletAddress,
    description: fallback?.description ?? quest.description,
    locationLatitude: quest.location?.lat ?? fallback?.locationLatitude ?? null,
    locationLongitude: quest.location?.lng ?? fallback?.locationLongitude ?? null,
    imageUrl: quest.imageUrl,
    isActive: quest.runtime.availabilityState !== "completed",
    placeSummary
  };
}

export function adaptV2RouteSummary(route: RouteReadSummaryDTO): RouteSummary {
  return {
    routeId: route.routeId,
    layerId: route.layerId,
    name: route.name,
    slug: route.slug,
    routeKind: route.routeKind,
    placeRef: route.placeRef,
    zoneRef: route.zoneRef,
    checkpointCount: route.checkpointCount,
    estimatedDurationMin: route.estimatedDurationMin,
    distanceToStartMeters: route.distanceToStartMeters,
    progress: route.progress
  };
}

export function adaptV2RouteDetail(route: RouteReadDetailDTO): RouteDetails {
  return {
    ...adaptV2RouteSummary(route),
    checkpoints: route.checkpoints.map((checkpoint) => ({
      checkpointId: checkpoint.checkpointId,
      checkpointOrder: checkpoint.checkpointOrder,
      name: checkpoint.name,
      latitude: checkpoint.location.lat,
      longitude: checkpoint.location.lng,
      radiusMeters: checkpoint.radiusMeters,
      placeRef: checkpoint.placeRef,
      zoneRef: checkpoint.zoneRef,
      status: checkpoint.status,
      distanceMeters: checkpoint.distanceMeters
    }))
  };
}

export function adaptV2EncounterSummary(
  encounter: VisibilityEncounterSummaryDTO
): EncounterSummary {
  return {
    encounterId: encounter.encounterId,
    layerId: encounter.sourceRef?.layerId ?? "core",
    sourceRef: encounter.sourceRef,
    encounterKind: encounter.encounterKind,
    difficultyLabel: encounter.difficultyLabel,
    latitude: encounter.location.lat,
    longitude: encounter.location.lng,
    availabilityState:
      encounter.gating.isGated
        ? "gated"
        : encounter.spawnState === "expired"
          ? "expired"
          : "active",
    visibilityState: encounter.visibilityState,
    engageable: encounter.engageable,
    gating: encounter.gating,
    distanceMeters: encounter.distanceMeters,
    expiresAt: encounter.expiresAt,
    cooldownUntilAt: encounter.cooldownUntilAt,
    spawnStatus: encounter.spawnState,
    isVisibleInSlice: encounter.isVisibleInSlice,
    status: encounter.status,
    despawnsAt: encounter.despawnsAt
  };
}

export function adaptV2EncounterDetail(
  encounter: EncounterReadDetailDTO,
  fallback?: EncounterSummary | null
): EncounterDetails {
  return {
    encounterId: encounter.encounterId,
    layerId: encounter.layerId,
    sourceRef: encounter.sourceRef,
    encounterKind: encounter.encounterKind,
    difficultyLabel: encounter.difficultyLabel,
    latitude: encounter.location.lat,
    longitude: encounter.location.lng,
    availabilityState: encounter.runtime.availabilityState,
    visibilityState: encounter.runtime.visibilityState,
    engageable: encounter.runtime.engageable,
    gating: encounter.runtime.gating,
    distanceMeters: encounter.runtime.distanceMeters ?? fallback?.distanceMeters ?? null,
    expiresAt: encounter.runtime.expiresAt,
    cooldownUntilAt: encounter.runtime.cooldownUntilAt,
    spawnStatus: encounter.runtime.spawnStatus,
    isVisibleInSlice: encounter.runtime.isVisibleInSlice,
    status: fallback?.status,
    despawnsAt: fallback?.despawnsAt ?? null,
    activeEngagement: encounter.activeEngagement,
    activePrompt: encounter.activePrompt,
    latestOutcome: encounter.latestOutcome,
    spawnedAt: encounter.spawnedAt
  };
}

export function mergeLegacyZoneWithV2Summary(
  fallback: ZoneSummary,
  v2Zone: ZoneReadSummaryDTO | null,
  placeSummary: PlaceReadSummaryDTO | null = null
): ZoneSummary {
  if (!v2Zone) {
    return {
      ...fallback,
      placeSummary
    };
  }

  return {
    ...fallback,
    name: v2Zone.name,
    slug: v2Zone.slug,
    placeRef: v2Zone.placeRef,
    zoneKind: v2Zone.zoneKind,
    latitude: v2Zone.location.lat,
    longitude: v2Zone.location.lng,
    radius: v2Zone.radius,
    sizeTier: v2Zone.sizeTier,
    lifecycle: v2Zone.timing.lifecycle,
    activeFrom: v2Zone.timing.startsAt,
    activeUntil: v2Zone.timing.endsAt,
    isTemporary: deriveIsTemporary({
      startsAt: v2Zone.timing.startsAt,
      endsAt: v2Zone.timing.endsAt,
      fallback
    }),
    isLive: v2Zone.runtime.availabilityState !== "inactive",
    startsInSeconds:
      v2Zone.timing.lifecycle === "scheduled" ? fallback.startsInSeconds ?? null : fallback.startsInSeconds ?? null,
    endsInSeconds:
      v2Zone.timing.lifecycle === "active" ? v2Zone.timing.timeRemainingSec : fallback.endsInSeconds ?? null,
    lootTier: v2Zone.lootPreview.lootTier,
    lootTable: v2Zone.lootPreview.lootTable,
    dropRatePct: v2Zone.lootPreview.dropRatePct,
    pinXpTotal: v2Zone.lootPreview.pinXpTotal,
    distanceMeters: v2Zone.runtime.distanceMeters ?? fallback.distanceMeters,
    status: mapPresenceStateToStatus(v2Zone.runtime.presenceState),
    runtimeAvailabilityState: v2Zone.runtime.availabilityState,
    gating: v2Zone.runtime.gating,
    activeQuestCount: v2Zone.activeQuestCount,
    visibleEncounterCount: v2Zone.visibleEncounterCount,
    placeSummary,
    createdAt: v2Zone.createdAt
  };
}

export function adaptV2ZoneDetailToLegacyZoneDetails(input: {
  zone: ZoneReadDetailDTO;
  fallback?: ZoneSummary | null;
  placeSummary?: PlaceReadSummaryDTO | null;
  reviews?: ReviewRecord[];
  reviewStats?: {
    averageRating: number;
    reviewCount: number;
  };
}): ZoneDetails {
  const fallback = input.fallback ?? null;

  const baseZone: ZoneSummary = fallback
    ? mergeLegacyZoneWithV2Summary(fallback, input.zone, input.placeSummary ?? null)
    : {
        zoneId: input.zone.zoneId,
        layerId: input.zone.layerId,
        placeRef: input.zone.placeRef,
        name: input.zone.name,
        slug: input.zone.slug,
        latitude: input.zone.location.lat,
        longitude: input.zone.location.lng,
        radius: input.zone.radius,
        lootScore: 0,
        lootTier: input.zone.lootPreview.lootTier,
        lootTable: input.zone.lootPreview.lootTable,
        shapeSeed: 0,
        isTemporary: deriveIsTemporary({
          startsAt: input.zone.timing.startsAt,
          endsAt: input.zone.timing.endsAt,
          fallback: null
        }),
        activeFrom: input.zone.timing.startsAt,
        activeUntil: input.zone.timing.endsAt,
        lifecycle: input.zone.timing.lifecycle,
        startsInSeconds: null,
        endsInSeconds: input.zone.timing.timeRemainingSec,
        isLive: input.zone.runtime.availabilityState !== "inactive",
        eventTag: null,
        district: null,
        createdAt: input.zone.createdAt,
        sizeTier: input.zone.sizeTier,
        dropRatePct: input.zone.lootPreview.dropRatePct,
        zoneKind: input.zone.zoneKind,
        distanceMeters: input.zone.runtime.distanceMeters ?? undefined,
        status: mapPresenceStateToStatus(input.zone.runtime.presenceState),
        runtimeAvailabilityState: input.zone.runtime.availabilityState,
        gating: input.zone.runtime.gating,
        activeQuestCount: input.zone.activeQuestCount,
        visibleEncounterCount: input.zone.visibleEncounterCount,
        linkedEncounters: input.zone.linkedEncounters,
        placeSummary: input.placeSummary ?? null,
        quests: input.zone.linkedQuests.map((quest) =>
          adaptV2QuestSummaryToLegacyQuest(
            quest,
            null
          )
        ),
        pinXpTotal: input.zone.lootPreview.pinXpTotal
      };

  const quests = input.zone.linkedQuests.map((quest) =>
    adaptV2QuestSummaryToLegacyQuest(
      quest,
      fallback?.quests.find((candidate) => candidate.questId === quest.questId) ?? null
    )
  );

  return {
    ...baseZone,
    quests,
    linkedEncounters: input.zone.linkedEncounters,
    reviews: input.reviews ?? [],
    reviewStats: input.reviewStats ?? {
      averageRating: 0,
      reviewCount: 0
    }
  };
}
