import type {
  DatabaseAdapter,
  ProfileOverview,
  QuestSummary,
  UserProfile,
  XpLogRecord
} from "../types/domain.js";
import { DEMO_USERS } from "../../../database/seed.ts";
import { distanceBetween } from "./geo.js";
import { getStakingOverview, listRewardEvents } from "./stakingService.js";

export const DEFAULT_WALLET_ADDRESS = DEMO_USERS[0].wallet_address;

function mapUser(row: Record<string, unknown>): UserProfile {
  const badgesRaw = row.badges;
  const badges = Array.isArray(badgesRaw)
    ? (badgesRaw as unknown[]).map(String)
    : typeof badgesRaw === "string"
      ? (JSON.parse(badgesRaw) as string[])
      : [];
  return {
    walletAddress: String(row.wallet_address),
    nickname: String(row.nickname),
    xp: Number(row.xp),
    reputationScore: Number(row.reputation_score),
    messagesPublicKey: String(row.messages_public_key),
    createdAt: String(row.created_at),
    bio: row.bio != null ? String(row.bio) : "",
    badges
  };
}

function mapQuest(
  row: Record<string, unknown>,
  stakeTier: "none" | "tier10" | "tier100" = "none"
): QuestSummary {
  const questCategory = String(row.quest_category ?? "standard") as QuestSummary["questCategory"];
  const rewardUsdTier0 = Number(row.reward_usd_tier0 ?? 0);
  const rewardUsdTier10 = Number(row.reward_usd_tier10 ?? 0);
  const rewardUsdTier100 = Number(row.reward_usd_tier100 ?? 0);
  const resolvedRewardUsd =
    questCategory === "money"
      ? stakeTier === "tier100"
        ? rewardUsdTier100
        : stakeTier === "tier10"
          ? rewardUsdTier10
          : rewardUsdTier0
      : 0;

  return {
    questId: String(row.quest_id),
    layerId: String(row.layer_id ?? "core"),
    zoneId: String(row.zone_id),
    creatorWalletAddress:
      row.creator_wallet_address === null ? null : String(row.creator_wallet_address),
    title: String(row.title),
    description: String(row.description),
    xpReward: Number(row.xp_reward),
    questCategory,
    rewardUsdTier0,
    rewardUsdTier10,
    rewardUsdTier100,
    resolvedRewardUsd: Number(resolvedRewardUsd.toFixed(2)),
    rewardLockedTierUsd: stakeTier === "none" ? 10 : stakeTier === "tier10" ? 100 : 0,
    requiredConfirmation: String(row.required_confirmation) as QuestSummary["requiredConfirmation"],
    validationPayload: (row.validation_payload as Record<string, unknown>) ?? {},
    locationLatitude:
      row.location_latitude === null || row.location_latitude === undefined
        ? null
        : Number(row.location_latitude),
    locationLongitude:
      row.location_longitude === null || row.location_longitude === undefined
        ? null
        : Number(row.location_longitude),
    locationRadiusMeters:
      row.location_radius_meters === null || row.location_radius_meters === undefined
        ? null
        : Number(row.location_radius_meters),
    imageUrl: row.image_url ? String(row.image_url) : null,
    requireCheckpointOrder: Boolean(row.require_checkpoint_order),
    maxCheckpointGapSec:
      row.max_checkpoint_gap_sec === null || row.max_checkpoint_gap_sec === undefined
        ? null
        : Number(row.max_checkpoint_gap_sec),
    isDefault: Boolean(row.is_default),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    creatorNickname: row.creator_nickname ? String(row.creator_nickname) : null
  };
}

function mapXpLog(row: Record<string, unknown>): XpLogRecord {
  return {
    xpLogId: String(row.xp_log_id),
    walletAddress: String(row.wallet_address),
    amount: Number(row.amount),
    reason: String(row.reason),
    questId: row.quest_id === null ? null : String(row.quest_id),
    relatedWalletAddress:
      row.related_wallet_address === null ? null : String(row.related_wallet_address),
    createdAt: String(row.created_at)
  };
}

export function buildPublicKey(walletAddress: string) {
  return `PUB-${walletAddress.slice(2, 10).toUpperCase()}`;
}

export function buildNickname(walletAddress: string) {
  return `Scout ${walletAddress.slice(-4).toUpperCase()}`;
}

export async function ensureProfile(
  db: DatabaseAdapter,
  walletAddress: string,
  nickname?: string
) {
  await db.query(
    `
      INSERT INTO user_profiles (wallet_address, nickname, xp, reputation_score, messages_public_key)
      VALUES ($1, $2, 14, 2, $3)
      ON CONFLICT (wallet_address) DO NOTHING
    `,
    [walletAddress, nickname ?? buildNickname(walletAddress), buildPublicKey(walletAddress)]
  );
}

export async function upsertProfile(
  db: DatabaseAdapter,
  walletAddress: string,
  nickname: string
) {
  await db.query(
    `
      INSERT INTO user_profiles (wallet_address, nickname, xp, reputation_score, messages_public_key)
      VALUES ($1, $2, 14, 2, $3)
      ON CONFLICT (wallet_address) DO UPDATE
      SET nickname = EXCLUDED.nickname
    `,
    [walletAddress, nickname.trim(), buildPublicKey(walletAddress)]
  );

  return getProfileOverview(db, walletAddress);
}

export async function updateProfileFields(
  db: DatabaseAdapter,
  walletAddress: string,
  fields: { nickname?: string; bio?: string }
) {
  if (fields.nickname !== undefined) {
    await db.query(`UPDATE user_profiles SET nickname = $2 WHERE wallet_address = $1`, [
      walletAddress,
      fields.nickname.trim()
    ]);
  }
  if (fields.bio !== undefined) {
    await db.query(`UPDATE user_profiles SET bio = $2 WHERE wallet_address = $1`, [
      walletAddress,
      fields.bio.slice(0, 280)
    ]);
  }
  return getProfileOverview(db, walletAddress);
}

export async function listNearbyPlayerProfiles(
  db: DatabaseAdapter,
  walletAddress: string,
  latitude: number,
  longitude: number,
  radiusMeters: number
) {
  const result = await db.query(
    `
      SELECT wallet_address, nickname, xp, reputation_score, messages_public_key, created_at,
             COALESCE(bio, '') AS bio, COALESCE(badges, '[]'::jsonb) AS badges
      FROM user_profiles
      WHERE wallet_address <> $1
      ORDER BY nickname ASC
      LIMIT 20
    `,
    [walletAddress]
  );

  const toRad = (d: number) => (d * Math.PI) / 180;
  const metersPerLat = 111_320;
  const metersPerLng = (lat: number) => Math.cos(toRad(lat)) * metersPerLat;

  return result.rows.map((row) => {
    const w = String((row as { wallet_address: string }).wallet_address);
    let h = 0;
    for (let i = 0; i < w.length; i += 1) {
      h = (Math.imul(31, h) + w.charCodeAt(i)) >>> 0;
    }
    const dist = 120 + (h % 2200);
    const bear = ((h >>> 8) % 360) * (Math.PI / 180);
    const dLat = (dist * Math.cos(bear)) / metersPerLat;
    const dLng = (dist * Math.sin(bear)) / metersPerLng(latitude);
    const plat = latitude + dLat;
    const plng = longitude + dLng;
    const distBack = distanceBetween({ latitude, longitude }, { latitude: plat, longitude: plng });
    const scale = distBack > radiusMeters * 0.85 ? (radiusMeters * 0.75) / Math.max(distBack, 1) : 1;
    const adjLat = latitude + dLat * scale;
    const adjLng = longitude + dLng * scale;
    return {
      profile: mapUser(row as Record<string, unknown>),
      latitude: adjLat,
      longitude: adjLng
    };
  });
}

export async function getProfile(db: DatabaseAdapter, walletAddress: string) {
  await ensureProfile(db, walletAddress);
  const result = await db.query(
    `
      SELECT wallet_address, nickname, xp, reputation_score, messages_public_key, created_at,
             COALESCE(bio, '') AS bio, COALESCE(badges, '[]'::jsonb) AS badges
      FROM user_profiles
      WHERE wallet_address = $1
    `,
    [walletAddress]
  );

  return mapUser(result.rows[0] as Record<string, unknown>);
}

export async function getProfileOverview(
  db: DatabaseAdapter,
  walletAddress = DEFAULT_WALLET_ADDRESS
): Promise<ProfileOverview> {
  const [profile, staking, recentRewardEvents] = await Promise.all([
    getProfile(db, walletAddress),
    getStakingOverview(db, walletAddress),
    listRewardEvents(db, walletAddress, 8)
  ]);
  const completedResult = await db.query(
    `
      SELECT quest_id
      FROM quest_completions
      WHERE wallet_address = $1
      ORDER BY completed_at DESC
    `,
    [walletAddress]
  );
  const xpResult = await db.query(
    `
      SELECT xp_log_id, wallet_address, amount, reason, quest_id, related_wallet_address, created_at
      FROM xp_logs
      WHERE wallet_address = $1
      ORDER BY created_at DESC
      LIMIT 8
    `,
    [walletAddress]
  );
  const playersResult = await db.query(
    `
      SELECT wallet_address, nickname, xp, reputation_score, messages_public_key, created_at,
             COALESCE(bio, '') AS bio, COALESCE(badges, '[]'::jsonb) AS badges
      FROM user_profiles
      ORDER BY xp DESC, reputation_score DESC, nickname ASC
      LIMIT 12
    `
  );
  const createdQuestsResult = await db.query(
    `
      SELECT
        q.quest_id,
        q.layer_id,
        q.zone_id,
        q.creator_wallet_address,
        q.title,
        q.description,
        q.xp_reward,
        q.quest_category,
        q.reward_usd_tier0,
        q.reward_usd_tier10,
        q.reward_usd_tier100,
        q.required_confirmation,
        q.validation_payload,
        q.location_latitude,
        q.location_longitude,
        q.location_radius_meters,
        q.image_url,
        q.require_checkpoint_order,
        q.max_checkpoint_gap_sec,
        q.is_default,
        q.is_active,
        q.created_at,
        creator.nickname AS creator_nickname
      FROM quests q
      LEFT JOIN user_profiles creator ON creator.wallet_address = q.creator_wallet_address
      WHERE q.creator_wallet_address = $1
      ORDER BY q.created_at DESC
      LIMIT 8
    `,
    [walletAddress]
  );

  return {
    profile,
    staking,
    recentRewardEvents,
    completedQuestIds: completedResult.rows.map((row) => String((row as { quest_id: string }).quest_id)),
    recentXpLog: xpResult.rows.map((row) => mapXpLog(row as Record<string, unknown>)),
    knownPlayers: playersResult.rows.map((row) => mapUser(row as Record<string, unknown>)),
    activeCreatedQuests: createdQuestsResult.rows.map((row) =>
      mapQuest(
        row as Record<string, unknown>,
        staking.tier === "tier100" ? "tier100" : staking.tier === "tier10" ? "tier10" : "none"
      )
    )
  };
}
