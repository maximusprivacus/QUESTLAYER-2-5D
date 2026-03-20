import { randomUUID } from "node:crypto";

import { runInTransaction } from "../db/transaction.js";
import type { DatabaseAdapter } from "../types/domain.js";
import type {
  ClaimSummaryDTO,
  CooldownPatchDTO,
  EncounterResolveResponseDTO,
  LayerProfileOverlayDeltaPatchDTO
} from "../../../shared/dto/index.js";
import {
  buildV2EncounterReadResponse,
  mapEncounterEngagement
} from "./encounterReadService.js";
import {
  createEncounterCooldown,
  getEncounterClaimByEngagementId,
  getEncounterEngagementById,
  mapEncounterCooldownRowToDto,
  projectEncounterById,
  type EncounterCooldownRow,
  type EncounterEngagementRow,
  type EncounterRewardClaimRow
} from "./encounterRuntimeService.js";
import { ApiError } from "./errors.js";
import { normalizeDbTimestamp } from "./questRuntimeService.js";
import {
  normalizeEncounterAnswer,
  resolveEncounterTemplateDefaults
} from "./encounterTemplateService.js";

async function logEncounterXp(
  db: DatabaseAdapter,
  walletAddress: string,
  amount: number
) {
  await db.query(
    `
      INSERT INTO xp_logs (xp_log_id, wallet_address, amount, reason, quest_id, related_wallet_address)
      VALUES ($1, $2, $3, 'encounter_resolve', NULL, NULL)
    `,
    [randomUUID(), walletAddress, amount]
  );
}

async function createEncounterRewardClaim(
  db: DatabaseAdapter,
  input: {
    engagementId: string;
    encounterId: string;
    walletAddress: string;
    layerId: string;
    xpGranted: number;
    rewardLabel: string;
    createdAt: string;
  }
): Promise<ClaimSummaryDTO> {
  const rewardPreview = {
    xp: input.xpGranted,
    reputation: 0,
    moneyUsd: 0,
    label: input.rewardLabel
  };

  const result = await db.query<EncounterRewardClaimRow>(
    `
      INSERT INTO encounter_reward_claims (
        claim_id,
        engagement_id,
        encounter_id,
        wallet_address,
        claim_kind,
        status,
        reward_preview,
        created_at,
        granted_at
      )
      VALUES ($1, $2, $3, $4, 'reward_bundle', 'granted', $5::jsonb, $6, $6)
      RETURNING
        claim_id,
        engagement_id,
        encounter_id,
        wallet_address,
        claim_kind,
        status,
        reward_preview,
        created_at,
        granted_at,
        voided_at,
        expires_at
    `,
    [
      randomUUID(),
      input.engagementId,
      input.encounterId,
      input.walletAddress,
      JSON.stringify(rewardPreview),
      input.createdAt
    ]
  );

  const row = result.rows[0];
  if (!row) {
    throw new ApiError(500, "Failed to create encounter reward claim.");
  }

  return {
    claimId: row.claim_id,
    claimKind: row.claim_kind,
    sourceRef: {
      entityType: "encounter",
      entityId: row.encounter_id,
      layerId: input.layerId
    },
    status: row.status,
    createdAt: normalizeDbTimestamp(row.created_at) ?? input.createdAt,
    grantedAt: normalizeDbTimestamp(row.granted_at),
    voidedAt: normalizeDbTimestamp(row.voided_at),
    expiresAt: normalizeDbTimestamp(row.expires_at),
    rewardPreview: {
      xp: Number(row.reward_preview.xp ?? 0),
      reputation: Number(row.reward_preview.reputation ?? 0),
      moneyUsd: Number(row.reward_preview.moneyUsd ?? 0),
      label: String(row.reward_preview.label ?? "Encounter reward")
    }
  };
}

async function updateEncounterEngagementOutcome(
  db: DatabaseAdapter,
  input: {
    engagementId: string;
    answerSubmitted: string;
    outcomeStatus: "success" | "fail";
    resolvedAt: string;
    rewardCommitted: boolean;
    lastResolveRequestId?: string;
  }
): Promise<EncounterEngagementRow> {
  const result = await db.query<EncounterEngagementRow>(
    `
      UPDATE encounter_engagements
      SET answer_submitted = $2,
          outcome_status = $3,
          resolved_at = $4::timestamptz,
          closed_at = $4::timestamptz,
          reward_committed = $5,
          last_resolve_request_id = $6,
          fail_count = CASE WHEN $3 = 'fail' THEN fail_count + 1 ELSE fail_count END,
          status = 'closed'
      WHERE engagement_id = $1
      RETURNING
        engagement_id,
        encounter_id,
        layer_id,
        wallet_address,
        client_request_id,
        engagement_revision,
        prompt_kind,
        prompt_text,
        hint_text,
        expected_answer,
        started_at,
        expires_at,
        resolved_at,
        closed_at,
        answer_submitted,
        outcome_status,
        fail_count,
        reward_committed,
        last_resolve_request_id,
        status
    `,
    [
      input.engagementId,
      input.answerSubmitted,
      input.outcomeStatus,
      input.resolvedAt,
      input.rewardCommitted,
      input.lastResolveRequestId ?? null
    ]
  );

  const row = result.rows[0];
  if (!row) {
    throw new ApiError(500, "Failed to update encounter engagement outcome.");
  }
  return row;
}

async function getCooldownByEncounterKey(
  db: DatabaseAdapter,
  encounterKey: string,
  walletAddress: string
): Promise<EncounterCooldownRow | null> {
  const result = await db.query<EncounterCooldownRow>(
    `
      SELECT
        cooldown_id,
        encounter_key,
        layer_id,
        source_zone_id,
        wallet_address,
        source_spawn_id,
        reason_code,
        created_at,
        cooldown_until_at,
        status
      FROM encounter_runtime_cooldowns
      WHERE encounter_key = $1
        AND wallet_address = $2
        AND status = 'active'
      ORDER BY cooldown_until_at DESC
      LIMIT 1
    `,
    [encounterKey, walletAddress]
  );

  return result.rows[0] ?? null;
}

function buildProfileOverlayDelta(input: {
  xpDelta: number;
  claimsAdded: ClaimSummaryDTO[];
  cooldownsStarted: CooldownPatchDTO[];
}): LayerProfileOverlayDeltaPatchDTO | null {
  if (
    input.xpDelta === 0 &&
    input.claimsAdded.length === 0 &&
    input.cooldownsStarted.length === 0
  ) {
    return null;
  }

  return {
    xpDelta: input.xpDelta,
    reputationDelta: 0,
    newBadges: [],
    cooldownsChanged: [],
    cooldownsStarted: input.cooldownsStarted,
    claimsAdded: input.claimsAdded,
    claimsUpdated: [],
    rewardsGranted:
      input.xpDelta > 0
        ? [
            {
              rewardId: randomUUID(),
              kind: "xp",
              amount: input.xpDelta,
              label: "Encounter XP reward"
            }
          ]
        : []
  };
}

export async function resolveEncounter(
  db: DatabaseAdapter,
  input: {
    encounterId: string;
    walletAddress: string;
    layerId?: string;
    engagementId: string;
    engagementRevision: string;
    answer: string;
    clientRequestId?: string;
    lat?: number;
    lng?: number;
  }
): Promise<EncounterResolveResponseDTO> {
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

  const engagement = await getEncounterEngagementById(db, input.engagementId);
  if (!engagement || engagement.encounter_id !== input.encounterId) {
    throw new ApiError(404, "Encounter engagement not found.");
  }
  if (engagement.wallet_address !== input.walletAddress) {
    throw new ApiError(403, "Encounter engagement belongs to another player.");
  }
  if (engagement.engagement_revision !== input.engagementRevision) {
    throw new ApiError(409, "Stale engagement revision.", {
      code: "stale_revision"
    });
  }
  if (engagement.outcome_status !== "pending") {
    const encounter = await buildV2EncounterReadResponse(db, {
      encounterId: input.encounterId,
      walletAddress: input.walletAddress,
      layerId: input.layerId,
      lat: input.lat,
      lng: input.lng
    });
    const rewardClaim = await getEncounterClaimByEngagementId(
      db,
      engagement.engagement_id,
      projected.projection.layerId
    );
    const cooldownRow = await getCooldownByEncounterKey(
      db,
      projected.spawn.encounter_key,
      input.walletAddress
    );
    return {
      meta: encounter.meta,
      outcome: engagement.outcome_status,
      encounter: encounter.encounter,
      engagement: mapEncounterEngagement(engagement)!,
      profileOverlayDelta: buildProfileOverlayDelta({
        xpDelta: rewardClaim?.rewardPreview.xp ?? 0,
        claimsAdded: rewardClaim ? [rewardClaim] : [],
        cooldownsStarted: cooldownRow
          ? [mapEncounterCooldownRowToDto(cooldownRow, input.encounterId, projected.projection.layerId)]
          : []
      }),
      rewardClaims: rewardClaim ? [rewardClaim] : [],
      cooldownsStarted: cooldownRow
        ? [mapEncounterCooldownRowToDto(cooldownRow, input.encounterId, projected.projection.layerId)]
        : []
    };
  }
  if (engagement.status !== "active") {
    throw new ApiError(409, "Encounter engagement is no longer active.");
  }

  const normalizedAnswer = normalizeEncounterAnswer(input.answer);
  const isSuccess = normalizedAnswer === normalizeEncounterAnswer(engagement.expected_answer);
  const resolvedAt = new Date().toISOString();
  const defaults = await resolveEncounterTemplateDefaults(db, {
    layerId: projected.projection.layerId,
    source: projected.zone
  });

  const sideEffects = await runInTransaction(db, async (tx) => {
    const updatedEngagement = await updateEncounterEngagementOutcome(tx, {
      engagementId: engagement.engagement_id,
      answerSubmitted: input.answer,
      outcomeStatus: isSuccess ? "success" : "fail",
      resolvedAt,
      rewardCommitted: isSuccess,
      lastResolveRequestId: input.clientRequestId
    });

    const cooldownRow = await createEncounterCooldown(tx, {
      encounterKey: projected.spawn.encounter_key,
      layerId: projected.projection.layerId,
      zoneId: projected.projection.zoneId,
      walletAddress: input.walletAddress,
      sourceSpawnId: projected.spawn.encounter_spawn_id,
      reasonCode: isSuccess ? "encounter_resolved_success" : "encounter_resolved_fail",
      cooldownUntilAt: new Date(
        Date.parse(resolvedAt) +
          (isSuccess ? defaults.cooldownDefaults.successSec : defaults.cooldownDefaults.failSec) *
            1000
      ).toISOString()
    });

    let rewardClaim: ClaimSummaryDTO | null = null;
    let xpGranted = 0;
    if (isSuccess) {
      xpGranted = defaults.rewardDefaults.xpReward;

      await tx.query(
        `
          UPDATE user_profiles
          SET xp = xp + $2
          WHERE wallet_address = $1
        `,
        [input.walletAddress, xpGranted]
      );
      await logEncounterXp(tx, input.walletAddress, xpGranted);
      rewardClaim = await createEncounterRewardClaim(tx, {
        engagementId: engagement.engagement_id,
        encounterId: input.encounterId,
        walletAddress: input.walletAddress,
        layerId: projected.projection.layerId,
        xpGranted,
        rewardLabel: defaults.rewardDefaults.label,
        createdAt: resolvedAt
      });
    }

    await tx.query(
      `
        UPDATE encounter_runtime_spawns
        SET status = $2,
            despawned_at = $3::timestamptz,
            visible_until_at = $3::timestamptz,
            last_seen_at = $3::timestamptz
        WHERE encounter_id = $1
      `,
      [input.encounterId, isSuccess ? "resolved_success" : "resolved_fail", resolvedAt]
    );

    return {
      engagement: updatedEngagement,
      rewardClaim,
      cooldownPatch: mapEncounterCooldownRowToDto(
        cooldownRow,
        input.encounterId,
        projected.projection.layerId
      ),
      xpGranted
    };
  });

  const encounter = await buildV2EncounterReadResponse(db, {
    encounterId: input.encounterId,
    walletAddress: input.walletAddress,
    layerId: input.layerId,
    lat: input.lat,
    lng: input.lng
  });

  return {
    meta: encounter.meta,
    outcome: isSuccess ? "success" : "fail",
    encounter: encounter.encounter,
    engagement: mapEncounterEngagement(sideEffects.engagement)!,
    profileOverlayDelta: buildProfileOverlayDelta({
      xpDelta: sideEffects.xpGranted,
      claimsAdded: sideEffects.rewardClaim ? [sideEffects.rewardClaim] : [],
      cooldownsStarted: [sideEffects.cooldownPatch]
    }),
    rewardClaims: sideEffects.rewardClaim ? [sideEffects.rewardClaim] : [],
    cooldownsStarted: [sideEffects.cooldownPatch]
  };
}
