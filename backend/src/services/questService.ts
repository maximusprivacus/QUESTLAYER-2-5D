import { randomUUID } from "node:crypto";

import type {
  ConfirmationType,
  Coordinates,
  DatabaseAdapter,
  QuestSummary
} from "../types/domain.js";
import { runInTransaction } from "../db/transaction.js";
import { distanceBetween } from "./geo.js";
import { ApiError } from "./errors.js";
import { ensureProfile, getProfile } from "./profileService.js";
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

export async function completeQuest(db: DatabaseAdapter, input: QuestAttemptInput) {
  await ensureProfile(db, input.walletAddress);

  const questRecord = await getQuestById(db, input.questId, input.walletAddress);
  if (!questRecord) {
    throw new ApiError(404, "Quest not found.");
  }

  assertZoneIsLive(questRecord.zone);

  const alreadyCompleted = await db.query(
    `
      SELECT 1
      FROM quest_completions
      WHERE quest_id = $1
        AND wallet_address = $2
    `,
    [input.questId, input.walletAddress]
  );

  if (alreadyCompleted.rowCount) {
    throw new ApiError(409, "This quest has already been completed by the player.");
  }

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

  const stakeGuard = await db.query(
    `SELECT min_stake_usd FROM zones WHERE zone_id = $1`,
    [questRecord.zone.zoneId]
  );
  const minStakeUsd = Number(
    (stakeGuard.rows[0] as { min_stake_usd?: number } | undefined)?.min_stake_usd ?? 0
  );
  if (minStakeUsd > 0) {
    const stRow = await db.query(
      `SELECT COALESCE(staked_usd, 0) AS s FROM staking_positions WHERE wallet_address = $1`,
      [input.walletAddress]
    );
    const staked = Number((stRow.rows[0] as { s?: string | number } | undefined)?.s ?? 0);
    if (staked < minStakeUsd) {
      throw new ApiError(
        403,
        `This zone requires at least $${minStakeUsd} staked to complete quests.`
      );
    }
  }

  let overlapMult = 1;
  if (questRecord.quest.questCategory === "money" && questRecord.quest.resolvedRewardUsd > 0) {
    overlapMult = await moneyOverlapMultiplier(
      db,
      questRecord.zone.layerId,
      input.playerPosition.longitude,
      input.playerPosition.latitude
    );
  }

  const { creatorRewardGranted, moneyRewardUsd } = await runInTransaction(
    db,
    async (transactionDb) => {
      await transactionDb.query(
        `
        INSERT INTO quest_completions (
          quest_completion_id,
          quest_id,
          zone_id,
          wallet_address,
          proof_payload
        )
        VALUES ($1, $2, $3, $4, $5::jsonb)
      `,
      [
        randomUUID(),
        questRecord.quest.questId,
        questRecord.zone.zoneId,
        input.walletAddress,
        JSON.stringify(proofPayload)
      ]
      );
      await transactionDb.query(
        `
        UPDATE user_profiles
        SET xp = xp + $1::int,
            reputation_score = reputation_score + 1
        WHERE wallet_address = $2
      `,
      [questRecord.quest.xpReward, input.walletAddress]
      );
      await logXpChange(
        transactionDb,
        input.walletAddress,
        questRecord.quest.xpReward,
        "quest_completion",
        questRecord.quest.questId,
        questRecord.quest.creatorWalletAddress
      );

      let moneyRewardUsd = 0;
      if (questRecord.quest.questCategory === "money" && questRecord.quest.resolvedRewardUsd > 0) {
        moneyRewardUsd = Number(
          (questRecord.quest.resolvedRewardUsd * overlapMult).toFixed(2)
        );
        await registerQuestMoneyReward(transactionDb, {
          walletAddress: input.walletAddress,
          questId: questRecord.quest.questId,
          amountUsd: moneyRewardUsd,
          tier: resolveMoneyTierFromQuest(questRecord.quest)
        });
      }

      let creatorRewardGranted = false;
      if (
        questRecord.quest.creatorWalletAddress &&
        questRecord.quest.creatorWalletAddress !== input.walletAddress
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
          input.walletAddress
        );
        creatorRewardGranted = true;
      }

      return {
        creatorRewardGranted,
        moneyRewardUsd
      };
    }
  );

  return {
    status: "completed",
    quest: questRecord.quest,
    zone: questRecord.zone,
    updatedProfile: await getProfile(db, input.walletAddress),
    creatorRewardGranted,
    moneyRewardUsd,
    moneyOverlapMultiplier: overlapMult,
    proofPayload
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
