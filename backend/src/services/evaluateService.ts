// ---------------------------------------------------------------------------
// Cell-evaluation service – first-pass skeleton
//
// Adapts existing gridService + layerService + profileService data into the
// v2 CellEvaluateResponseDTO / LayerBootstrapResponseDTO shapes.
//
// Limitations (Milestone 1+ runtime bridge):
//   - Evaluate does not yet project or advance the newer route seam.
//   - Idempotency uses an in-memory LRU; production should use Redis or DB.
//   - Traversed cells are derived from prev→current only (no breadcrumb log).
//   - Profile overlay deltas are always null (no delta tracking yet).
// ---------------------------------------------------------------------------

import { randomUUID } from "node:crypto";

import type {
  DatabaseAdapter,
  GridCellRecord,
  QuestSummary,
  ZoneSummary
} from "../types/domain.js";
import type {
  ActionAffordancesDTO,
  AuthoritativePositionDTO,
  CellEvaluateResponseDTO,
  ClaimSummaryDTO,
  GatingReason,
  GatingStatusDTO,
  GridCellSummaryDTO,
  LayerBootstrapResponseDTO,
  LayerManifestDTO,
  LayerProfileOverlayDeltaPatchDTO,
  NavigationHintsDTO,
  ProfileSummaryDTO,
  ResponseMetaDTO,
  RuntimeEventDTO,
  RuntimeDeltaEnvelopeDTO,
  RuntimeEventEnvelopeDTO,
  StakingSummaryDTO,
  UiHintsDTO,
  VisibilityEncounterSummaryDTO,
  VisibilityQuestSummaryDTO,
  VisibilitySliceDTO,
  VisibilityZoneSummaryDTO,
} from "../../../shared/dto/index.js";
import { getLayerDefinition, getLayerWorld } from "./layerService.js";
import { getFocusGridCell, getGridCellByCode, listGridCells } from "./gridService.js";
import { getProfile } from "./profileService.js";
import { getStakingOverview } from "./stakingService.js";
import { ApiError } from "./errors.js";
import { completeAutoQuestIfEligible, type AutoQuestCompletionResult } from "./questService.js";
import {
  loadQuestRuntimeProjectionContext,
  projectQuestRuntimeState,
  type QuestRuntimeProjection
} from "./questRuntimeService.js";
import {
  projectEncounterVisibilitySlice,
  reconcileEncounterRuntime
} from "./encounterRuntimeService.js";

// ---------------------------------------------------------------------------
// Adapters – map MVP domain types into v2 DTO shapes
// ---------------------------------------------------------------------------

function gridCellToSummary(cell: GridCellRecord): GridCellSummaryDTO {
  return {
    cellCode: cell.cellCode,
    gridX: cell.gridX,
    gridY: cell.gridY,
    centerLat: cell.centerLatitude,
    centerLng: cell.centerLongitude,
    sizeMeters: cell.sizeMeters,
    generatedName: cell.generatedName,
    distanceMeters: cell.distanceMeters ?? null,
  };
}

function makeEntityRef(
  entityType: "place" | "zone" | "quest" | "grid_cell" | "encounter",
  entityId: string,
  layerId?: string
) {
  return {
    entityType,
    entityId,
    layerId
  } as const;
}

function emptyGating(): GatingStatusDTO {
  return {
    isGated: false,
    reasons: [],
    unlockHint: null
  };
}

function buildAffordances(input: {
  canOpen?: boolean;
  canTrack?: boolean;
  canEngage?: boolean;
  canResolve?: boolean;
  canClaim?: boolean;
  canAbandon?: boolean;
  canNavigate?: boolean;
  canFollow?: boolean;
  canReview?: boolean;
}): ActionAffordancesDTO {
  return {
    canOpen: input.canOpen ?? true,
    canTrack: input.canTrack ?? true,
    canEngage: input.canEngage ?? false,
    canResolve: input.canResolve ?? false,
    canClaim: input.canClaim ?? false,
    canAbandon: input.canAbandon ?? false,
    canNavigate: input.canNavigate ?? true,
    canFollow: input.canFollow ?? false,
    canReview: input.canReview ?? true
  };
}

function buildGatingStatus(
  reasons: GatingReason[],
  unlockHint: string | null = null
): GatingStatusDTO {
  if (reasons.length === 0) {
    return emptyGating();
  }

  return {
    isGated: true,
    reasons,
    unlockHint
  };
}

function buildProfileOverlayDelta(
  input: {
    xpDelta: number;
    reputationDelta: number;
    claimsAdded?: ClaimSummaryDTO[];
    cooldownsStarted?: LayerProfileOverlayDeltaPatchDTO["cooldownsStarted"];
    rewardsGranted?: LayerProfileOverlayDeltaPatchDTO["rewardsGranted"];
  }
): LayerProfileOverlayDeltaPatchDTO | null {
  const claimsAdded = input.claimsAdded ?? [];
  const cooldownsStarted = input.cooldownsStarted ?? [];
  const rewardsGranted = input.rewardsGranted ?? [];

  if (
    input.xpDelta === 0 &&
    input.reputationDelta === 0 &&
    claimsAdded.length === 0 &&
    cooldownsStarted.length === 0 &&
    rewardsGranted.length === 0
  ) {
    return null;
  }

  return {
    xpDelta: input.xpDelta,
    reputationDelta: input.reputationDelta,
    newBadges: [],
    cooldownsChanged: [],
    cooldownsStarted,
    claimsAdded,
    claimsUpdated: [],
    rewardsGranted
  };
}

function emptyNavigationHints(): NavigationHintsDTO {
  return {
    suggestedBearing: null,
    nearestPointOfInterest: null,
    distanceToNearest: null,
    activeRouteNextCheckpoint: null,
  };
}

function emptyUiHints(): UiHintsDTO {
  return {
    showCellGrid: true,
    showEncounterRadar: false,
    showRouteOverlay: false,
    toastMessage: null,
    badgeAwarded: null,
  };
}

function emptyEvents(): RuntimeEventEnvelopeDTO {
  return { events: [], seq: 0 };
}

function emptyDeltas(): RuntimeDeltaEnvelopeDTO {
  return {
    zoneProgressPatches: [],
    questProgressPatches: [],
    routeProgressPatches: [],
    encounterProgressPatches: [],
    profileOverlayDelta: null,
  };
}

function emptyVisibility(): VisibilitySliceDTO {
  return { zones: [], quests: [], encounters: [], places: [] };
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

export async function buildBootstrapResponse(
  db: DatabaseAdapter,
  layerId: string,
  walletAddress: string | undefined,
  lat: number | undefined,
  lng: number | undefined,
): Promise<LayerBootstrapResponseDTO> {
  const layerDef = await getLayerDefinition(db, layerId);
  if (!layerDef) throw new ApiError(404, "Layer not found.");

  const playerPosition =
    lat !== undefined && lng !== undefined
      ? { latitude: lat, longitude: lng }
      : undefined;

  const [focusCell, nearbyCells] = await Promise.all([
    getFocusGridCell(db, { layerId, playerPosition }),
    listGridCells(db, {
      layerId,
      playerPosition,
      maxDistanceMeters: 260,
      limit: 600,
    }),
  ]);

  const visibility = await buildVisibilitySlice(db, layerId, walletAddress, playerPosition);

  let profile: ProfileSummaryDTO | null = null;
  let staking: StakingSummaryDTO | null = null;
  if (walletAddress) {
    try {
      const p = await getProfile(db, walletAddress);
      profile = {
        walletAddress: p.walletAddress,
        nickname: p.nickname,
        xp: p.xp,
        reputationScore: p.reputationScore,
        badges: p.badges ?? [],
      };
      const s = await getStakingOverview(db, walletAddress);
      staking = {
        stakedUsd: s.stakedUsd,
        tier: s.tier,
        pendingYieldUsd: s.pendingYieldUsd,
        apy: s.apy,
      };
    } catch {
      // profile/staking may fail for unknown wallets – non-fatal
    }
  }

  const manifest: LayerManifestDTO = {
    layerId: layerDef.layerId,
    name: layerDef.name,
    description: layerDef.description,
    primaryHex: layerDef.primaryHex,
    accentHex: layerDef.accentHex,
    mapTone: layerDef.mapTone,
    typographyFamily: layerDef.typographyFamily,
    zoneStyleHint: layerDef.zoneStyleHint,
    questStyleHint: layerDef.questStyleHint,
    avatarImageUrls: layerDef.avatarImageUrls,
    rewardImageUrls: layerDef.rewardImageUrls,
    cellSizeMeters: 10,
    gridNamingScheme: "tri-word-v1",
  };

  const meta: ResponseMetaDTO = {
    serverTime: new Date().toISOString(),
    evalId: null,
    layerId,
    clientSeqEcho: null,
    warnings: [],
  };

  return {
    meta,
    manifest,
    focusCell: focusCell ? gridCellToSummary(focusCell) : null,
    nearbyCells: nearbyCells.map(gridCellToSummary),
    visibility,
    profile,
    staking,
    navigationHints: buildNavigationHints(visibility),
    uiHints: emptyUiHints(),
  };
}

// ---------------------------------------------------------------------------
// Visibility slice adapter (uses existing layerService world data)
// ---------------------------------------------------------------------------

function toVisibilityQuestSummary(input: {
  quest: QuestSummary;
  projection: QuestRuntimeProjection;
  visibilityRank: number;
}): VisibilityQuestSummaryDTO {
  const { quest, projection } = input;

  return {
    questId: quest.questId,
    zoneId: quest.zoneId,
    placeRef: quest.placeId ? makeEntityRef("place", quest.placeId) : null,
    title: quest.title,
    xpReward: quest.xpReward,
    questCategory: quest.questCategory,
    requiredConfirmation: quest.requiredConfirmation,
    location:
      quest.locationLatitude != null && quest.locationLongitude != null
        ? { lat: quest.locationLatitude, lng: quest.locationLongitude }
        : null,
    isCompleted: projection.isCompleted,
    isActive: quest.isActive,
    availabilityState: projection.availabilityState,
    progressState: projection.progressState,
    isRepeatable: projection.isRepeatable,
    cooldownUntilAt: projection.cooldownUntilAt,
    nextEligibleAt: projection.nextEligibleAt,
    lastCompletedAt: projection.lastCompletedAt,
    autoCompletableNow: projection.autoCompletableNow,
    distanceMeters: projection.distanceMeters,
    gating: buildGatingStatus(projection.gatingReasons, projection.unlockHint),
    affordances: buildAffordances({
      canOpen: true,
      canTrack: true,
      canNavigate: true,
      canResolve: projection.availabilityState !== "completed" && !projection.gatingReasons.length,
      canClaim: false,
      canReview: true
    }),
    visibilityRank: input.visibilityRank
  };
}

async function buildVisibilitySlice(
  db: DatabaseAdapter,
  layerId: string,
  walletAddress: string | undefined,
  playerPosition: { latitude: number; longitude: number } | undefined,
): Promise<VisibilitySliceDTO> {
  try {
    const world = await getLayerWorld(db, { layerId, walletAddress, playerPosition });
    const staking = walletAddress ? await getStakingOverview(db, walletAddress) : null;
    const stakeUsd = staking?.stakedUsd ?? 0;
    const zoneById = new Map(world.world.zones.map((zone) => [zone.zoneId, zone]));
    const visibleQuestIds = [
      ...world.world.zones.flatMap((zone) => zone.quests.map((quest) => quest.questId)),
      ...world.world.standaloneQuests.map((quest) => quest.questId)
    ];
    const runtimeProjectionContext = await loadQuestRuntimeProjectionContext(db, {
      walletAddress,
      questIds: visibleQuestIds,
      stakeUsdOverride: stakeUsd
    });

    const zones: VisibilityZoneSummaryDTO[] = world.world.zones.map((z) => ({
      zoneId: z.zoneId,
      name: z.name,
      slug: z.slug,
      placeRef: z.placeId ? makeEntityRef("place", z.placeId) : null,
      lat: z.latitude,
      lng: z.longitude,
      radius: z.radius,
      lifecycle: z.lifecycle,
      isLive: z.isLive,
      sizeTier: z.sizeTier ?? "M",
      zoneKind: z.zoneKind ?? "standard",
      questCount: z.quests.length,
      lootTier: z.lootTier,
      distanceMeters: z.distanceMeters ?? null,
      status: z.status ?? null,
      gating: buildGatingStatus(
        [
          ...(!z.isLive ? (["zone_inactive"] as const) : []),
          ...(z.minStakeUsd != null && z.minStakeUsd > stakeUsd ? (["stake_required"] as const) : [])
        ],
        !z.isLive
          ? "This zone is not currently live."
          : z.minStakeUsd != null && z.minStakeUsd > stakeUsd
            ? `Stake at least $${z.minStakeUsd.toFixed(0)} to fully engage this zone.`
            : null
      ),
      affordances: buildAffordances({
        canOpen: true,
        canTrack: true,
        canNavigate: true,
        canReview: true
      })
    }));

    const quests: VisibilityQuestSummaryDTO[] = [];
    for (const z of world.world.zones) {
      for (const q of z.quests) {
        const claimHint = runtimeProjectionContext.latestClaimByQuestId.get(q.questId) ?? null;
        if (claimHint) {
          claimHint.sourceRef.layerId = z.layerId;
        }
        quests.push(
          toVisibilityQuestSummary({
            quest: q,
            projection: projectQuestRuntimeState({
              quest: q,
              zone: z,
              playerPosition,
              stakeUsd: runtimeProjectionContext.stakeUsd,
              activeCooldown:
                runtimeProjectionContext.activeCooldownByQuestId.get(q.questId) ?? null,
              latestCompletion:
                runtimeProjectionContext.latestCompletionByQuestId.get(q.questId) ?? null,
              latestClaim: claimHint
            }),
            visibilityRank: quests.length + 1
          })
        );
      }
    }
    for (const q of world.world.standaloneQuests) {
      const zone = zoneById.get(q.zoneId);
      if (!zone) {
        continue;
      }
      const claimHint = runtimeProjectionContext.latestClaimByQuestId.get(q.questId) ?? null;
      if (claimHint) {
        claimHint.sourceRef.layerId = zone.layerId;
      }
      quests.push(
        toVisibilityQuestSummary({
          quest: q,
          projection: projectQuestRuntimeState({
            quest: q,
            zone,
            playerPosition,
            stakeUsd: runtimeProjectionContext.stakeUsd,
            activeCooldown:
              runtimeProjectionContext.activeCooldownByQuestId.get(q.questId) ?? null,
            latestCompletion:
              runtimeProjectionContext.latestCompletionByQuestId.get(q.questId) ?? null,
            latestClaim: claimHint
          }),
          visibilityRank: quests.length + 1
        })
      );
    }

    const encounters = await projectEncounterVisibilitySlice(db, {
      layerId,
      walletAddress,
      playerPosition,
      zones
    });

    return {
      zones,
      quests,
      encounters,
      places: [...new Set(world.world.zones.map((zone) => zone.placeId).filter((placeId): placeId is string => Boolean(placeId)))]
        .map((placeId) => makeEntityRef("place", placeId))
    };
  } catch {
    return emptyVisibility();
  }
}

function buildNavigationHints(visibility: VisibilitySliceDTO): NavigationHintsDTO {
  const nearestQuest = [...visibility.quests]
    .filter((quest) => !quest.gating.isGated)
    .sort(
      (left, right) =>
        (left.distanceMeters ?? Number.POSITIVE_INFINITY) -
        (right.distanceMeters ?? Number.POSITIVE_INFINITY)
    )[0];
  const nearestZone = [...visibility.zones].sort(
    (left, right) =>
      (left.distanceMeters ?? Number.POSITIVE_INFINITY) -
      (right.distanceMeters ?? Number.POSITIVE_INFINITY)
  )[0];

  if (nearestQuest) {
    return {
      suggestedBearing: null,
      nearestPointOfInterest: makeEntityRef("quest", nearestQuest.questId),
      distanceToNearest: nearestQuest.distanceMeters,
      activeRouteNextCheckpoint: null
    };
  }

  if (nearestZone) {
    return {
      suggestedBearing: null,
      nearestPointOfInterest: makeEntityRef("zone", nearestZone.zoneId),
      distanceToNearest: nearestZone.distanceMeters,
      activeRouteNextCheckpoint: null
    };
  }

  return emptyNavigationHints();
}

async function completeEligibleAutoQuests(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    transitionKey: string;
    walletAddress?: string;
    playerPosition?: { latitude: number; longitude: number };
    visibility: VisibilitySliceDTO;
  }
): Promise<{ completions: AutoQuestCompletionResult[]; warnings: string[] }> {
  if (!input.walletAddress || !input.playerPosition) {
    return { completions: [], warnings: [] };
  }

  const completions: AutoQuestCompletionResult[] = [];
  const warnings: string[] = [];
  const candidates = input.visibility.quests
    .filter(
      (quest) =>
        quest.requiredConfirmation === "AUTO" &&
        quest.autoCompletableNow &&
        quest.availabilityState === "eligible" &&
        quest.isActive
    )
    .sort((left, right) => {
      const leftDistance = left.distanceMeters ?? Number.POSITIVE_INFINITY;
      const rightDistance = right.distanceMeters ?? Number.POSITIVE_INFINITY;
      if (leftDistance === rightDistance) {
        return left.questId.localeCompare(right.questId);
      }
      return leftDistance - rightDistance;
    });

  for (const quest of candidates) {
    try {
      const completion = await completeAutoQuestIfEligible(db, {
        questId: quest.questId,
        walletAddress: input.walletAddress,
        playerPosition: input.playerPosition,
        completionDedupKey: `${input.transitionKey}:${quest.questId}`
      });
      if (completion && completion.status === "completed") {
        completions.push(completion);
      }
    } catch (error) {
      if (error instanceof ApiError && [400, 403, 404, 409].includes(error.statusCode)) {
        warnings.push(`AUTO quest ${quest.questId} skipped: ${error.message}`);
        continue;
      }
      throw error;
    }
  }

  return { completions, warnings };
}

function buildRuntimeEvents(input: {
  layerId: string;
  serverTime: string;
  previousCellCode: string | null;
  currentCellCode: string;
  previousVisibility: VisibilitySliceDTO;
  currentVisibility: VisibilitySliceDTO;
  autoCompletions?: AutoQuestCompletionResult[];
}): RuntimeEventEnvelopeDTO {
  const events: RuntimeEventDTO[] = [];

  if (input.previousCellCode && input.previousCellCode !== input.currentCellCode) {
    events.push({
      eventId: randomUUID(),
      kind: "cell_exited",
      ref: makeEntityRef("grid_cell", input.previousCellCode, input.layerId),
      message: `Exited cell ${input.previousCellCode}.`,
      timestamp: input.serverTime,
      payload: {
        fromCellCode: input.previousCellCode,
        toCellCode: input.currentCellCode
      }
    });
  }

  if (input.previousCellCode !== input.currentCellCode) {
    events.push({
      eventId: randomUUID(),
      kind: "cell_entered",
      ref: makeEntityRef("grid_cell", input.currentCellCode, input.layerId),
      message: `Entered cell ${input.currentCellCode}.`,
      timestamp: input.serverTime,
      payload: {
        fromCellCode: input.previousCellCode,
        toCellCode: input.currentCellCode
      }
    });
  }

  const prevZoneById = new Map(input.previousVisibility.zones.map((zone) => [zone.zoneId, zone]));
  const currZoneById = new Map(input.currentVisibility.zones.map((zone) => [zone.zoneId, zone]));

  for (const zone of input.currentVisibility.zones) {
    const prevZone = prevZoneById.get(zone.zoneId);
    if (!prevZone) {
      events.push({
        eventId: randomUUID(),
        kind: "zone_became_visible",
        ref: makeEntityRef("zone", zone.zoneId, input.layerId),
        message: `Zone ${zone.name} is now visible.`,
        timestamp: input.serverTime,
        payload: {
          status: zone.status
        }
      });
    }
    if (prevZone?.gating.isGated === false && zone.gating.isGated === true) {
      events.push({
        eventId: randomUUID(),
        kind: "zone_became_gated",
        ref: makeEntityRef("zone", zone.zoneId, input.layerId),
        message: `Zone ${zone.name} is currently gated.`,
        timestamp: input.serverTime,
        payload: {
          reasons: zone.gating.reasons
        }
      });
    }
    if (prevZone?.status !== "inside" && zone.status === "inside") {
      events.push({
        eventId: randomUUID(),
        kind: "zone_entered",
        ref: makeEntityRef("zone", zone.zoneId, input.layerId),
        message: `Entered zone ${zone.name}.`,
        timestamp: input.serverTime,
        payload: {
          fromStatus: prevZone?.status ?? null,
          toStatus: zone.status
        }
      });
    }
  }

  for (const zone of input.previousVisibility.zones) {
    const currZone = currZoneById.get(zone.zoneId);
    if (zone.status === "inside" && currZone?.status !== "inside") {
      events.push({
        eventId: randomUUID(),
        kind: "zone_exited",
        ref: makeEntityRef("zone", zone.zoneId, input.layerId),
        message: `Exited zone ${zone.name}.`,
        timestamp: input.serverTime,
        payload: {
          fromStatus: zone.status,
          toStatus: currZone?.status ?? null
        }
      });
    }
  }

  const prevQuestById = new Map(input.previousVisibility.quests.map((quest) => [quest.questId, quest]));
  const prevEncounterById = new Map(
    input.previousVisibility.encounters.map((encounter) => [encounter.encounterId, encounter])
  );
  const currEncounterById = new Map(
    input.currentVisibility.encounters.map((encounter) => [encounter.encounterId, encounter])
  );
  for (const quest of input.currentVisibility.quests) {
    const prevQuest = prevQuestById.get(quest.questId);
    if (!prevQuest) {
      events.push({
        eventId: randomUUID(),
        kind: "quest_became_visible",
        ref: makeEntityRef("quest", quest.questId, input.layerId),
        message: `Quest ${quest.title} is now visible.`,
        timestamp: input.serverTime,
        payload: {
          zoneId: quest.zoneId
        }
      });
    }
    if ((prevQuest?.gating.isGated ?? true) && !quest.gating.isGated) {
      events.push({
        eventId: randomUUID(),
        kind: "quest_became_eligible",
        ref: makeEntityRef("quest", quest.questId, input.layerId),
        message: `Quest ${quest.title} is now eligible.`,
        timestamp: input.serverTime,
        payload: {
          zoneId: quest.zoneId
        }
      });
    }
  }

  for (const encounter of input.currentVisibility.encounters) {
    const prevEncounter = prevEncounterById.get(encounter.encounterId);
    if (!prevEncounter) {
      events.push({
        eventId: randomUUID(),
        kind: "encounter_spawned",
        ref: makeEntityRef("encounter", encounter.encounterId, input.layerId),
        message: `Encounter spawned: ${encounter.encounterKind}.`,
        timestamp: input.serverTime,
        payload: {
          sourceRef: encounter.sourceRef,
          encounterKind: encounter.encounterKind,
          visibilityState: encounter.visibilityState
        }
      });
    }
  }

  for (const encounter of input.previousVisibility.encounters) {
    const currEncounter = currEncounterById.get(encounter.encounterId);
    if (!currEncounter) {
      events.push({
        eventId: randomUUID(),
        kind: "encounter_despawned",
        ref: makeEntityRef("encounter", encounter.encounterId, input.layerId),
        message: `Encounter despawned: ${encounter.encounterKind}.`,
        timestamp: input.serverTime,
        payload: {
          sourceRef: encounter.sourceRef,
          encounterKind: encounter.encounterKind
        }
      });
    }
  }

  for (const completion of input.autoCompletions ?? []) {
    if (completion.status !== "completed") {
      continue;
    }

    events.push({
      eventId: randomUUID(),
      kind: "quest_completed",
      ref: makeEntityRef("quest", completion.quest.questId, input.layerId),
      message: `AUTO quest completed: ${completion.quest.title}.`,
      timestamp: completion.completedAt ?? input.serverTime,
      payload: {
        zoneId: completion.zone.zoneId,
        questCompletionId: completion.questCompletionId,
        xpGranted: completion.xpGranted,
        moneyRewardUsd: completion.moneyRewardUsd
      }
    });

    events.push({
      eventId: randomUUID(),
      kind: "reward_granted",
      ref: makeEntityRef("quest", completion.quest.questId, input.layerId),
      message:
        completion.moneyRewardUsd > 0
          ? `Rewards granted: +${completion.xpGranted} XP and $${completion.moneyRewardUsd.toFixed(2)}.`
          : `Rewards granted: +${completion.xpGranted} XP.`,
      timestamp: completion.completedAt ?? input.serverTime,
      payload: {
        questCompletionId: completion.questCompletionId,
        xpGranted: completion.xpGranted,
        reputationDelta: completion.reputationDelta,
        moneyRewardUsd: completion.moneyRewardUsd
      }
    });

    for (const cooldown of completion.cooldownsStarted) {
      events.push({
        eventId: randomUUID(),
        kind: "cooldown_started",
        ref: cooldown.ref,
        message: `Quest cooldown started until ${cooldown.expiresAt}.`,
        timestamp: completion.completedAt ?? input.serverTime,
        payload: {
          expiresAt: cooldown.expiresAt,
          reason: cooldown.reason
        }
      });
    }
  }

  return {
    events,
    seq: events.length
  };
}

function buildRuntimeDeltas(input: {
  previousVisibility: VisibilitySliceDTO;
  currentVisibility: VisibilitySliceDTO;
  autoCompletions?: AutoQuestCompletionResult[];
  layerId: string;
}): RuntimeDeltaEnvelopeDTO {
  const previousZoneById = new Map(input.previousVisibility.zones.map((zone) => [zone.zoneId, zone]));
  const previousQuestById = new Map(input.previousVisibility.quests.map((quest) => [quest.questId, quest]));
  const previousEncounterById = new Map(
    input.previousVisibility.encounters.map((encounter) => [encounter.encounterId, encounter])
  );
  const currentEncounterById = new Map(
    input.currentVisibility.encounters.map((encounter) => [encounter.encounterId, encounter])
  );

  const zoneProgressPatches = input.currentVisibility.zones.flatMap((zone) => {
    const previousZone = previousZoneById.get(zone.zoneId);
    const statusChanged = previousZone?.status !== zone.status;
    if (!statusChanged) {
      return [];
    }

    const nextStatus: "entered" | "exited" | "active" | "completed" | "expired" =
      zone.status === "inside"
        ? "entered"
        : previousZone?.status === "inside"
          ? "exited"
          : zone.lifecycle === "expired"
            ? "expired"
            : zone.status === "completed"
              ? "completed"
              : "active";

    return [
      {
        zoneId: zone.zoneId,
        status: nextStatus,
        questsAvailable: zone.questCount,
        questsCompleted: zone.status === "completed" ? zone.questCount : 0,
        xpEarned: 0
      }
    ];
  });

  const questProgressPatches = input.currentVisibility.quests.flatMap((quest) => {
    const previousQuest = previousQuestById.get(quest.questId);
    const completionForQuest = (input.autoCompletions ?? []).find(
      (completion) => completion.status === "completed" && completion.quest.questId === quest.questId
    );
    const completedNow = completionForQuest != null;
    const currentStatus: "available" | "completed" | "gated" =
      quest.progressState === "completed"
        ? "completed"
        : quest.availabilityState === "gated"
          ? "gated"
          : "available";
    const previousStatus =
      previousQuest == null
        ? null
        : previousQuest.progressState === "completed"
          ? "completed"
          : previousQuest.availabilityState === "gated"
            ? "gated"
            : "available";

    if (!completedNow && currentStatus === "completed") {
      return [];
    }

    if (!completedNow && previousStatus === currentStatus) {
      return [];
    }

    return [
      {
        questId: quest.questId,
        status: currentStatus,
        completionPct: quest.progressState === "completed" ? 100 : 0,
        xpAwarded: completionForQuest?.xpGranted ?? 0,
        rewardClaimed: completedNow
      }
    ];
  });

  const encounterProgressPatches: RuntimeDeltaEnvelopeDTO["encounterProgressPatches"] =
    input.currentVisibility.encounters.flatMap((encounter) => {
    const previousEncounter = previousEncounterById.get(encounter.encounterId);
    if (previousEncounter) {
      return [];
    }

    const status: "spawned" | "visible" | "engaged" = encounter.status;
    return [
      {
        encounterId: encounter.encounterId,
        status,
        cooldownUntil: encounter.cooldownUntilAt
      }
    ];
    });

  for (const encounter of input.previousVisibility.encounters) {
    const currentEncounter = currentEncounterById.get(encounter.encounterId);
    if (!currentEncounter) {
      encounterProgressPatches.push({
        encounterId: encounter.encounterId,
        status: "despawned",
        cooldownUntil: encounter.cooldownUntilAt
      });
    }
  }

  const xpDelta = (input.autoCompletions ?? []).reduce(
    (sum, completion) => sum + (completion.status === "completed" ? completion.xpGranted : 0),
    0
  );
  const reputationDelta = (input.autoCompletions ?? []).reduce(
    (sum, completion) => sum + (completion.status === "completed" ? completion.reputationDelta : 0),
    0
  );
  const claimsAdded = (input.autoCompletions ?? []).flatMap((completion) => completion.claimsAdded);
  const cooldownsStarted = (input.autoCompletions ?? []).flatMap(
    (completion) => completion.cooldownsStarted
  );
  const rewardsGranted = (input.autoCompletions ?? []).flatMap((completion) => {
    if (completion.status !== "completed") {
      return [];
    }

    const rewards: LayerProfileOverlayDeltaPatchDTO["rewardsGranted"] = [
      {
        rewardId: completion.questCompletionId ?? randomUUID(),
        kind: "xp" as const,
        amount: completion.xpGranted,
        label: `Quest XP: ${completion.quest.title}`
      }
    ];

    if (completion.moneyRewardUsd > 0) {
      rewards.push({
        rewardId: `${completion.questCompletionId ?? completion.quest.questId}:money`,
        kind: "currency" as const,
        amount: completion.moneyRewardUsd,
        label: `Money quest reward: ${completion.quest.title}`
      });
    }

    return rewards;
  });

  return {
    zoneProgressPatches,
    questProgressPatches,
    routeProgressPatches: [],
    encounterProgressPatches,
    profileOverlayDelta: buildProfileOverlayDelta({
      xpDelta,
      reputationDelta,
      claimsAdded,
      cooldownsStarted,
      rewardsGranted
    })
  };
}

// ---------------------------------------------------------------------------
// Idempotency cache (in-memory LRU, scoped to this process)
//
// Production: replace with Redis SET EX or DB row with TTL.
// Window: 30 seconds – any duplicate transitionKey within this window
// returns the cached response instead of re-evaluating.
// ---------------------------------------------------------------------------

const IDEMPOTENCY_WINDOW_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;

interface CachedEvaluation {
  response: CellEvaluateResponseDTO;
  createdAt: number;
}

const idempotencyCache = new Map<string, CachedEvaluation>();

export function resetEvaluateReplayCache() {
  idempotencyCache.clear();
}

function deriveTransitionKey(
  layerId: string,
  walletAddress: string,
  prevCellCode: string | null,
  currentCellCode: string,
): string {
  return `${layerId}:${walletAddress}:${prevCellCode ?? "none"}:${currentCellCode}`;
}

function getCachedEvaluation(transitionKey: string): CellEvaluateResponseDTO | null {
  const entry = idempotencyCache.get(transitionKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > IDEMPOTENCY_WINDOW_MS) {
    idempotencyCache.delete(transitionKey);
    return null;
  }
  return entry.response;
}

function cacheEvaluation(transitionKey: string, response: CellEvaluateResponseDTO): void {
  if (idempotencyCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = idempotencyCache.keys().next().value;
    if (oldest !== undefined) idempotencyCache.delete(oldest);
  }
  idempotencyCache.set(transitionKey, { response, createdAt: Date.now() });
}

// ---------------------------------------------------------------------------
// Cell evaluate
// ---------------------------------------------------------------------------

export async function evaluateCell(
  db: DatabaseAdapter,
  layerId: string,
  cellCode: string,
  opts: {
    walletAddress?: string;
    prevCellCode?: string;
    lat?: number;
    lng?: number;
    clientSeq?: number;
    includeVisibility?: boolean;
  },
): Promise<CellEvaluateResponseDTO> {
  const layerDef = await getLayerDefinition(db, layerId);
  if (!layerDef) throw new ApiError(404, "Layer not found.");

  const playerPosition =
    opts.lat !== undefined && opts.lng !== undefined
      ? { latitude: opts.lat, longitude: opts.lng }
      : undefined;

  // Resolve authoritative current cell
  let currentCell: GridCellRecord | null = null;

  // First try: find cell by cellCode in nearby cells
  const nearby = await listGridCells(db, {
    layerId,
    playerPosition,
    maxDistanceMeters: 260,
    limit: 600,
  });
  currentCell = nearby.find((c) => c.cellCode === cellCode) ?? null;

  // If not found via proximity, try focus cell as fallback
  if (!currentCell && playerPosition) {
    const focus = await getFocusGridCell(db, { layerId, playerPosition });
    if (focus && focus.cellCode === cellCode) {
      currentCell = focus;
    }
  }

  if (!currentCell) {
    throw new ApiError(400, `Cell ${cellCode} not found or out of range for layer ${layerId}.`);
  }

  const previousCell = opts.prevCellCode
    ? await getGridCellByCode(db, {
        layerId,
        cellCode: opts.prevCellCode
      })
    : null;

  const transitionKey = deriveTransitionKey(
    layerId,
    opts.walletAddress ?? "anonymous",
    opts.prevCellCode ?? null,
    cellCode,
  );

  // Idempotency check
  const cached = getCachedEvaluation(transitionKey);
  if (cached) {
    const replay = structuredClone(cached);
    replay.position.idempotentReplay = true;
    replay.meta.clientSeqEcho = opts.clientSeq ?? null;
    return replay;
  }

  // Build traversed cells (simple: just prev + current for now)
  const traversed: string[] = [];
  if (opts.prevCellCode && opts.prevCellCode !== cellCode) {
    traversed.push(opts.prevCellCode);
  }
  traversed.push(cellCode);

  const evalId = randomUUID();

  const position: AuthoritativePositionDTO = {
    previousCellCode: opts.prevCellCode ?? null,
    currentCellCode: cellCode,
    currentCell: gridCellToSummary(currentCell),
    traversedCellCodes: traversed,
    transitionKey,
    idempotentReplay: false,
  };

  const visibility =
    opts.includeVisibility !== false
      ? await buildVisibilitySlice(db, layerId, opts.walletAddress, playerPosition)
      : emptyVisibility();
  const previousVisibility =
    opts.prevCellCode && previousCell
      ? await buildVisibilitySlice(
          db,
          layerId,
          opts.walletAddress,
          {
            latitude: previousCell.centerLatitude,
            longitude: previousCell.centerLongitude
          }
        )
      : emptyVisibility();
  const autoQuestResolution =
    opts.includeVisibility !== false
      ? await completeEligibleAutoQuests(db, {
          layerId,
          transitionKey,
          walletAddress: opts.walletAddress,
          playerPosition,
          visibility
        })
      : { completions: [], warnings: [] };
  const encounterResolution =
    opts.includeVisibility !== false
      ? await reconcileEncounterRuntime(db, {
          layerId,
          walletAddress: opts.walletAddress,
          playerPosition,
          currentCellCode: cellCode,
          transitionKey,
          didTransition: opts.prevCellCode == null || opts.prevCellCode !== cellCode,
          zones: visibility.zones
        })
      : { spawnedEncounterIds: [], despawnedEncounterIds: [], warnings: [] };
  const effectiveVisibility =
    (autoQuestResolution.completions.length > 0 ||
      encounterResolution.spawnedEncounterIds.length > 0 ||
      encounterResolution.despawnedEncounterIds.length > 0) &&
    opts.includeVisibility !== false
      ? await buildVisibilitySlice(db, layerId, opts.walletAddress, playerPosition)
      : visibility;
  const serverTime = new Date().toISOString();
  const events = buildRuntimeEvents({
    layerId,
    serverTime,
    previousCellCode: opts.prevCellCode ?? null,
    currentCellCode: cellCode,
    previousVisibility,
    currentVisibility: effectiveVisibility,
    autoCompletions: autoQuestResolution.completions
  });
  const deltas = buildRuntimeDeltas({
    previousVisibility,
    currentVisibility: effectiveVisibility,
    autoCompletions: autoQuestResolution.completions,
    layerId
  });
  const navigationHints = buildNavigationHints(effectiveVisibility);

  const meta: ResponseMetaDTO = {
    serverTime,
    evalId,
    layerId,
    clientSeqEcho: opts.clientSeq ?? null,
    warnings: [...autoQuestResolution.warnings, ...encounterResolution.warnings],
  };

  const response: CellEvaluateResponseDTO = {
    meta,
    position,
    visibility: effectiveVisibility,
    events,
    deltas,
    navigationHints,
    uiHints: {
      ...emptyUiHints(),
      showEncounterRadar: effectiveVisibility.encounters.length > 0,
      toastMessage:
        autoQuestResolution.completions[0]?.status === "completed"
          ? `AUTO quest completed: ${autoQuestResolution.completions[0].quest.title}.`
          : events.events[0]?.message ?? null
    },
  };

  cacheEvaluation(transitionKey, response);
  return response;
}
