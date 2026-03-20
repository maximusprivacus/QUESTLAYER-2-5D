import { randomUUID } from "node:crypto";

import type {
  ConfirmationType,
  Coordinates,
  DatabaseAdapter,
  QuestSummary,
  ZoneSummary
} from "../types/domain.js";
import type { ClaimSummaryDTO, CooldownPatchDTO } from "../../../shared/dto/index.js";
import { runInTransaction } from "../db/transaction.js";
import { distanceBetween } from "./geo.js";
import { ApiError } from "./errors.js";
import { ensureProfile, getProfile } from "./profileService.js";
import {
  getActiveQuestCooldown,
  projectQuestRuntimeById,
  resolveQuestRuntimeConfig
} from "./questRuntimeService.js";
import { registerQuestMoneyReward } from "./stakingService.js";
import { findZoneIdForMapPoint, getQuestById } from "./zoneService.js";

const QUEST_CREATION_COST = 10;

interface QuestAttemptInput {
  questId: string;
  walletAddress: string;
  playerPosition: Coordinates;
  answer?: string;
  qrToken?: string;
  photoReference?: string;
}

interface QuestCreationInput {
  creatorWalletAddress: string;
  zoneId?: string;
  layerId?: string;
  locationLatitude?: number;
  locationLongitude?: number;
  title: string;
  description: string;
  requiredConfirmation: ConfirmationType;
  validationPayload?: Record<string, unknown>;
}

interface QuestCompletionCommitResult {
  status: "completed" | "already_completed";
  runtimeCompletionId: string | null;
  questCompletionId: string | null;
  completedAt: string | null;
  creatorRewardGranted: boolean;
  moneyRewardUsd: number;
  moneyOverlapMultiplier: number;
  proofPayload: Record<string, unknown>;
  xpGranted: number;
  reputationDelta: number;
  claimsAdded: ClaimSummaryDTO[];
  cooldownsStarted: CooldownPatchDTO[];
}

export interface AutoQuestCompletionResult {
  status: "completed" | "already_completed";
  quest: QuestSummary;
  zone: ZoneSummary;
  updatedProfile: Awaited<ReturnType<typeof getProfile>> | null;
  creatorRewardGranted: boolean;
  moneyRewardUsd: number;
  moneyOverlapMultiplier: number;
  proofPayload: Record<string, unknown>;
  runtimeCompletionId: string | null;
  questCompletionId: string | null;
  completedAt: string | null;
  xpGranted: number;
  reputationDelta: number;
  claimsAdded: ClaimSummaryDTO[];
  cooldownsStarted: CooldownPatchDTO[];
}

function normalizeValidationPayload(
  requiredConfirmation: ConfirmationType,
  validationPayload: Record<string, unknown> | undefined,
  questId: string
) {
  switch (requiredConfirmation) {
    case "AUTO":
      return {
        mode: "proximity",
        requiredWithinMeters: Number(validationPayload?.requiredWithinMeters ?? 12)
      };
    case "QUESTION":
      if (!validationPayload?.answer || !validationPayload?.prompt) {
        throw new ApiError(400, "QUESTION quests require a prompt and answer.");
      }
      return {
        prompt: String(validationPayload.prompt),
        answer: String(validationPayload.answer).trim().toLowerCase(),
        hint: validationPayload.hint ? String(validationPayload.hint) : null
      };
    case "SCAN_QR":
      return {
        token: String(validationPayload?.token ?? `COMM-${questId.slice(0, 8).toUpperCase()}`),
        hint: validationPayload?.hint
          ? String(validationPayload.hint)
          : "Use the quest token shown by the creator."
      };
    case "PHOTO":
      return {
        prompt: validationPayload?.prompt
          ? String(validationPayload.prompt)
          : "Upload a photo while standing inside the quest radius.",
        requiresGeoTag: false
      };
  }
}

const DEFAULT_PIN_PLAY_RADIUS_M = 40;

export function validateQuestAttempt(
  quest: QuestSummary & { zone: { latitude: number; longitude: number; radius: number } },
  input: QuestAttemptInput
) {
  const usePin =
    quest.locationLatitude != null &&
    quest.locationLongitude != null &&
    Number.isFinite(quest.locationLatitude) &&
    Number.isFinite(quest.locationLongitude);

  const playLat = usePin ? quest.locationLatitude! : quest.zone.latitude;
  const playLng = usePin ? quest.locationLongitude! : quest.zone.longitude;
  const playRadius = usePin
    ? Math.max(
        12,
        quest.locationRadiusMeters != null && quest.locationRadiusMeters > 0
          ? quest.locationRadiusMeters
          : DEFAULT_PIN_PLAY_RADIUS_M
      )
    : quest.zone.radius;

  const distance = distanceBetween(input.playerPosition, {
    latitude: playLat,
    longitude: playLng
  });

  if (distance > playRadius) {
    throw new ApiError(400, "You must be inside the quest radius to complete this quest.", {
      distanceMeters: Number(distance.toFixed(1)),
      requiredRadius: playRadius
    });
  }

  const payload = quest.validationPayload;
  switch (quest.requiredConfirmation) {
    case "AUTO":
      return {
        confirmation: "AUTO",
        distanceMeters: Number(distance.toFixed(1))
      };
    case "QUESTION": {
      const answer = input.answer?.trim().toLowerCase();
      const expected = String(payload.answer ?? "").trim().toLowerCase();
      if (!answer || answer !== expected) {
        throw new ApiError(400, "Incorrect answer for this quest.");
      }
      return {
        confirmation: "QUESTION",
        answer
      };
    }
    case "SCAN_QR": {
      const token = input.qrToken?.trim();
      const expected = String(payload.token ?? "");
      if (!token || token !== expected) {
        throw new ApiError(400, "The provided quest token did not match.");
      }
      return {
        confirmation: "SCAN_QR",
        token
      };
    }
    case "PHOTO":
      if (!input.photoReference?.trim()) {
        throw new ApiError(400, "A photo upload reference is required for PHOTO quests.");
      }
      return {
        confirmation: "PHOTO",
        photoReference: input.photoReference.trim()
      };
  }
}

function parseRingFromPolygonJson(polygonJson: unknown): [number, number][] | null {
  if (!polygonJson || typeof polygonJson !== "object") return null;
  const coords = (polygonJson as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coords) || !Array.isArray(coords[0])) return null;
  const ring = (coords[0] as unknown[])
    .map((entry) => {
      if (!Array.isArray(entry) || entry.length < 2) return null;
      const lng = Number(entry[0]);
      const lat = Number(entry[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return [lng, lat] as [number, number];
    })
    .filter((e): e is [number, number] => e !== null);
  return ring.length >= 3 ? ring : null;
}

function pointInRingLngLat(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-14) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

async function moneyOverlapMultiplier(
  db: DatabaseAdapter,
  layerId: string,
  lng: number,
  lat: number
): Promise<number> {
  const r = await db.query(
    `
      SELECT z.drop_rate_pct, zg.polygon_json
      FROM zones z
      INNER JOIN zone_geometries zg ON zg.zone_id = z.zone_id AND zg.geometry_kind = 'polygon'
      WHERE z.layer_id = $1
    `,
    [layerId]
  );
  let m = 1;
  for (const row of r.rows) {
    const ring = parseRingFromPolygonJson((row as { polygon_json: unknown }).polygon_json);
    if (ring && pointInRingLngLat(lng, lat, ring)) {
      const d = Number((row as { drop_rate_pct: number }).drop_rate_pct) || 50;
      m *= 0.5 + d / 100;
    }
  }
  return Math.min(4, Math.max(0.25, m));
}

function resolveMoneyTierFromQuest(quest: QuestSummary) {
  if (quest.resolvedRewardUsd >= quest.rewardUsdTier100 && quest.rewardUsdTier100 > 0) {
    return "tier100" as const;
  }
  if (quest.resolvedRewardUsd >= quest.rewardUsdTier10 && quest.rewardUsdTier10 > 0) {
    return "tier10" as const;
  }
  return "none" as const;
}

function makeQuestEntityRef(questId: string, layerId: string) {
  return {
    entityType: "quest" as const,
    entityId: questId,
    layerId
  };
}

function assertZoneIsLive(zone: {
  isTemporary: boolean;
  activeFrom: string | null;
  activeUntil: string | null;
}) {
  if (!zone.isTemporary) {
    return;
  }

  const now = Date.now();
  const fromTime = zone.activeFrom ? new Date(zone.activeFrom).getTime() : null;
  const untilTime = zone.activeUntil ? new Date(zone.activeUntil).getTime() : null;

  if (fromTime && now < fromTime) {
    throw new ApiError(400, "This temporary zone is not active yet.");
  }

  if (untilTime && now > untilTime) {
    throw new ApiError(400, "This temporary zone has already expired.");
  }
}

async function logXpChange(
  db: DatabaseAdapter,
  walletAddress: string,
  amount: number,
  reason: string,
  questId: string | null,
  relatedWalletAddress: string | null
) {
  await db.query(
    `
      INSERT INTO xp_logs (xp_log_id, wallet_address, amount, reason, quest_id, related_wallet_address)
      VALUES ($1, $2, $3, $4, $5, $6)
    `,
    [randomUUID(), walletAddress, amount, reason, questId, relatedWalletAddress]
  );
}

async function ensureMinStakeForZone(
  db: DatabaseAdapter,
  zoneId: string,
  walletAddress: string
) {
  const stakeGuard = await db.query(
    `SELECT min_stake_usd FROM zones WHERE zone_id = $1`,
    [zoneId]
  );
  const minStakeUsd = Number(
    (stakeGuard.rows[0] as { min_stake_usd?: number } | undefined)?.min_stake_usd ?? 0
  );
  if (minStakeUsd <= 0) {
    return;
  }

  const stRow = await db.query(
    `SELECT COALESCE(staked_usd, 0) AS s FROM staking_positions WHERE wallet_address = $1`,
    [walletAddress]
  );
  const staked = Number((stRow.rows[0] as { s?: string | number } | undefined)?.s ?? 0);
  if (staked < minStakeUsd) {
    throw new ApiError(
      403,
      `This zone requires at least $${minStakeUsd} staked to complete quests.`
    );
  }
}

interface QuestRuntimeCompletionRow {
  runtime_completion_id: string;
  quest_id: string;
  wallet_address: string;
  occurred_at: string;
  legacy_quest_completion_id: string | null;
  xp_granted: number | string;
  reputation_delta: number | string;
  money_reward_usd: number | string;
  creator_reward_granted: boolean;
}

interface QuestRewardClaimRow {
  claim_id: string;
  quest_id: string;
  wallet_address: string;
  claim_kind: "reward_bundle";
  status: "reserved" | "granted" | "voided";
  created_at: string;
  granted_at: string | null;
  voided_at: string | null;
  expires_at: string | null;
  reward_preview: {
    xp?: number;
    reputation?: number;
    moneyUsd?: number;
    label?: string;
  };
}

interface QuestCooldownRow {
  cooldown_id: string;
  quest_id: string;
  wallet_address: string;
  started_at: string;
  cooldown_until_at: string;
  reason_code: string;
  status: "active" | "expired" | "cleared";
}

function normalizeDbTimestamp(value: string | Date | null | undefined): string | null {
  if (value == null) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function mapClaimRowToDto(
  claim: QuestRewardClaimRow,
  layerId: string
): ClaimSummaryDTO {
  return {
    claimId: claim.claim_id,
    claimKind: claim.claim_kind,
    sourceRef: makeQuestEntityRef(claim.quest_id, layerId),
    status: claim.status,
    createdAt: normalizeDbTimestamp(claim.created_at) ?? claim.created_at,
    grantedAt: normalizeDbTimestamp(claim.granted_at),
    voidedAt: normalizeDbTimestamp(claim.voided_at),
    expiresAt: normalizeDbTimestamp(claim.expires_at),
    rewardPreview: {
      xp: Number(claim.reward_preview.xp ?? 0),
      reputation: Number(claim.reward_preview.reputation ?? 0),
      moneyUsd: Number(claim.reward_preview.moneyUsd ?? 0),
      label: String(claim.reward_preview.label ?? "Quest reward")
    }
  };
}

function mapCooldownRowToDto(
  cooldown: QuestCooldownRow,
  layerId: string
): CooldownPatchDTO {
  return {
    ref: makeQuestEntityRef(cooldown.quest_id, layerId),
    expiresAt: normalizeDbTimestamp(cooldown.cooldown_until_at) ?? cooldown.cooldown_until_at,
    reason: cooldown.reason_code
  };
}

async function getClaimByRuntimeCompletionId(
  db: DatabaseAdapter,
  runtimeCompletionId: string,
  layerId: string
): Promise<ClaimSummaryDTO | null> {
  const result = await db.query<QuestRewardClaimRow>(
    `
      SELECT
        claim_id,
        quest_id,
        wallet_address,
        claim_kind,
        status,
        created_at,
        granted_at,
        voided_at,
        expires_at,
        reward_preview
      FROM quest_reward_claims
      WHERE runtime_completion_id = $1
      LIMIT 1
    `,
    [runtimeCompletionId]
  );

  return result.rows[0] ? mapClaimRowToDto(result.rows[0], layerId) : null;
}

async function getCooldownByRuntimeCompletionId(
  db: DatabaseAdapter,
  runtimeCompletionId: string,
  layerId: string
): Promise<CooldownPatchDTO | null> {
  const result = await db.query<QuestCooldownRow>(
    `
      SELECT
        cooldown_id,
        quest_id,
        wallet_address,
        started_at,
        cooldown_until_at,
        reason_code,
        status
      FROM quest_cooldowns
      WHERE runtime_completion_id = $1
      LIMIT 1
    `,
    [runtimeCompletionId]
  );

  return result.rows[0] ? mapCooldownRowToDto(result.rows[0], layerId) : null;
}

async function createRewardClaim(
  db: DatabaseAdapter,
  input: {
    runtimeCompletionId: string;
    walletAddress: string;
    questId: string;
    layerId: string;
    xpGranted: number;
    reputationDelta: number;
    moneyRewardUsd: number;
    createdAt: string;
  }
): Promise<ClaimSummaryDTO> {
  const claimId = randomUUID();
  const rewardPreview = {
    xp: input.xpGranted,
    reputation: input.reputationDelta,
    moneyUsd: input.moneyRewardUsd,
    label:
      input.moneyRewardUsd > 0 ? "Quest XP and money reward" : "Quest XP reward"
  };

  const result = await db.query<QuestRewardClaimRow>(
    `
      INSERT INTO quest_reward_claims (
        claim_id,
        runtime_completion_id,
        wallet_address,
        quest_id,
        claim_kind,
        status,
        reward_preview,
        created_at,
        granted_at
      )
      VALUES ($1, $2, $3, $4, 'reward_bundle', 'granted', $5::jsonb, $6, $6)
      RETURNING
        claim_id,
        quest_id,
        wallet_address,
        claim_kind,
        status,
        created_at,
        granted_at,
        voided_at,
        expires_at,
        reward_preview
    `,
    [
      claimId,
      input.runtimeCompletionId,
      input.walletAddress,
      input.questId,
      JSON.stringify(rewardPreview),
      input.createdAt
    ]
  );

  return mapClaimRowToDto(result.rows[0]!, input.layerId);
}

async function createQuestCooldown(
  db: DatabaseAdapter,
  input: {
    runtimeCompletionId: string;
    questId: string;
    walletAddress: string;
    layerId: string;
    cooldownSec: number;
    reasonCode: string;
  }
): Promise<CooldownPatchDTO> {
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + input.cooldownSec * 1000).toISOString();
  const result = await db.query<QuestCooldownRow>(
    `
      INSERT INTO quest_cooldowns (
        cooldown_id,
        quest_id,
        wallet_address,
        runtime_completion_id,
        started_at,
        cooldown_until_at,
        reason_code,
        status
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        'active'
      )
      RETURNING
        cooldown_id,
        quest_id,
        wallet_address,
        started_at,
        cooldown_until_at,
        reason_code,
        status
    `,
    [
      randomUUID(),
      input.questId,
      input.walletAddress,
      input.runtimeCompletionId,
      startedAt.toISOString(),
      expiresAt,
      input.reasonCode
    ]
  );

  return mapCooldownRowToDto(result.rows[0]!, input.layerId);
}

async function getRuntimeCompletionByDedupKey(
  db: DatabaseAdapter,
  input: {
    questId: string;
    walletAddress: string;
    completionDedupKey: string;
  }
): Promise<QuestRuntimeCompletionRow | null> {
  const result = await db.query<QuestRuntimeCompletionRow>(
    `
      SELECT
        runtime_completion_id,
        quest_id,
        wallet_address,
        occurred_at,
        legacy_quest_completion_id,
        xp_granted,
        reputation_delta,
        money_reward_usd,
        creator_reward_granted
      FROM quest_runtime_completions
      WHERE quest_id = $1
        AND wallet_address = $2
        AND completion_dedup_key = $3
      LIMIT 1
    `,
    [input.questId, input.walletAddress, input.completionDedupKey]
  );

  return result.rows[0] ?? null;
}

async function commitQuestCompletion(
  db: DatabaseAdapter,
  input: {
    questRecord: {
      quest: QuestSummary;
      zone: ZoneSummary;
    };
    walletAddress: string;
    proofPayload: Record<string, unknown>;
    overlapMult: number;
    completionSource: "manual" | "evaluate_auto";
    completionDedupKey?: string;
  }
): Promise<QuestCompletionCommitResult> {
  const { questRecord, walletAddress, proofPayload, overlapMult, completionSource, completionDedupKey } =
    input;
  const runtimeConfig = resolveQuestRuntimeConfig(questRecord.quest);

  if (completionDedupKey) {
    const existingRuntimeCompletion = await getRuntimeCompletionByDedupKey(db, {
      questId: questRecord.quest.questId,
      walletAddress,
      completionDedupKey
    });
    if (existingRuntimeCompletion) {
      const claim = await getClaimByRuntimeCompletionId(
        db,
        existingRuntimeCompletion.runtime_completion_id,
        questRecord.zone.layerId
      );
      const cooldown = await getCooldownByRuntimeCompletionId(
        db,
        existingRuntimeCompletion.runtime_completion_id,
        questRecord.zone.layerId
      );

      return {
        status: "completed",
        runtimeCompletionId: existingRuntimeCompletion.runtime_completion_id,
        questCompletionId: existingRuntimeCompletion.legacy_quest_completion_id,
        completedAt: normalizeDbTimestamp(existingRuntimeCompletion.occurred_at),
        creatorRewardGranted: Boolean(existingRuntimeCompletion.creator_reward_granted),
        moneyRewardUsd: Number(existingRuntimeCompletion.money_reward_usd),
        moneyOverlapMultiplier: overlapMult,
        proofPayload,
        xpGranted: Number(existingRuntimeCompletion.xp_granted),
        reputationDelta: Number(existingRuntimeCompletion.reputation_delta),
        claimsAdded: claim ? [claim] : [],
        cooldownsStarted: cooldown ? [cooldown] : []
      };
    }
  }

  if (runtimeConfig.isRepeatable) {
    const activeCooldown = await getActiveQuestCooldown(db, {
      questId: questRecord.quest.questId,
      walletAddress
    });
    if (activeCooldown) {
      throw new ApiError(409, "This AUTO quest is on cooldown.", {
        cooldownUntilAt: activeCooldown.cooldown_until_at,
        reasonCode: activeCooldown.reason_code
      });
    }
  }

  const transactionResult = await runInTransaction(db, async (transactionDb) => {
    if (runtimeConfig.isRepeatable) {
      const activeCooldown = await getActiveQuestCooldown(transactionDb, {
        questId: questRecord.quest.questId,
        walletAddress
      });
      if (activeCooldown) {
        throw new ApiError(409, "This AUTO quest is on cooldown.", {
          cooldownUntilAt: activeCooldown.cooldown_until_at,
          reasonCode: activeCooldown.reason_code
        });
      }
    }

    let legacyQuestCompletionId: string | null = null;
    let completedAt: string;

    if (!runtimeConfig.isRepeatable) {
      const questCompletionId = randomUUID();
      const insertResult = await transactionDb.query(
        `
          INSERT INTO quest_completions (
            quest_completion_id,
            quest_id,
            zone_id,
            wallet_address,
            proof_payload
          )
          VALUES ($1, $2, $3, $4, $5::jsonb)
          ON CONFLICT (quest_id, wallet_address) DO NOTHING
          RETURNING quest_completion_id, completed_at
        `,
        [
          questCompletionId,
          questRecord.quest.questId,
          questRecord.zone.zoneId,
          walletAddress,
          JSON.stringify(proofPayload)
        ]
      );

      if (!insertResult.rowCount) {
        return {
          status: "already_completed" as const,
          runtimeCompletionId: null,
          questCompletionId: null,
          completedAt: null,
          creatorRewardGranted: false,
          moneyRewardUsd: 0,
          xpGranted: 0,
          reputationDelta: 0,
          claimsAdded: [],
          cooldownsStarted: []
        };
      }

      const completionRow = insertResult.rows[0] as {
        quest_completion_id: string;
        completed_at: string | Date;
      };
      legacyQuestCompletionId = String(completionRow.quest_completion_id);
      completedAt = normalizeDbTimestamp(completionRow.completed_at) ?? new Date().toISOString();
    } else {
      completedAt = new Date().toISOString();
    }

    await transactionDb.query(
      `
        UPDATE user_profiles
        SET xp = xp + $1::int,
            reputation_score = reputation_score + 1
        WHERE wallet_address = $2
      `,
      [questRecord.quest.xpReward, walletAddress]
    );
    await logXpChange(
      transactionDb,
      walletAddress,
      questRecord.quest.xpReward,
      "quest_completion",
      questRecord.quest.questId,
      questRecord.quest.creatorWalletAddress
    );

    let moneyRewardUsd = 0;
    if (questRecord.quest.questCategory === "money" && questRecord.quest.resolvedRewardUsd > 0) {
      moneyRewardUsd = Number((questRecord.quest.resolvedRewardUsd * overlapMult).toFixed(2));
      await registerQuestMoneyReward(transactionDb, {
        walletAddress,
        questId: questRecord.quest.questId,
        amountUsd: moneyRewardUsd,
        tier: resolveMoneyTierFromQuest(questRecord.quest)
      });
    }

    let creatorRewardGranted = false;
    if (
      questRecord.quest.creatorWalletAddress &&
      questRecord.quest.creatorWalletAddress !== walletAddress
    ) {
      await transactionDb.query(
        `
          UPDATE user_profiles
          SET xp = xp + 1
          WHERE wallet_address = $1
        `,
        [questRecord.quest.creatorWalletAddress]
      );
      await logXpChange(
        transactionDb,
        questRecord.quest.creatorWalletAddress,
        1,
        "quest_creator_reward",
        questRecord.quest.questId,
        walletAddress
      );
      creatorRewardGranted = true;
    }

    const runtimeCompletionId = randomUUID();
    const runtimeInsertResult = await transactionDb.query<QuestRuntimeCompletionRow>(
      `
        INSERT INTO quest_runtime_completions (
          runtime_completion_id,
          quest_id,
          wallet_address,
          completion_source,
          completion_dedup_key,
          proof_payload,
          occurred_at,
          legacy_quest_completion_id,
          xp_granted,
          reputation_delta,
          money_reward_usd,
          creator_reward_granted
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (quest_id, wallet_address, completion_dedup_key) DO NOTHING
        RETURNING
          runtime_completion_id,
          quest_id,
          wallet_address,
          occurred_at,
          legacy_quest_completion_id,
          xp_granted,
          reputation_delta,
          money_reward_usd,
          creator_reward_granted
      `,
      [
        runtimeCompletionId,
        questRecord.quest.questId,
        walletAddress,
        completionSource,
        completionDedupKey ?? null,
        JSON.stringify(proofPayload),
        completedAt,
        legacyQuestCompletionId,
        questRecord.quest.xpReward,
        1,
        moneyRewardUsd,
        creatorRewardGranted
      ]
    );

    if (!runtimeInsertResult.rowCount) {
      const existingRuntimeCompletion = completionDedupKey
        ? await getRuntimeCompletionByDedupKey(transactionDb, {
            questId: questRecord.quest.questId,
            walletAddress,
            completionDedupKey
          })
        : null;
      if (!existingRuntimeCompletion) {
        return {
          status: "already_completed" as const,
          runtimeCompletionId: null,
          questCompletionId: legacyQuestCompletionId,
          completedAt,
          creatorRewardGranted: false,
          moneyRewardUsd: 0,
          xpGranted: 0,
          reputationDelta: 0,
          claimsAdded: [],
          cooldownsStarted: []
        };
      }

      const claim = await getClaimByRuntimeCompletionId(
        transactionDb,
        existingRuntimeCompletion.runtime_completion_id,
        questRecord.zone.layerId
      );
      const cooldown = await getCooldownByRuntimeCompletionId(
        transactionDb,
        existingRuntimeCompletion.runtime_completion_id,
        questRecord.zone.layerId
      );

      return {
        status: "completed" as const,
        runtimeCompletionId: existingRuntimeCompletion.runtime_completion_id,
        questCompletionId: existingRuntimeCompletion.legacy_quest_completion_id,
        completedAt: normalizeDbTimestamp(existingRuntimeCompletion.occurred_at),
        creatorRewardGranted: Boolean(existingRuntimeCompletion.creator_reward_granted),
        moneyRewardUsd: Number(existingRuntimeCompletion.money_reward_usd),
        xpGranted: Number(existingRuntimeCompletion.xp_granted),
        reputationDelta: Number(existingRuntimeCompletion.reputation_delta),
        claimsAdded: claim ? [claim] : [],
        cooldownsStarted: cooldown ? [cooldown] : []
      };
    }

    const runtimeCompletion = runtimeInsertResult.rows[0]!;
    const claim = await createRewardClaim(transactionDb, {
      runtimeCompletionId: runtimeCompletion.runtime_completion_id,
      walletAddress,
      questId: questRecord.quest.questId,
      layerId: questRecord.zone.layerId,
      xpGranted: questRecord.quest.xpReward,
      reputationDelta: 1,
      moneyRewardUsd,
      createdAt: completedAt
    });
    const cooldown =
      runtimeConfig.isRepeatable && runtimeConfig.successCooldownSec
        ? await createQuestCooldown(transactionDb, {
            runtimeCompletionId: runtimeCompletion.runtime_completion_id,
            questId: questRecord.quest.questId,
            walletAddress,
            layerId: questRecord.zone.layerId,
            cooldownSec: runtimeConfig.successCooldownSec,
            reasonCode: "auto_repeat_success"
          })
        : null;

    return {
      status: "completed" as const,
      runtimeCompletionId: runtimeCompletion.runtime_completion_id,
      questCompletionId: legacyQuestCompletionId,
      completedAt,
      creatorRewardGranted,
      moneyRewardUsd,
      xpGranted: questRecord.quest.xpReward,
      reputationDelta: 1,
      claimsAdded: [claim],
      cooldownsStarted: cooldown ? [cooldown] : []
    };
  });

  return {
    ...transactionResult,
    moneyOverlapMultiplier: overlapMult,
    proofPayload
  };
}

export async function completeQuest(db: DatabaseAdapter, input: QuestAttemptInput) {
  await ensureProfile(db, input.walletAddress);

  const questRecord = await getQuestById(db, input.questId, input.walletAddress);
  if (!questRecord) {
    throw new ApiError(404, "Quest not found.");
  }

  assertZoneIsLive(questRecord.zone);

  const proofPayload = validateQuestAttempt(
    {
      ...questRecord.quest,
      zone: {
        latitude: questRecord.zone.latitude,
        longitude: questRecord.zone.longitude,
        radius: questRecord.zone.radius
      }
    },
    input
  );
  await ensureMinStakeForZone(db, questRecord.zone.zoneId, input.walletAddress);

  let overlapMult = 1;
  if (questRecord.quest.questCategory === "money" && questRecord.quest.resolvedRewardUsd > 0) {
    overlapMult = await moneyOverlapMultiplier(
      db,
      questRecord.zone.layerId,
      input.playerPosition.longitude,
      input.playerPosition.latitude
    );
  }

  const committed = await commitQuestCompletion(db, {
    questRecord,
    walletAddress: input.walletAddress,
    proofPayload,
    overlapMult,
    completionSource: "manual"
  });
  if (committed.status === "already_completed") {
    throw new ApiError(409, "This quest has already been completed by the player.");
  }

  return {
    status: "completed",
    quest: questRecord.quest,
    zone: questRecord.zone,
    updatedProfile: await getProfile(db, input.walletAddress),
    creatorRewardGranted: committed.creatorRewardGranted,
    moneyRewardUsd: committed.moneyRewardUsd,
    moneyOverlapMultiplier: committed.moneyOverlapMultiplier,
    proofPayload: committed.proofPayload,
    runtimeCompletionId: committed.runtimeCompletionId,
    questCompletionId: committed.questCompletionId,
    completedAt: committed.completedAt,
    xpGranted: committed.xpGranted,
    reputationDelta: committed.reputationDelta,
    claimsAdded: committed.claimsAdded,
    cooldownsStarted: committed.cooldownsStarted
  };
}

export async function completeAutoQuestIfEligible(
  db: DatabaseAdapter,
  input: {
    questId: string;
    walletAddress: string;
    playerPosition: Coordinates;
    completionDedupKey?: string;
  }
): Promise<AutoQuestCompletionResult | null> {
  await ensureProfile(db, input.walletAddress);

  const projected = await projectQuestRuntimeById(db, {
    questId: input.questId,
    walletAddress: input.walletAddress,
    playerPosition: input.playerPosition
  });
  if (!projected) {
    return null;
  }

  if (projected.quest.requiredConfirmation !== "AUTO") {
    return null;
  }

  if (projected.projection.isCompleted) {
    return {
      status: "already_completed",
      quest: projected.quest,
      zone: projected.zone,
      updatedProfile: null,
      creatorRewardGranted: false,
      moneyRewardUsd: 0,
      moneyOverlapMultiplier: 1,
      proofPayload: {},
      runtimeCompletionId: null,
      questCompletionId: null,
      completedAt: projected.projection.lastCompletedAt,
      xpGranted: 0,
      reputationDelta: 0,
      claimsAdded: [],
      cooldownsStarted: []
    };
  }

  if (projected.projection.gatingReasons.includes("cooldown_active")) {
    throw new ApiError(409, "This AUTO quest is on cooldown.", {
      cooldownUntilAt: projected.projection.cooldownUntilAt,
      reasonCode: "auto_repeat_success"
    });
  }
  if (projected.projection.gatingReasons.includes("stake_required")) {
    await ensureMinStakeForZone(db, projected.zone.zoneId, input.walletAddress);
  }
  if (projected.projection.gatingReasons.includes("zone_inactive")) {
    throw new ApiError(400, "This AUTO quest is not currently live.");
  }
  if (projected.projection.gatingReasons.includes("distance_too_far")) {
    throw new ApiError(400, "You must be inside the quest radius to complete this quest.", {
      distanceMeters: projected.projection.distanceMeters,
      requiredRadius: projected.projection.playRadiusMeters
    });
  }

  assertZoneIsLive(projected.zone);
  await ensureMinStakeForZone(db, projected.zone.zoneId, input.walletAddress);

  const proofPayload = validateQuestAttempt(
    {
      ...projected.quest,
      zone: {
        latitude: projected.zone.latitude,
        longitude: projected.zone.longitude,
        radius: projected.zone.radius
      }
    },
    {
      questId: input.questId,
      walletAddress: input.walletAddress,
      playerPosition: input.playerPosition
    }
  );

  let overlapMult = 1;
  if (projected.quest.questCategory === "money" && projected.quest.resolvedRewardUsd > 0) {
    overlapMult = await moneyOverlapMultiplier(
      db,
      projected.zone.layerId,
      input.playerPosition.longitude,
      input.playerPosition.latitude
    );
  }

  const committed = await commitQuestCompletion(db, {
    questRecord: projected,
    walletAddress: input.walletAddress,
    proofPayload,
    overlapMult,
    completionSource: "evaluate_auto",
    completionDedupKey: input.completionDedupKey
  });

  return {
    status: committed.status,
    quest: projected.quest,
    zone: projected.zone,
    updatedProfile:
      committed.status === "completed" ? await getProfile(db, input.walletAddress) : null,
    creatorRewardGranted: committed.creatorRewardGranted,
    moneyRewardUsd: committed.moneyRewardUsd,
    moneyOverlapMultiplier: committed.moneyOverlapMultiplier,
    proofPayload: committed.proofPayload,
    runtimeCompletionId: committed.runtimeCompletionId,
    questCompletionId: committed.questCompletionId,
    completedAt: committed.completedAt,
    xpGranted: committed.xpGranted,
    reputationDelta: committed.reputationDelta,
    claimsAdded: committed.claimsAdded,
    cooldownsStarted: committed.cooldownsStarted
  };
}

export async function createQuest(db: DatabaseAdapter, input: QuestCreationInput) {
  await ensureProfile(db, input.creatorWalletAddress);
  const profile = await getProfile(db, input.creatorWalletAddress);

  if (profile.xp < QUEST_CREATION_COST) {
    throw new ApiError(400, "You need at least 10 XP to create a quest.");
  }

  let resolvedZoneId = input.zoneId ?? null;
  const layerForPoint = input.layerId ?? "core";
  if (
    !resolvedZoneId &&
    input.locationLatitude != null &&
    input.locationLongitude != null
  ) {
    resolvedZoneId = await findZoneIdForMapPoint(
      db,
      layerForPoint,
      input.locationLatitude,
      input.locationLongitude
    );
  }
  if (!resolvedZoneId) {
    throw new ApiError(
      400,
      "Pick a zone from the list or tap the map inside an active zone (same layer)."
    );
  }

  const zoneResult = await db.query(
    `
      SELECT zone_id, layer_id, is_temporary, active_from, active_until, latitude, longitude
      FROM zones
      WHERE zone_id = $1
    `,
    [resolvedZoneId]
  );

  if (!zoneResult.rowCount) {
    throw new ApiError(404, "Zone not found.");
  }

  const zoneRow = zoneResult.rows[0] as {
    layer_id?: string;
    is_temporary?: boolean;
    active_from?: string | null;
    active_until?: string | null;
    latitude?: number;
    longitude?: number;
  };
  const locLat =
    input.locationLatitude != null
      ? input.locationLatitude
      : Number(zoneRow.latitude ?? 0);
  const locLng =
    input.locationLongitude != null
      ? input.locationLongitude
      : Number(zoneRow.longitude ?? 0);
  assertZoneIsLive({
    isTemporary: Boolean(zoneRow.is_temporary),
    activeFrom: zoneRow.active_from ?? null,
    activeUntil: zoneRow.active_until ?? null
  });

  const zoneLayerId = String(
    zoneRow.layer_id ?? "core"
  );

  const questId = randomUUID();
  const normalizedPayload = normalizeValidationPayload(
    input.requiredConfirmation,
    input.validationPayload,
    questId
  );

  await runInTransaction(db, async (transactionDb) => {
    const deductResult = await transactionDb.query(
      `
        UPDATE user_profiles
        SET xp = xp - $2::int
        WHERE wallet_address = $1
          AND xp >= $2::int
      `,
      [input.creatorWalletAddress, QUEST_CREATION_COST]
    );

    if (!deductResult.rowCount) {
      throw new ApiError(400, "You need at least 10 XP to create a quest.");
    }

    await transactionDb.query(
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
          is_default,
          is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8::jsonb, 'standard', 0, 0, 0, $9, $10, FALSE, TRUE)
      `,
      [
        questId,
        zoneLayerId,
        resolvedZoneId,
        input.creatorWalletAddress,
        input.title,
        input.description,
        input.requiredConfirmation,
        JSON.stringify(normalizedPayload),
        locLat,
        locLng
      ]
    );
    await logXpChange(
      transactionDb,
      input.creatorWalletAddress,
      -QUEST_CREATION_COST,
      "quest_creation_cost",
      questId,
      null
    );
  });

  const createdQuest = await getQuestById(db, questId, input.creatorWalletAddress);
  return {
    quest: createdQuest?.quest,
    zone: createdQuest?.zone,
    updatedProfile: await getProfile(db, input.creatorWalletAddress)
  };
}
