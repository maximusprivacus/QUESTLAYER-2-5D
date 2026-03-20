import type { DatabaseAdapter } from "../types/domain.js";
import type {
  EncounterEngagementDTO,
  EncounterOutcomeDTO,
  EncounterPromptDTO,
  EncounterReadDetailDTO,
  EncounterReadRuntimeDTO,
  V2EncounterReadResponseDTO
} from "../../../shared/dto/index.js";
import { ApiError } from "./errors.js";
import { projectEncounterById } from "./encounterRuntimeService.js";
import { normalizeDbTimestamp } from "./questRuntimeService.js";

function makeEntityRef(
  entityType: "encounter" | "zone",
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

export function mapEncounterEngagement(
  engagement:
    | {
        engagement_id: string;
        encounter_id: string;
        layer_id: string;
        wallet_address: string;
        status: "active" | "expired" | "closed";
        engagement_revision: string;
        outcome_status: "pending" | "success" | "fail";
        started_at: string | Date;
        expires_at: string | Date | null;
        resolved_at: string | Date | null;
      }
    | null
): EncounterEngagementDTO | null {
  if (!engagement) {
    return null;
  }

  return {
    engagementId: engagement.engagement_id,
    encounterId: engagement.encounter_id,
    layerId: engagement.layer_id,
    walletAddress: engagement.wallet_address,
    status: engagement.status,
    engagementRevision: engagement.engagement_revision,
    outcomeStatus: engagement.outcome_status,
    startedAt: normalizeDbTimestamp(engagement.started_at) ?? String(engagement.started_at),
    expiresAt: normalizeDbTimestamp(engagement.expires_at),
    resolvedAt: normalizeDbTimestamp(engagement.resolved_at)
  };
}

export function mapEncounterPrompt(
  engagement:
    | {
        prompt_kind: "riddle_question";
        prompt_text: string;
        hint_text: string | null;
      }
    | null
): EncounterPromptDTO | null {
  if (!engagement) {
    return null;
  }

  return {
    promptKind: engagement.prompt_kind,
    promptText: engagement.prompt_text,
    hintText: engagement.hint_text,
    answerFormat: "free_text"
  };
}

function mapEncounterOutcome(
  input:
    | {
        outcomeStatus: "pending" | "success" | "fail";
        resolvedAt: string | null;
        answerSubmitted: string | null;
        failCount: number;
        rewardClaim: import("../../../shared/dto/index.js").ClaimSummaryDTO | null;
        cooldownUntilAt: string | null;
      }
    | null
): EncounterOutcomeDTO | null {
  if (!input || input.outcomeStatus === "pending" || !input.resolvedAt) {
    return null;
  }

  return {
    outcome: input.outcomeStatus,
    resolvedAt: input.resolvedAt,
    answerSubmitted: input.answerSubmitted,
    failCount: input.failCount,
    rewardClaim: input.rewardClaim,
    cooldownUntilAt: input.cooldownUntilAt
  };
}

function mapEncounterRuntime(input: {
  availabilityState: "gated" | "active" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  engageable: boolean;
  gatingReasons: EncounterReadRuntimeDTO["gating"]["reasons"];
  unlockHint: string | null;
  distanceMeters: number | null;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  spawnStatus: "active" | "engaged" | "despawned" | "expired";
  isVisibleInSlice: boolean;
}): EncounterReadRuntimeDTO {
  return {
    availabilityState: input.availabilityState,
    visibilityState: input.visibilityState,
    engageable: input.engageable,
    gating: {
      isGated: input.gatingReasons.length > 0,
      reasons: input.gatingReasons,
      unlockHint: input.unlockHint
    },
    distanceMeters: input.distanceMeters,
    expiresAt: input.expiresAt,
    cooldownUntilAt: input.cooldownUntilAt,
    spawnStatus: input.spawnStatus,
    isVisibleInSlice: input.isVisibleInSlice
  };
}

export function mapEncounterDetail(input: {
  encounterId: string;
  layerId: string;
  zoneId: string;
  encounterKind: "monster" | "anomaly" | "guardian";
  difficultyLabel: string | null;
  location: {
    lat: number;
    lng: number;
  };
  runtime: EncounterReadRuntimeDTO;
  activeEngagement: EncounterEngagementDTO | null;
  activePrompt: EncounterPromptDTO | null;
  latestOutcome: EncounterOutcomeDTO | null;
  spawnedAt: string;
}): EncounterReadDetailDTO {
  return {
    ref: makeEntityRef("encounter", input.encounterId, input.layerId),
    encounterId: input.encounterId,
    layerId: input.layerId,
    sourceRef: makeEntityRef("zone", input.zoneId, input.layerId),
    encounterKind: input.encounterKind,
    difficultyLabel: input.difficultyLabel,
    location: input.location,
    runtime: input.runtime,
    activeEngagement: input.activeEngagement,
    activePrompt: input.activePrompt,
    latestOutcome: input.latestOutcome,
    spawnedAt: input.spawnedAt
  };
}

export async function buildV2EncounterReadResponse(
  db: DatabaseAdapter,
  input: {
    encounterId: string;
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
  }
): Promise<V2EncounterReadResponseDTO> {
  const playerPosition =
    input.lat !== undefined && input.lng !== undefined
      ? {
          latitude: input.lat,
          longitude: input.lng
        }
      : undefined;

  const projected = await projectEncounterById(db, {
    encounterId: input.encounterId,
    walletAddress: input.walletAddress,
    layerId: input.layerId,
    playerPosition
  });
  if (!projected) {
    throw new ApiError(404, "Encounter not found.");
  }

  const unlockHint =
    projected.projection.gatingReasons.includes("stake_required")
      ? "Increase stake to engage this encounter."
      : projected.projection.gatingReasons.includes("distance_too_far")
        ? "Move closer to engage."
        : projected.projection.gatingReasons.includes("cooldown_active")
          ? "Encounter is cooling down."
          : projected.projection.gatingReasons.includes("zone_inactive")
            ? "This zone is not currently live."
            : null;

  return {
    meta: buildMeta(projected.projection.layerId),
    encounter: mapEncounterDetail({
      encounterId: projected.projection.encounterId,
      layerId: projected.projection.layerId,
      zoneId: projected.projection.zoneId,
      encounterKind: projected.projection.encounterKind,
      difficultyLabel: projected.projection.difficultyLabel,
      location: projected.projection.location,
      runtime: mapEncounterRuntime({
        availabilityState:
          projected.projection.availabilityState === "spawnable"
            ? "active"
            : projected.projection.availabilityState,
        visibilityState: projected.projection.visibilityState,
        engageable: projected.projection.engageable,
        gatingReasons: projected.projection.gatingReasons,
        unlockHint,
        distanceMeters: projected.projection.distanceMeters,
        expiresAt: projected.projection.expiresAt,
        cooldownUntilAt: projected.projection.cooldownUntilAt,
        spawnStatus:
          projected.projection.spawnStatus === "resolved_fail" ||
          projected.projection.spawnStatus === "resolved_success"
            ? "expired"
            : projected.projection.spawnStatus,
        isVisibleInSlice: projected.projection.isVisibleInSlice
      }),
      activeEngagement: mapEncounterEngagement(projected.activeEngagement),
      activePrompt: mapEncounterPrompt(projected.activeEngagement),
      latestOutcome: mapEncounterOutcome(
        projected.latestEngagement
          ? {
              outcomeStatus: projected.latestEngagement.outcome_status,
              resolvedAt: normalizeDbTimestamp(projected.latestEngagement.resolved_at),
              answerSubmitted: projected.latestEngagement.answer_submitted,
              failCount: Number(projected.latestEngagement.fail_count ?? 0),
              rewardClaim: projected.latestClaim,
              cooldownUntilAt: projected.activeCooldown
                ? normalizeDbTimestamp(projected.activeCooldown.cooldown_until_at)
                : null
            }
          : null
      ),
      spawnedAt: projected.projection.spawnedAt
    })
  };
}
