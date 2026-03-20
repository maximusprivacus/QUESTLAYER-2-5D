import type {
  Coordinates,
  DatabaseAdapter,
  QuestSummary,
  ReviewRecord,
  ZoneSummary
} from "../types/domain.js";
import { distanceBetween } from "./geo.js";
import {
  loadQuestRuntimeProjectionContext,
  projectQuestRuntimeState,
  resolveZoneRuntimeState,
  toQuestRuntimeReadModel
} from "./questRuntimeService.js";

export const DEFAULT_LAYER_ID = "core";

type LngLatRing = [number, number][];

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickDailyZoneIds(poolIds: string[], dateUtc: string, targetCount: number): Set<string> {
  let seed = 2166136261;
  for (let i = 0; i < dateUtc.length; i += 1) {
    seed = Math.imul(seed ^ dateUtc.charCodeAt(i), 16777619);
  }
  const rng = mulberry32(seed >>> 0);
  const pool = [...new Set(poolIds)].sort();
  if (pool.length <= targetCount) {
    return new Set(pool);
  }
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return new Set(shuffled.slice(0, targetCount));
}

function pointInRing(lng: number, lat: number, ring: LngLatRing): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-14) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function parsePolygonRing(polygonJson: unknown): LngLatRing | null {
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

function pinInsideZoneBoundary(
  lat: number,
  lng: number,
  zone: ZoneSummary,
  polygonRing: LngLatRing | null
): boolean {
  if (polygonRing && polygonRing.length >= 3) {
    return pointInRing(lng, lat, polygonRing);
  }
  const d = distanceBetween({ latitude: lat, longitude: lng }, {
    latitude: zone.latitude,
    longitude: zone.longitude
  });
  return d <= zone.radius * 1.08;
}

type StakeTier = "none" | "tier10" | "tier100";

function resolveStakeTier(stakedUsd: number): StakeTier {
  if (stakedUsd >= 100) {
    return "tier100";
  }
  if (stakedUsd >= 10) {
    return "tier10";
  }
  return "none";
}

function resolveQuestRewardForTier(
  tier: StakeTier,
  rewards: {
    tier0: number;
    tier10: number;
    tier100: number;
  }
) {
  if (tier === "tier100") {
    return rewards.tier100;
  }
  if (tier === "tier10") {
    return rewards.tier10;
  }
  return rewards.tier0;
}

function mapQuest(row: Record<string, unknown>, stakeTier: StakeTier): QuestSummary {
  const questCategory = String(row.quest_category ?? "standard") as QuestSummary["questCategory"];
  const rewardUsdTier0 = Number(row.reward_usd_tier0 ?? 0);
  const rewardUsdTier10 = Number(row.reward_usd_tier10 ?? 0);
  const rewardUsdTier100 = Number(row.reward_usd_tier100 ?? 0);
  const resolvedRewardUsd =
    questCategory === "money"
      ? resolveQuestRewardForTier(stakeTier, {
          tier0: rewardUsdTier0,
          tier10: rewardUsdTier10,
          tier100: rewardUsdTier100
        })
      : 0;

  return {
    questId: String(row.quest_id),
    layerId: String(row.layer_id ?? DEFAULT_LAYER_ID),
    zoneId: String(row.zone_id),
    placeId: row.place_id === null || row.place_id === undefined ? null : String(row.place_id),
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
    completedByUser: Boolean(row.completed_by_user),
    creatorNickname: row.creator_nickname ? String(row.creator_nickname) : null
  };
}

function mapZone(row: Record<string, unknown>): ZoneSummary {
  return {
    zoneId: String(row.zone_id),
    layerId: String(row.layer_id ?? DEFAULT_LAYER_ID),
    placeId: row.place_id === null || row.place_id === undefined ? null : String(row.place_id),
    name: String(row.name),
    slug: String(row.slug),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radius: Number(row.radius),
    lootScore: Number(row.loot_score ?? 0),
    lootTier: String(row.loot_tier ?? "low") as ZoneSummary["lootTier"],
    lootTable: Array.isArray(row.loot_table) ? (row.loot_table as string[]) : [],
    shapeSeed: Number(row.shape_seed ?? 0),
    isTemporary: Boolean(row.is_temporary),
    activeFrom: row.active_from ? String(row.active_from) : null,
    activeUntil: row.active_until ? String(row.active_until) : null,
    lifecycle: "active",
    startsInSeconds: null,
    endsInSeconds: null,
    isLive: true,
    eventTag: row.event_tag ? String(row.event_tag) : null,
    district: row.district ? String(row.district) : null,
    createdAt: String(row.created_at),
    sizeTier: (String(row.size_tier ?? "M") as ZoneSummary["sizeTier"]) || "M",
    dropRatePct: Number(row.drop_rate_pct ?? 50),
    minStakeUsd: Number(row.min_stake_usd ?? 0),
    zoneKind: (String(row.zone_kind ?? "standard") as ZoneSummary["zoneKind"]) || "standard",
    quests: []
  };
}

function mapReview(row: Record<string, unknown>): ReviewRecord {
  return {
    reviewId: String(row.review_id),
    questId: row.quest_id === null ? null : String(row.quest_id),
    zoneId: row.zone_id === null ? null : String(row.zone_id),
    walletAddress: String(row.wallet_address),
    rating: Number(row.rating),
    comment: row.comment === null ? null : String(row.comment),
    createdAt: String(row.created_at),
    nickname: row.nickname ? String(row.nickname) : undefined
  };
}

function decorateZoneStatus(
  zone: ZoneSummary,
  playerPosition?: Coordinates,
  polygonRing: LngLatRing | null = null
) {
  const now = Date.now();
  const activeFromMs = zone.activeFrom ? new Date(zone.activeFrom).getTime() : null;
  const activeUntilMs = zone.activeUntil ? new Date(zone.activeUntil).getTime() : null;

  if (zone.isTemporary) {
    if (activeFromMs && now < activeFromMs) {
      zone.lifecycle = "scheduled";
      zone.startsInSeconds = Math.max(0, Math.round((activeFromMs - now) / 1000));
      zone.endsInSeconds = activeUntilMs
        ? Math.max(0, Math.round((activeUntilMs - now) / 1000))
        : null;
      zone.isLive = false;
    } else if (activeUntilMs && now > activeUntilMs) {
      zone.lifecycle = "expired";
      zone.startsInSeconds = null;
      zone.endsInSeconds = 0;
      zone.isLive = false;
    } else {
      zone.lifecycle = "active";
      zone.startsInSeconds = null;
      zone.endsInSeconds = activeUntilMs
        ? Math.max(0, Math.round((activeUntilMs - now) / 1000))
        : null;
      zone.isLive = true;
    }
  } else {
    zone.lifecycle = "active";
    zone.startsInSeconds = null;
    zone.endsInSeconds = null;
    zone.isLive = true;
  }

  if (!playerPosition) {
    zone.status = zone.quests.every((quest) => quest.completedByUser) ? "completed" : "available";
    return zone;
  }

  const distance = distanceBetween(playerPosition, {
    latitude: zone.latitude,
    longitude: zone.longitude
  });
  zone.distanceMeters = Number(distance.toFixed(1));

  const hasPoly = polygonRing && polygonRing.length >= 3;
  const insideGeo = hasPoly
    ? pointInRing(playerPosition.longitude, playerPosition.latitude, polygonRing!)
    : distance <= zone.radius;

  if (!zone.isLive) {
    zone.status = "available";
  } else if (insideGeo) {
    zone.status = "inside";
  } else if (distance <= zone.radius + 400) {
    zone.status = "nearby";
  } else if (zone.quests.every((quest) => quest.completedByUser)) {
    zone.status = "completed";
  } else {
    zone.status = "available";
  }

  return zone;
}

export async function listZones(
  db: DatabaseAdapter,
  walletAddress?: string,
  playerPosition?: Coordinates,
  layerId = DEFAULT_LAYER_ID
) {
  let stakeTier: StakeTier = "none";
  let stakedUsd = 0;

  if (walletAddress) {
    const stakeResult = await db.query(
      `
        SELECT staked_usd
        FROM staking_positions
        WHERE wallet_address = $1
      `,
      [walletAddress]
    );
    stakedUsd = stakeResult.rows[0]
      ? Number((stakeResult.rows[0] as { staked_usd: string | number }).staked_usd)
      : 0;
    stakeTier = resolveStakeTier(stakedUsd);
  }

  const utcToday = new Date().toISOString().slice(0, 10);
  const zoneResult = await db.query(
    `
      SELECT
        zone_id,
        layer_id,
        place_id,
        name,
        slug,
        latitude,
        longitude,
        radius,
        loot_score,
        loot_tier,
        loot_table,
        shape_seed,
        is_temporary,
        active_from,
        active_until,
        event_tag,
        district,
        created_at,
        size_tier,
        drop_rate_pct,
        min_stake_usd,
        zone_kind,
        COALESCE(is_daily_pool, FALSE) AS is_daily_pool
      FROM zones
      WHERE layer_id = $1
        AND (valid_on_date IS NULL OR valid_on_date = $2::date)
      ORDER BY name ASC
    `,
    [layerId, utcToday]
  );
  const dateUtc = new Date().toISOString().slice(0, 10);
  const poolIds = zoneResult.rows
    .filter((r) => Boolean((r as { is_daily_pool: boolean }).is_daily_pool))
    .map((r) => String((r as { zone_id: string }).zone_id));
  const picked =
    poolIds.length > 0
      ? pickDailyZoneIds(poolIds, dateUtc, Math.max(6, Math.ceil(poolIds.length * 0.42)))
      : new Set<string>();
  const zoneRows = zoneResult.rows.filter((r) => {
    const row = r as { is_daily_pool?: boolean; zone_id: string };
    if (!row.is_daily_pool) return true;
    return picked.has(String(row.zone_id));
  });
  const questsResult = await db.query(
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
        creator.nickname AS creator_nickname,
        z.place_id,
        z.latitude AS _zone_lat,
        z.longitude AS _zone_lng
      FROM quests q
      JOIN zones z ON z.zone_id = q.zone_id
      LEFT JOIN user_profiles creator ON creator.wallet_address = q.creator_wallet_address
      WHERE q.is_active = TRUE
        AND q.layer_id = $1
      ORDER BY q.is_default DESC, q.created_at ASC
    `,
    [layerId]
  );
  const completedQuestIds = new Set<string>();

  if (walletAddress) {
    const completionsResult = await db.query(
      `
        SELECT quest_id
        FROM quest_completions
        WHERE wallet_address = $1
      `,
      [walletAddress]
    );

    completionsResult.rows.forEach((row) => {
      completedQuestIds.add(String((row as { quest_id: string }).quest_id));
    });
  }

  const STANDALONE_PIN_OFFSET_M = 80;
  const visibleZoneIds = new Set(zoneRows.map((r) => String((r as { zone_id: string }).zone_id)));
  const questMap = new Map<string, QuestSummary[]>();
  const allQuests: QuestSummary[] = [];
  const standaloneQuests: QuestSummary[] = [];

  for (const row of questsResult.rows) {
    const raw = row as Record<string, unknown>;
    const zoneLat = Number(raw._zone_lat);
    const zoneLng = Number(raw._zone_lng);
    const { _zone_lat: _a, _zone_lng: _b, ...questRow } = raw;
    const quest = mapQuest(
      {
        ...questRow,
        completed_by_user: completedQuestIds.has(String((row as { quest_id: string }).quest_id))
      },
      stakeTier
    );
    allQuests.push(quest);

    const hasPin =
      quest.locationLatitude != null &&
      quest.locationLongitude != null &&
      Number.isFinite(quest.locationLatitude) &&
      Number.isFinite(quest.locationLongitude);
    const pinDist = hasPin
      ? distanceBetween(
          { latitude: quest.locationLatitude!, longitude: quest.locationLongitude! },
          { latitude: zoneLat, longitude: zoneLng }
        )
      : 0;
    const isStandalone =
      hasPin &&
      (pinDist > STANDALONE_PIN_OFFSET_M || !visibleZoneIds.has(quest.zoneId));

    if (isStandalone) {
      standaloneQuests.push(quest);
      continue;
    }
    if (!visibleZoneIds.has(quest.zoneId)) {
      continue;
    }
    const bucket = questMap.get(quest.zoneId) ?? [];
    bucket.push(quest);
    questMap.set(quest.zoneId, bucket);
  }

  if (playerPosition) {
    standaloneQuests.sort((a, b) => {
      const da = distanceBetween(playerPosition, {
        latitude: a.locationLatitude ?? 0,
        longitude: a.locationLongitude ?? 0
      });
      const db = distanceBetween(playerPosition, {
        latitude: b.locationLatitude ?? 0,
        longitude: b.locationLongitude ?? 0
      });
      return da - db;
    });
  }

  const zoneIds = zoneRows.map((r) => String((r as { zone_id: string }).zone_id));
  const geomResult =
    zoneIds.length > 0
      ? await db.query(
          `
            SELECT zone_id, geometry_kind, polygon_json
            FROM zone_geometries
            WHERE zone_id = ANY($1::uuid[])
          `,
          [zoneIds]
        )
      : { rows: [] as Record<string, unknown>[] };
  const ringByZone = new Map<string, LngLatRing | null>();
  for (const gr of geomResult.rows) {
    const zid = String((gr as { zone_id: string }).zone_id);
    const kind = String((gr as { geometry_kind: string }).geometry_kind);
    const pj = (gr as { polygon_json: unknown }).polygon_json;
    ringByZone.set(zid, kind === "polygon" ? parsePolygonRing(pj) : null);
  }

  const zoneMetaById = new Map<string, { latitude: number; longitude: number; radius: number }>();
  const runtimeZoneById = new Map<string, ZoneSummary>();
  for (const row of zoneRows) {
    const z = row as { zone_id: string; latitude: number; longitude: number; radius: number };
    zoneMetaById.set(String(z.zone_id), {
      latitude: Number(z.latitude),
      longitude: Number(z.longitude),
      radius: Number(z.radius)
    });
    const mappedZone = mapZone(row as Record<string, unknown>);
    runtimeZoneById.set(mappedZone.zoneId, resolveZoneRuntimeState(mappedZone));
  }

  const runtimeProjectionContext = await loadQuestRuntimeProjectionContext(db, {
    walletAddress,
    questIds: allQuests.map((quest) => quest.questId),
    stakeUsdOverride: stakedUsd
  });

  for (const quest of allQuests) {
    const zone = runtimeZoneById.get(quest.zoneId);
    if (!zone) {
      continue;
    }
    const claimHint = runtimeProjectionContext.latestClaimByQuestId.get(quest.questId) ?? null;
    if (claimHint) {
      claimHint.sourceRef.layerId = zone.layerId;
    }
    const projection = projectQuestRuntimeState({
      quest,
      zone,
      playerPosition,
      stakeUsd: runtimeProjectionContext.stakeUsd,
      activeCooldown: runtimeProjectionContext.activeCooldownByQuestId.get(quest.questId) ?? null,
      latestCompletion: runtimeProjectionContext.latestCompletionByQuestId.get(quest.questId) ?? null,
      latestClaim: claimHint
    });
    quest.completedByUser = projection.isCompleted;
    quest.runtime = toQuestRuntimeReadModel(projection);
  }

  const zones = zoneRows
    .map((row) => {
      const zone = mapZone(row as Record<string, unknown>);
      zone.quests = questMap.get(zone.zoneId) ?? [];
      const ring = ringByZone.get(zone.zoneId) ?? null;
      let pinXpTotal = 0;
      for (const quest of allQuests) {
        const home = zoneMetaById.get(quest.zoneId);
        const lat =
          quest.locationLatitude != null && quest.locationLongitude != null
            ? quest.locationLatitude
            : home?.latitude ?? zone.latitude;
        const lng =
          quest.locationLatitude != null && quest.locationLongitude != null
            ? quest.locationLongitude
            : home?.longitude ?? zone.longitude;
        if (pinInsideZoneBoundary(lat, lng, zone, ring)) {
          pinXpTotal += quest.xpReward;
        }
      }
      zone.pinXpTotal = pinXpTotal;
      return decorateZoneStatus(zone, playerPosition, ringByZone.get(zone.zoneId) ?? null);
    })
    .sort((left, right) => {
      if (left.distanceMeters !== undefined && right.distanceMeters !== undefined) {
        return left.distanceMeters - right.distanceMeters;
      }

      return left.name.localeCompare(right.name);
    });

  return { zones, standaloneQuests };
}

export async function findZoneIdForMapPoint(
  db: DatabaseAdapter,
  layerId: string,
  latitude: number,
  longitude: number
): Promise<string | null> {
  const { zones } = await listZones(db, undefined, { latitude, longitude }, layerId);
  for (const zone of zones) {
    const d = distanceBetween({ latitude, longitude }, {
      latitude: zone.latitude,
      longitude: zone.longitude
    });
    if (d <= zone.radius * 1.15) {
      return zone.zoneId;
    }
  }
  const nearest = zones[0];
  if (nearest && (nearest.distanceMeters ?? 999999) < 2800) {
    return nearest.zoneId;
  }
  return null;
}

export async function getZoneById(
  db: DatabaseAdapter,
  zoneId: string,
  walletAddress?: string,
  playerPosition?: Coordinates,
  layerId = DEFAULT_LAYER_ID
) {
  const { zones } = await listZones(db, walletAddress, playerPosition, layerId);
  const zone = zones.find((entry) => entry.zoneId === zoneId);

  if (!zone) {
    return null;
  }

  const reviewsResult = await db.query(
    `
      SELECT
        r.review_id,
        r.quest_id,
        r.zone_id,
        r.wallet_address,
        r.rating,
        r.comment,
        r.created_at,
        user_profiles.nickname
      FROM reviews r
      JOIN user_profiles ON user_profiles.wallet_address = r.wallet_address
      WHERE r.zone_id = $1
      ORDER BY r.created_at DESC
      LIMIT 6
    `,
    [zoneId]
  );
  const averageResult = await db.query(
    `
      SELECT COALESCE(AVG(rating), 0) AS average_rating, COUNT(*) AS review_count
      FROM reviews
      WHERE zone_id = $1
    `,
    [zoneId]
  );

  return {
    ...zone,
    reviews: reviewsResult.rows.map((row) => mapReview(row as Record<string, unknown>)),
    reviewStats: {
      averageRating: Number((averageResult.rows[0] as { average_rating: string | number }).average_rating),
      reviewCount: Number((averageResult.rows[0] as { review_count: string | number }).review_count)
    }
  };
}

export async function getQuestById(
  db: DatabaseAdapter,
  questId: string,
  walletAddress?: string,
  layerId?: string,
  playerPosition?: Coordinates
) {
  let stakeTier: StakeTier = "none";
  let stakedUsd = 0;
  if (walletAddress) {
    const stakeResult = await db.query(
      `
        SELECT staked_usd
        FROM staking_positions
        WHERE wallet_address = $1
      `,
      [walletAddress]
    );
    stakedUsd = stakeResult.rows[0]
      ? Number((stakeResult.rows[0] as { staked_usd: string | number }).staked_usd)
      : 0;
    stakeTier = resolveStakeTier(stakedUsd);
  }

  const params: unknown[] = [questId];
  const layerClause = layerId ? " AND q.layer_id = $2" : "";
  if (layerId) {
    params.push(layerId);
  }

  const result = await db.query(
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
        creator.nickname AS creator_nickname,
        z.layer_id AS zone_layer_id,
        z.place_id AS zone_place_id,
        z.name AS zone_name,
        z.slug AS zone_slug,
        z.latitude AS zone_latitude,
        z.longitude AS zone_longitude,
        z.radius AS zone_radius,
        z.loot_score AS zone_loot_score,
        z.loot_tier AS zone_loot_tier,
        z.loot_table AS zone_loot_table,
        z.shape_seed AS zone_shape_seed,
        z.is_temporary AS zone_is_temporary,
        z.active_from AS zone_active_from,
        z.active_until AS zone_active_until,
        z.event_tag AS zone_event_tag,
        z.district AS zone_district,
        z.created_at AS zone_created_at,
        z.size_tier AS zone_size_tier,
        z.drop_rate_pct AS zone_drop_rate_pct,
        z.min_stake_usd AS zone_min_stake_usd,
        z.zone_kind AS zone_zone_kind
      FROM quests q
      JOIN zones z ON z.zone_id = q.zone_id
      LEFT JOIN user_profiles creator ON creator.wallet_address = q.creator_wallet_address
      WHERE q.quest_id = $1
      ${layerClause}
    `,
    params
  );

  if (!result.rows[0]) {
    return null;
  }

  const row = result.rows[0] as Record<string, unknown>;
  let completedByUser = false;

  if (walletAddress) {
    const completionResult = await db.query(
      `
        SELECT 1
        FROM quest_completions
        WHERE quest_id = $1
          AND wallet_address = $2
      `,
      [questId, walletAddress]
    );
    completedByUser = Boolean(completionResult.rowCount);
  }

  const quest = mapQuest({
      ...row,
      place_id: row.zone_place_id ?? null,
      completed_by_user: completedByUser
    }, stakeTier);
  const zone = resolveZoneRuntimeState({
      zoneId: String(row.zone_id),
      layerId: String(row.zone_layer_id ?? DEFAULT_LAYER_ID),
      placeId: row.zone_place_id ? String(row.zone_place_id) : null,
      name: String(row.zone_name),
      slug: String(row.zone_slug),
      latitude: Number(row.zone_latitude),
      longitude: Number(row.zone_longitude),
      radius: Number(row.zone_radius),
      lootScore: Number(row.zone_loot_score ?? 0),
      lootTier: String(row.zone_loot_tier ?? "low") as ZoneSummary["lootTier"],
      lootTable: Array.isArray(row.zone_loot_table) ? (row.zone_loot_table as string[]) : [],
      shapeSeed: Number(row.zone_shape_seed ?? 0),
      isTemporary: Boolean(row.zone_is_temporary),
      activeFrom: row.zone_active_from ? String(row.zone_active_from) : null,
      activeUntil: row.zone_active_until ? String(row.zone_active_until) : null,
      lifecycle: "active",
      startsInSeconds: null,
      endsInSeconds: null,
      isLive: true,
      eventTag: row.zone_event_tag ? String(row.zone_event_tag) : null,
      district: row.zone_district ? String(row.zone_district) : null,
      createdAt: String(row.zone_created_at),
      sizeTier: (String(row.zone_size_tier ?? "M") as ZoneSummary["sizeTier"]) || "M",
      dropRatePct: Number(row.zone_drop_rate_pct ?? 50),
      minStakeUsd: Number(row.zone_min_stake_usd ?? 0),
      zoneKind: (String(row.zone_zone_kind ?? "standard") as ZoneSummary["zoneKind"]) || "standard",
      quests: []
    } satisfies ZoneSummary);
  const runtimeProjectionContext = await loadQuestRuntimeProjectionContext(db, {
    walletAddress,
    questIds: [questId],
    stakeUsdOverride: stakedUsd
  });
  const claimHint = runtimeProjectionContext.latestClaimByQuestId.get(questId) ?? null;
  if (claimHint) {
    claimHint.sourceRef.layerId = zone.layerId;
  }
  const projection = projectQuestRuntimeState({
    quest,
    zone,
    playerPosition,
    stakeUsd: runtimeProjectionContext.stakeUsd,
    activeCooldown: runtimeProjectionContext.activeCooldownByQuestId.get(questId) ?? null,
    latestCompletion: runtimeProjectionContext.latestCompletionByQuestId.get(questId) ?? null,
    latestClaim: claimHint
  });
  quest.completedByUser = projection.isCompleted;
  quest.runtime = toQuestRuntimeReadModel(projection);

  return {
    quest,
    zone
  };
}
