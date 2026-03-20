import type {
  Coordinates,
  DatabaseAdapter,
  QuestRuntimeReadModel,
  QuestSummary,
  ZoneSummary
} from "../types/domain.js";
import type { ClaimSummaryDTO, GatingReason } from "../../../shared/dto/index.js";
import { distanceBetween } from "./geo.js";
import { getQuestById } from "./zoneService.js";

const DEFAULT_PIN_PLAY_RADIUS_M = 40;

export interface QuestRuntimeConfig {
  isRepeatable: boolean;
  successCooldownSec: number | null;
}

export interface QuestCooldownRow {
  cooldown_id: string;
  quest_id: string;
  wallet_address: string;
  started_at: string;
  cooldown_until_at: string;
  reason_code: string;
  status: "active" | "expired" | "cleared";
}

interface QuestRuntimeCompletionRow {
  runtime_completion_id: string;
  quest_id: string;
  wallet_address: string;
  occurred_at: string;
  legacy_quest_completion_id: string | null;
  completion_source: "manual" | "evaluate_auto";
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

export interface QuestRuntimeProjectionContext {
  stakeUsd: number;
  activeCooldownByQuestId: Map<string, QuestCooldownRow>;
  latestCompletionByQuestId: Map<string, QuestRuntimeCompletionRow>;
  latestClaimByQuestId: Map<string, ClaimSummaryDTO>;
}

export interface QuestRuntimeProjection {
  questId: string;
  zoneId: string;
  layerId: string;
  availabilityState: "eligible" | "gated" | "completed";
  progressState: "not_started" | "completed" | "cooldown_active";
  gatingReasons: GatingReason[];
  unlockHint: string | null;
  isRepeatable: boolean;
  cooldownUntilAt: string | null;
  nextEligibleAt: string | null;
  lastCompletedAt: string | null;
  claimSummaryHint: ClaimSummaryDTO | null;
  autoCompletableNow: boolean;
  distanceMeters: number | null;
  playRadiusMeters: number;
  isCompleted: boolean;
}

export function normalizeDbTimestamp(value: string | Date | null | undefined): string | null {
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
    sourceRef: {
      entityType: "quest",
      entityId: claim.quest_id,
      layerId
    },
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

export function resolveQuestRuntimeConfig(quest: QuestSummary): QuestRuntimeConfig {
  if (quest.requiredConfirmation !== "AUTO") {
    return {
      isRepeatable: false,
      successCooldownSec: null
    };
  }

  const payload = quest.validationPayload ?? {};
  const rawRepeatable = payload.repeatable;
  const rawCooldown =
    payload.successCooldownSec ?? payload.cooldownSec ?? payload.cooldown_sec ?? null;
  const successCooldownSec =
    rawCooldown == null ? null : Math.max(0, Math.floor(Number(rawCooldown)));

  return {
    isRepeatable: rawRepeatable === true && (successCooldownSec ?? 0) > 0,
    successCooldownSec: successCooldownSec && successCooldownSec > 0 ? successCooldownSec : null
  };
}

function resolveQuestTarget(
  quest: QuestSummary,
  zone: ZoneSummary
): {
  latitude: number;
  longitude: number;
  playRadiusMeters: number;
} {
  const usePin =
    quest.locationLatitude != null &&
    quest.locationLongitude != null &&
    Number.isFinite(quest.locationLatitude) &&
    Number.isFinite(quest.locationLongitude);

  return {
    latitude: usePin ? quest.locationLatitude! : zone.latitude,
    longitude: usePin ? quest.locationLongitude! : zone.longitude,
    playRadiusMeters: usePin
      ? Math.max(
          12,
          quest.locationRadiusMeters != null && quest.locationRadiusMeters > 0
            ? quest.locationRadiusMeters
            : DEFAULT_PIN_PLAY_RADIUS_M
        )
      : zone.radius
  };
}

export function resolveZoneRuntimeState(zone: ZoneSummary): ZoneSummary {
  const nextZone = { ...zone };
  const now = Date.now();
  const activeFromMs = nextZone.activeFrom ? new Date(nextZone.activeFrom).getTime() : null;
  const activeUntilMs = nextZone.activeUntil ? new Date(nextZone.activeUntil).getTime() : null;

  if (nextZone.isTemporary) {
    if (activeFromMs && now < activeFromMs) {
      nextZone.lifecycle = "scheduled";
      nextZone.startsInSeconds = Math.max(0, Math.round((activeFromMs - now) / 1000));
      nextZone.endsInSeconds = activeUntilMs
        ? Math.max(0, Math.round((activeUntilMs - now) / 1000))
        : null;
      nextZone.isLive = false;
    } else if (activeUntilMs && now > activeUntilMs) {
      nextZone.lifecycle = "expired";
      nextZone.startsInSeconds = null;
      nextZone.endsInSeconds = 0;
      nextZone.isLive = false;
    } else {
      nextZone.lifecycle = "active";
      nextZone.startsInSeconds = null;
      nextZone.endsInSeconds = activeUntilMs
        ? Math.max(0, Math.round((activeUntilMs - now) / 1000))
        : null;
      nextZone.isLive = true;
    }
  } else {
    nextZone.lifecycle = "active";
    nextZone.startsInSeconds = null;
    nextZone.endsInSeconds = null;
    nextZone.isLive = true;
  }

  return nextZone;
}

export function toQuestRuntimeReadModel(
  projection: QuestRuntimeProjection
): QuestRuntimeReadModel {
  return {
    availabilityState: projection.availabilityState,
    progressState: projection.progressState,
    gatingReasons: projection.gatingReasons,
    unlockHint: projection.unlockHint,
    isRepeatable: projection.isRepeatable,
    cooldownUntilAt: projection.cooldownUntilAt,
    nextEligibleAt: projection.nextEligibleAt,
    lastCompletedAt: projection.lastCompletedAt,
    claimSummaryHint: projection.claimSummaryHint,
    autoCompletableNow: projection.autoCompletableNow,
    distanceMeters: projection.distanceMeters
  };
}

export async function expireQuestCooldowns(
  db: DatabaseAdapter,
  input: {
    walletAddress: string;
    questId?: string;
  }
) {
  if (input.questId) {
    await db.query(
      `
        UPDATE quest_cooldowns
        SET status = 'expired'
        WHERE wallet_address = $1
          AND quest_id = $2
          AND status = 'active'
          AND cooldown_until_at <= NOW()
      `,
      [input.walletAddress, input.questId]
    );
    return;
  }

  await db.query(
    `
      UPDATE quest_cooldowns
      SET status = 'expired'
      WHERE wallet_address = $1
        AND status = 'active'
        AND cooldown_until_at <= NOW()
    `,
    [input.walletAddress]
  );
}

export async function getActiveQuestCooldown(
  db: DatabaseAdapter,
  input: {
    questId: string;
    walletAddress: string;
  }
): Promise<QuestCooldownRow | null> {
  await expireQuestCooldowns(db, input);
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
      WHERE quest_id = $1
        AND wallet_address = $2
        AND status = 'active'
      ORDER BY cooldown_until_at DESC
      LIMIT 1
    `,
    [input.questId, input.walletAddress]
  );

  return result.rows[0] ?? null;
}

export async function listActiveQuestCooldowns(
  db: DatabaseAdapter,
  input: {
    walletAddress: string;
    questIds?: string[];
  }
): Promise<Map<string, QuestCooldownRow>> {
  await expireQuestCooldowns(db, {
    walletAddress: input.walletAddress
  });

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
      WHERE wallet_address = $1
        AND status = 'active'
      ORDER BY cooldown_until_at DESC
    `,
    [input.walletAddress]
  );

  const allowedQuestIds =
    input.questIds && input.questIds.length > 0 ? new Set(input.questIds) : null;

  return new Map(
    result.rows
      .filter((row) => (allowedQuestIds ? allowedQuestIds.has(row.quest_id) : true))
      .map((row) => [row.quest_id, row])
  );
}

export async function loadQuestRuntimeProjectionContext(
  db: DatabaseAdapter,
  input: {
    walletAddress?: string;
    questIds: string[];
    stakeUsdOverride?: number;
  }
): Promise<QuestRuntimeProjectionContext> {
  if (!input.walletAddress || input.questIds.length === 0) {
    return {
      stakeUsd: input.stakeUsdOverride ?? 0,
      activeCooldownByQuestId: new Map(),
      latestCompletionByQuestId: new Map(),
      latestClaimByQuestId: new Map()
    };
  }

  const dedupedQuestIds = [...new Set(input.questIds)];
  const activeCooldownByQuestId = await listActiveQuestCooldowns(db, {
    walletAddress: input.walletAddress,
    questIds: dedupedQuestIds
  });

  const stakeUsd =
    input.stakeUsdOverride ??
    Number(
      (
        await db.query<{ staked_usd?: string | number }>(
          `
            SELECT COALESCE(staked_usd, 0) AS staked_usd
            FROM staking_positions
            WHERE wallet_address = $1
          `,
          [input.walletAddress]
        )
      ).rows[0]?.staked_usd ?? 0
    );

  const completionRows = await db.query<QuestRuntimeCompletionRow>(
    `
      SELECT
        runtime_completion_id,
        quest_id,
        wallet_address,
        occurred_at,
        legacy_quest_completion_id,
        completion_source
      FROM quest_runtime_completions
      WHERE wallet_address = $1
      ORDER BY occurred_at DESC
    `,
    [input.walletAddress]
  );
  const latestCompletionByQuestId = new Map<string, QuestRuntimeCompletionRow>();
  for (const row of completionRows.rows) {
    if (!dedupedQuestIds.includes(row.quest_id) || latestCompletionByQuestId.has(row.quest_id)) {
      continue;
    }
    latestCompletionByQuestId.set(row.quest_id, row);
  }

  const claimRows = await db.query<QuestRewardClaimRow>(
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
      WHERE wallet_address = $1
      ORDER BY created_at DESC
    `,
    [input.walletAddress]
  );
  const latestClaimByQuestId = new Map<string, ClaimSummaryDTO>();
  for (const row of claimRows.rows) {
    if (!dedupedQuestIds.includes(row.quest_id) || latestClaimByQuestId.has(row.quest_id)) {
      continue;
    }
    latestClaimByQuestId.set(row.quest_id, mapClaimRowToDto(row, ""));
  }

  return {
    stakeUsd,
    activeCooldownByQuestId,
    latestCompletionByQuestId,
    latestClaimByQuestId
  };
}

export function projectQuestRuntimeState(input: {
  quest: QuestSummary;
  zone: ZoneSummary;
  playerPosition?: Coordinates;
  stakeUsd: number;
  activeCooldown?: QuestCooldownRow | null;
  latestCompletion?: QuestRuntimeCompletionRow | null;
  latestClaim?: ClaimSummaryDTO | null;
}): QuestRuntimeProjection {
  const runtimeConfig = resolveQuestRuntimeConfig(input.quest);
  const target = resolveQuestTarget(input.quest, input.zone);
  const distanceMeters = input.playerPosition
    ? Number(
        distanceBetween(input.playerPosition, {
          latitude: target.latitude,
          longitude: target.longitude
        }).toFixed(1)
      )
    : null;
  const cooldownUntilAt = normalizeDbTimestamp(input.activeCooldown?.cooldown_until_at);
  const lastCompletedAt = normalizeDbTimestamp(input.latestCompletion?.occurred_at);
  const isCompleted = !runtimeConfig.isRepeatable && Boolean(input.quest.completedByUser);
  const gatingReasons: GatingReason[] = [];

  if (!input.quest.isActive || !input.zone.isLive) {
    gatingReasons.push("zone_inactive");
  }
  if (isCompleted) {
    gatingReasons.push("already_completed");
  }
  if (cooldownUntilAt) {
    gatingReasons.push("cooldown_active");
  }
  if (input.zone.minStakeUsd > input.stakeUsd) {
    gatingReasons.push("stake_required");
  }
  if (
    distanceMeters != null &&
    Number.isFinite(distanceMeters) &&
    distanceMeters > target.playRadiusMeters
  ) {
    gatingReasons.push("distance_too_far");
  }

  const availabilityState: QuestRuntimeProjection["availabilityState"] = isCompleted
    ? "completed"
    : gatingReasons.length > 0
      ? "gated"
      : "eligible";

  const progressState: QuestRuntimeProjection["progressState"] = isCompleted
    ? "completed"
    : cooldownUntilAt
      ? "cooldown_active"
      : "not_started";

  const unlockHint = cooldownUntilAt
    ? `AUTO quest cooldown active until ${cooldownUntilAt}.`
    : input.zone.minStakeUsd > input.stakeUsd
      ? `Stake at least $${input.zone.minStakeUsd.toFixed(0)} to complete this quest.`
      : !input.zone.isLive || !input.quest.isActive
        ? "This quest is not currently live."
        : distanceMeters != null && distanceMeters > target.playRadiusMeters
          ? `Move within ${target.playRadiusMeters.toFixed(0)}m to complete this quest.`
          : null;

  return {
    questId: input.quest.questId,
    zoneId: input.quest.zoneId,
    layerId: input.quest.layerId,
    availabilityState,
    progressState,
    gatingReasons,
    unlockHint,
    isRepeatable: runtimeConfig.isRepeatable,
    cooldownUntilAt,
    nextEligibleAt: cooldownUntilAt,
    lastCompletedAt,
    claimSummaryHint: input.latestClaim ?? null,
    autoCompletableNow:
      input.quest.requiredConfirmation === "AUTO" && availabilityState === "eligible",
    distanceMeters,
    playRadiusMeters: target.playRadiusMeters,
    isCompleted
  };
}

export async function projectQuestRuntimeById(
  db: DatabaseAdapter,
  input: {
    questId: string;
    walletAddress?: string;
    layerId?: string;
    playerPosition?: Coordinates;
    stakeUsdOverride?: number;
  }
): Promise<{ quest: QuestSummary; zone: ZoneSummary; projection: QuestRuntimeProjection } | null> {
  const questRecord = await getQuestById(db, input.questId, input.walletAddress, input.layerId);
  if (!questRecord) {
    return null;
  }

  const context = await loadQuestRuntimeProjectionContext(db, {
    walletAddress: input.walletAddress,
    questIds: [input.questId],
    stakeUsdOverride: input.stakeUsdOverride
  });
  const zone = resolveZoneRuntimeState(questRecord.zone);
  const claim = context.latestClaimByQuestId.get(input.questId) ?? null;
  if (claim) {
    claim.sourceRef.layerId = zone.layerId;
  }

  return {
    quest: questRecord.quest,
    zone,
    projection: projectQuestRuntimeState({
      quest: questRecord.quest,
      zone,
      playerPosition: input.playerPosition,
      stakeUsd: context.stakeUsd,
      activeCooldown: context.activeCooldownByQuestId.get(input.questId) ?? null,
      latestCompletion: context.latestCompletionByQuestId.get(input.questId) ?? null,
      latestClaim: claim
    })
  };
}
