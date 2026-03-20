import { randomUUID } from "node:crypto";

import type { Coordinates, DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import type {
  ClaimSummaryDTO,
  CooldownPatchDTO,
  GatingReason,
  VisibilityEncounterSummaryDTO,
  VisibilityZoneSummaryDTO
} from "../../../shared/dto/index.js";
import { distanceBetween } from "./geo.js";
import { normalizeDbTimestamp } from "./questRuntimeService.js";
import { listZones } from "./zoneService.js";
import { resolveEncounterTemplateDefaults } from "./encounterTemplateService.js";

const MAX_NEW_SPAWNS_PER_EVALUATION = 1;
const MAX_VISIBLE_ACTIVE_ENCOUNTERS = 3;

export type EncounterKind = "monster" | "anomaly" | "guardian";
export type EncounterSpawnStatus =
  | "active"
  | "engaged"
  | "resolved_success"
  | "resolved_fail"
  | "despawned"
  | "expired";

export interface EncounterSpawnRow {
  encounter_spawn_id: string;
  encounter_id: string;
  encounter_key: string;
  layer_id: string;
  source_zone_id: string;
  wallet_address: string;
  encounter_kind: EncounterKind;
  difficulty_label: string | null;
  anchor_latitude: string | number;
  anchor_longitude: string | number;
  spawn_cell_code: string;
  spawn_dedup_key: string | null;
  spawned_at: string | Date;
  visible_until_at: string | Date;
  last_seen_at: string | Date;
  despawned_at: string | Date | null;
  status: EncounterSpawnStatus;
}

export interface EncounterCooldownRow {
  cooldown_id: string;
  encounter_key: string;
  layer_id: string;
  source_zone_id: string;
  wallet_address: string;
  source_spawn_id: string | null;
  reason_code: string;
  created_at: string | Date;
  cooldown_until_at: string | Date;
  status: "active" | "expired" | "cleared";
}

export interface EncounterEngagementRow {
  engagement_id: string;
  encounter_id: string;
  layer_id: string;
  wallet_address: string;
  client_request_id: string | null;
  engagement_revision: string;
  prompt_kind: "riddle_question";
  prompt_text: string;
  hint_text: string | null;
  expected_answer: string;
  started_at: string | Date;
  expires_at: string | Date | null;
  resolved_at: string | Date | null;
  closed_at: string | Date | null;
  answer_submitted: string | null;
  outcome_status: "pending" | "success" | "fail";
  fail_count: number;
  reward_committed: boolean;
  last_resolve_request_id: string | null;
  status: "active" | "expired" | "closed";
}

export interface EncounterRewardClaimRow {
  claim_id: string;
  engagement_id: string;
  encounter_id: string;
  wallet_address: string;
  claim_kind: "reward_bundle";
  status: "reserved" | "granted" | "voided";
  reward_preview: {
    xp?: number;
    reputation?: number;
    moneyUsd?: number;
    label?: string;
  };
  created_at: string | Date;
  granted_at: string | Date | null;
  voided_at: string | Date | null;
  expires_at: string | Date | null;
}

interface EncounterTemplate {
  templateKey: string;
  encounterKey: string;
  zoneId: string;
  encounterKind: EncounterKind;
  difficultyLabel: string | null;
  anchorLat: number;
  anchorLng: number;
  spawnTtlSec: number;
  engagementRadiusM: number;
}

export interface EncounterRuntimeProjection {
  encounterId: string;
  encounterKey: string;
  layerId: string;
  zoneId: string;
  encounterKind: EncounterKind;
  difficultyLabel: string | null;
  availabilityState: "spawnable" | "gated" | "active" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  engageable: boolean;
  gatingReasons: GatingReason[];
  distanceMeters: number | null;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  spawnableNow: boolean;
  isVisibleInSlice: boolean;
  spawnStatus: EncounterSpawnStatus;
  spawnedAt: string;
  location: {
    lat: number;
    lng: number;
  };
}

export interface ProjectedEncounterRuntimeResult {
  spawn: EncounterSpawnRow;
  zone: ZoneSummary;
  projection: EncounterRuntimeProjection;
  activeCooldown: EncounterCooldownRow | null;
  activeEngagement: EncounterEngagementRow | null;
  latestEngagement: EncounterEngagementRow | null;
  latestClaim: ClaimSummaryDTO | null;
}

export interface EncounterRuntimeReconcileResult {
  spawnedEncounterIds: string[];
  despawnedEncounterIds: string[];
  warnings: string[];
}

function toNumber(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

async function buildEncounterTemplate(
  db: DatabaseAdapter,
  layerId: string,
  zone: VisibilityZoneSummaryDTO
): Promise<EncounterTemplate> {
  const defaults = await resolveEncounterTemplateDefaults(db, {
    layerId,
    source: zone
  });

  return {
    templateKey: defaults.templateKey,
    encounterKey: `zone:${zone.zoneId}`,
    zoneId: zone.zoneId,
    encounterKind: defaults.encounterKind,
    difficultyLabel: defaults.difficultyLabel,
    anchorLat: zone.lat,
    anchorLng: zone.lng,
    spawnTtlSec: defaults.spawnTtlSec,
    engagementRadiusM: defaults.engagementRadiusM
  };
}

function makeEncounterEntityRef(encounterId: string, layerId: string) {
  return {
    entityType: "encounter" as const,
    entityId: encounterId,
    layerId
  };
}

function mapEncounterClaimRowToDto(claim: EncounterRewardClaimRow, layerId: string): ClaimSummaryDTO {
  return {
    claimId: claim.claim_id,
    claimKind: claim.claim_kind,
    sourceRef: makeEncounterEntityRef(claim.encounter_id, layerId),
    status: claim.status,
    createdAt: normalizeDbTimestamp(claim.created_at) ?? String(claim.created_at),
    grantedAt: normalizeDbTimestamp(claim.granted_at),
    voidedAt: normalizeDbTimestamp(claim.voided_at),
    expiresAt: normalizeDbTimestamp(claim.expires_at),
    rewardPreview: {
      xp: Number(claim.reward_preview.xp ?? 0),
      reputation: Number(claim.reward_preview.reputation ?? 0),
      moneyUsd: Number(claim.reward_preview.moneyUsd ?? 0),
      label: String(claim.reward_preview.label ?? "Encounter reward")
    }
  };
}

export function mapEncounterCooldownRowToDto(
  cooldown: EncounterCooldownRow,
  encounterId: string,
  layerId: string
): CooldownPatchDTO {
  return {
    ref: makeEncounterEntityRef(encounterId, layerId),
    expiresAt: normalizeDbTimestamp(cooldown.cooldown_until_at) ?? String(cooldown.cooldown_until_at),
    reason: cooldown.reason_code
  };
}

async function expireEncounterCooldowns(db: DatabaseAdapter, nowIso: string) {
  await db.query(
    `
      UPDATE encounter_runtime_cooldowns
      SET status = 'expired'
      WHERE status = 'active'
        AND cooldown_until_at <= $1::timestamptz
    `,
    [nowIso]
  );
}

async function expireEncounterEngagements(db: DatabaseAdapter, nowIso: string) {
  await db.query(
    `
      UPDATE encounter_runtime_spawns
      SET status = 'active'
      WHERE status = 'engaged'
        AND encounter_id IN (
          SELECT encounter_id
          FROM encounter_engagements
          WHERE status = 'active'
            AND expires_at IS NOT NULL
            AND expires_at <= $1::timestamptz
        )
    `,
    [nowIso]
  );

  await db.query(
    `
      UPDATE encounter_engagements
      SET status = 'expired',
          closed_at = $1::timestamptz
      WHERE status = 'active'
        AND expires_at IS NOT NULL
        AND expires_at <= $1::timestamptz
    `,
    [nowIso]
  );
}

async function listActiveEncounterCooldowns(
  db: DatabaseAdapter,
  layerId: string,
  walletAddress: string
): Promise<Map<string, EncounterCooldownRow>> {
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
      WHERE layer_id = $1
        AND wallet_address = $2
        AND status = 'active'
      ORDER BY cooldown_until_at DESC
    `,
    [layerId, walletAddress]
  );

  return new Map(result.rows.map((row) => [row.encounter_key, row]));
}

async function loadStakeUsd(db: DatabaseAdapter, walletAddress?: string): Promise<number> {
  if (!walletAddress) {
    return 0;
  }

  const result = await db.query<{ staked_usd: string | number }>(
    `
      SELECT staked_usd
      FROM staking_positions
      WHERE wallet_address = $1
    `,
    [walletAddress]
  );

  return result.rows[0] ? Number(result.rows[0].staked_usd) : 0;
}

async function loadEncounterZoneTemplateSource(
  db: DatabaseAdapter,
  zoneId: string
): Promise<{
  name: string;
  zoneKind: "standard" | "event" | "staker_gate";
  lootTier: "low" | "medium" | "high";
  radius: number;
} | null> {
  const result = await db.query<{
    name: string;
    zone_kind: "standard" | "event" | "staker_gate";
    loot_tier: "low" | "medium" | "high";
    radius: string | number;
  }>(
    `
      SELECT name, zone_kind, loot_tier, radius
      FROM zones
      WHERE zone_id = $1
      LIMIT 1
    `,
    [zoneId]
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    name: row.name,
    zoneKind: row.zone_kind,
    lootTier: row.loot_tier,
    radius: Number(row.radius)
  };
}

function toVisibilityZone(zone: ZoneSummary, stakeUsd: number): VisibilityZoneSummaryDTO {
  const gatingReasons: GatingReason[] = [
    ...(!zone.isLive ? (["zone_inactive"] as const) : []),
    ...(zone.minStakeUsd > stakeUsd ? (["stake_required"] as const) : [])
  ];

  return {
    zoneId: zone.zoneId,
    name: zone.name,
    slug: zone.slug,
    placeRef: zone.placeId
      ? {
          entityType: "place",
          entityId: zone.placeId
        }
      : null,
    lat: zone.latitude,
    lng: zone.longitude,
    radius: zone.radius,
    lifecycle: zone.lifecycle,
    isLive: zone.isLive,
    sizeTier: zone.sizeTier,
    zoneKind: zone.zoneKind,
    questCount: zone.quests.length,
    lootTier: zone.lootTier,
    distanceMeters: zone.distanceMeters ?? null,
    status: zone.status ?? null,
    gating: {
      isGated: gatingReasons.length > 0,
      reasons: gatingReasons,
      unlockHint: gatingReasons.includes("stake_required")
        ? `Stake at least $${zone.minStakeUsd.toFixed(0)} to fully engage this zone.`
        : gatingReasons.includes("zone_inactive")
          ? "This zone is not currently live."
          : null
    },
    affordances: {
      canOpen: true,
      canTrack: true,
      canEngage: false,
      canResolve: false,
      canClaim: false,
      canAbandon: false,
      canNavigate: true,
      canFollow: false,
      canReview: true
    }
  };
}

async function listActiveEncounterSpawns(
  db: DatabaseAdapter,
  layerId: string,
  walletAddress: string
): Promise<EncounterSpawnRow[]> {
  const result = await db.query<EncounterSpawnRow>(
    `
      SELECT
        encounter_spawn_id,
        encounter_id,
        encounter_key,
        layer_id,
        source_zone_id,
        wallet_address,
        encounter_kind,
        difficulty_label,
        anchor_latitude,
        anchor_longitude,
        spawn_cell_code,
        spawn_dedup_key,
        spawned_at,
        visible_until_at,
        last_seen_at,
        despawned_at,
        status
      FROM encounter_runtime_spawns
      WHERE layer_id = $1
        AND wallet_address = $2
        AND status IN ('active', 'engaged')
      ORDER BY spawned_at DESC
    `,
    [layerId, walletAddress]
  );

  return result.rows;
}

export async function getEncounterSpawnById(
  db: DatabaseAdapter,
  encounterId: string
): Promise<EncounterSpawnRow | null> {
  const result = await db.query<EncounterSpawnRow>(
    `
      SELECT
        encounter_spawn_id,
        encounter_id,
        encounter_key,
        layer_id,
        source_zone_id,
        wallet_address,
        encounter_kind,
        difficulty_label,
        anchor_latitude,
        anchor_longitude,
        spawn_cell_code,
        spawn_dedup_key,
        spawned_at,
        visible_until_at,
        last_seen_at,
        despawned_at,
        status
      FROM encounter_runtime_spawns
      WHERE encounter_id = $1
      LIMIT 1
    `,
    [encounterId]
  );

  return result.rows[0] ?? null;
}

export async function getActiveEncounterEngagement(
  db: DatabaseAdapter,
  encounterId: string,
  walletAddress: string
): Promise<EncounterEngagementRow | null> {
  const result = await db.query<EncounterEngagementRow>(
    `
      SELECT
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
      FROM encounter_engagements
      WHERE encounter_id = $1
        AND wallet_address = $2
        AND status = 'active'
      ORDER BY started_at DESC
      LIMIT 1
    `,
    [encounterId, walletAddress]
  );

  return result.rows[0] ?? null;
}

export async function getEncounterEngagementByClientRequestId(
  db: DatabaseAdapter,
  walletAddress: string,
  clientRequestId: string
): Promise<EncounterEngagementRow | null> {
  const result = await db.query<EncounterEngagementRow>(
    `
      SELECT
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
      FROM encounter_engagements
      WHERE wallet_address = $1
        AND client_request_id = $2
      ORDER BY started_at DESC
      LIMIT 1
    `,
    [walletAddress, clientRequestId]
  );

  return result.rows[0] ?? null;
}

export async function getEncounterEngagementById(
  db: DatabaseAdapter,
  engagementId: string
): Promise<EncounterEngagementRow | null> {
  const result = await db.query<EncounterEngagementRow>(
    `
      SELECT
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
      FROM encounter_engagements
      WHERE engagement_id = $1
      LIMIT 1
    `,
    [engagementId]
  );

  return result.rows[0] ?? null;
}

export async function getLatestEncounterEngagement(
  db: DatabaseAdapter,
  encounterId: string,
  walletAddress: string
): Promise<EncounterEngagementRow | null> {
  const result = await db.query<EncounterEngagementRow>(
    `
      SELECT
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
      FROM encounter_engagements
      WHERE encounter_id = $1
        AND wallet_address = $2
      ORDER BY started_at DESC
      LIMIT 1
    `,
    [encounterId, walletAddress]
  );

  return result.rows[0] ?? null;
}

export async function createEncounterCooldown(
  db: DatabaseAdapter,
  input: {
    encounterKey: string;
    layerId: string;
    zoneId: string;
    walletAddress: string;
    sourceSpawnId: string | null;
    reasonCode: string;
    cooldownUntilAt: string;
  }
) {
  const existing = await db.query<EncounterCooldownRow>(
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
    [input.encounterKey, input.walletAddress]
  );

  if (existing.rowCount && existing.rows[0]) {
    return existing.rows[0];
  }

  const result = await db.query<EncounterCooldownRow>(
    `
      INSERT INTO encounter_runtime_cooldowns (
        cooldown_id,
        encounter_key,
        layer_id,
        source_zone_id,
        wallet_address,
        source_spawn_id,
        reason_code,
        cooldown_until_at
      )
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7::timestamptz)
      RETURNING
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
    `,
    [
      input.encounterKey,
      input.layerId,
      input.zoneId,
      input.walletAddress,
      input.sourceSpawnId,
      input.reasonCode,
      input.cooldownUntilAt
    ]
  );

  return result.rows[0] ?? null;
}

export async function getEncounterClaimByEngagementId(
  db: DatabaseAdapter,
  engagementId: string,
  layerId: string
): Promise<ClaimSummaryDTO | null> {
  const result = await db.query<EncounterRewardClaimRow>(
    `
      SELECT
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
      FROM encounter_reward_claims
      WHERE engagement_id = $1
      LIMIT 1
    `,
    [engagementId]
  );

  return result.rows[0] ? mapEncounterClaimRowToDto(result.rows[0], layerId) : null;
}

async function markEncounterSpawnClosed(
  db: DatabaseAdapter,
  row: EncounterSpawnRow,
  input: {
    status: "despawned" | "expired";
    nowIso: string;
    cooldownReason: string;
  }
) {
  await db.query(
    `
      UPDATE encounter_runtime_spawns
      SET status = $2,
          despawned_at = $3::timestamptz,
          last_seen_at = $3::timestamptz
      WHERE encounter_spawn_id = $1
    `,
    [row.encounter_spawn_id, input.status, input.nowIso]
  );

  const templateSource = await loadEncounterZoneTemplateSource(db, row.source_zone_id);
  const templateDefaults = templateSource
    ? await resolveEncounterTemplateDefaults(db, {
        layerId: row.layer_id,
        source: templateSource
      })
    : null;
  const cooldownUntil = new Date(
    Date.parse(input.nowIso) + (templateDefaults?.cooldownDefaults.despawnSec ?? 90) * 1000
  ).toISOString();

  await createEncounterCooldown(db, {
    encounterKey: row.encounter_key,
    layerId: row.layer_id,
    zoneId: row.source_zone_id,
    walletAddress: row.wallet_address,
    sourceSpawnId: row.encounter_spawn_id,
    reasonCode: input.cooldownReason,
    cooldownUntilAt: cooldownUntil
  });
}

function buildProjection(
  zone: VisibilityZoneSummaryDTO,
  template: EncounterTemplate,
  spawn: EncounterSpawnRow,
  activeCooldown: EncounterCooldownRow | null,
  playerPosition: Coordinates | undefined
): EncounterRuntimeProjection {
  const location = {
    lat: toNumber(spawn.anchor_latitude),
    lng: toNumber(spawn.anchor_longitude)
  };
  const distanceMeters = playerPosition
    ? distanceBetween(playerPosition, {
        latitude: location.lat,
        longitude: location.lng
      })
    : null;
  const gatingReasons: GatingReason[] = [...zone.gating.reasons];

  if (activeCooldown) {
    gatingReasons.push("cooldown_active");
  }

  if (spawn.status === "resolved_success" || spawn.status === "resolved_fail") {
    gatingReasons.push(activeCooldown ? "cooldown_active" : "not_eligible");
  }

  if (distanceMeters != null && distanceMeters > template.engagementRadiusM) {
    gatingReasons.push("distance_too_far");
  }

  const uniqueReasons = [...new Set(gatingReasons)];
  const engageable = uniqueReasons.length === 0;
  const isVisibleInSlice = zone.status === "inside" || zone.status === "nearby";
  const visibilityState =
    !isVisibleInSlice
      ? "hidden"
      : spawn.status === "engaged"
        ? "engaged"
        : engageable
          ? "engageable"
          : "visible";
  const availabilityState =
    spawn.status === "despawned" || spawn.status === "expired"
      ? "expired"
      : spawn.status === "resolved_success" || spawn.status === "resolved_fail"
        ? activeCooldown
          ? "gated"
          : "expired"
      : uniqueReasons.length > 0
        ? "gated"
        : "active";

  return {
    encounterId: spawn.encounter_id,
    encounterKey: template.encounterKey,
    layerId: spawn.layer_id,
    zoneId: zone.zoneId,
    encounterKind: spawn.encounter_kind,
    difficultyLabel: spawn.difficulty_label,
    availabilityState,
    visibilityState,
    engageable,
    gatingReasons: uniqueReasons,
    distanceMeters,
    expiresAt: normalizeDbTimestamp(spawn.visible_until_at),
    cooldownUntilAt: normalizeDbTimestamp(activeCooldown?.cooldown_until_at),
    spawnableNow: false,
    isVisibleInSlice,
    spawnStatus: spawn.status,
    spawnedAt: normalizeDbTimestamp(spawn.spawned_at) ?? String(spawn.spawned_at),
    location
  };
}

export function mapEncounterProjectionToSummary(
  projection: EncounterRuntimeProjection,
  layerId: string
): VisibilityEncounterSummaryDTO {
  return {
    encounterId: projection.encounterId,
    kind: projection.encounterKind,
    location: projection.location,
    status: projection.visibilityState === "engaged" ? "engaged" : projection.engageable ? "spawned" : "visible",
    despawnsAt: projection.expiresAt,
    encounterKind: projection.encounterKind,
    spawnState:
      projection.availabilityState === "expired"
        ? "expired"
        : projection.cooldownUntilAt
          ? "cooldown"
          : "active",
    visibilityState: projection.visibilityState,
    difficultyLabel: projection.difficultyLabel,
    distanceMeters: projection.distanceMeters,
    expiresAt: projection.expiresAt,
    cooldownUntilAt: projection.cooldownUntilAt,
    engageable: projection.engageable,
    isVisibleInSlice: projection.isVisibleInSlice,
    gating: {
      isGated: projection.gatingReasons.length > 0,
      reasons: projection.gatingReasons,
      unlockHint: projection.gatingReasons.includes("stake_required")
        ? "Increase stake to engage this encounter."
        : projection.gatingReasons.includes("distance_too_far")
          ? "Move closer to engage."
          : projection.gatingReasons.includes("cooldown_active")
            ? "Encounter is cooling down."
            : null
    },
    sourceRef: {
      entityType: "zone",
      entityId: projection.zoneId,
      layerId
    }
  };
}

export async function projectEncounterVisibilitySlice(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    walletAddress?: string;
    playerPosition?: Coordinates;
    zones: VisibilityZoneSummaryDTO[];
  }
): Promise<VisibilityEncounterSummaryDTO[]> {
  if (!input.walletAddress || input.zones.length === 0) {
    return [];
  }

  const nowIso = new Date().toISOString();
  await expireEncounterCooldowns(db, nowIso);
  await expireEncounterEngagements(db, nowIso);

  const zoneById = new Map(input.zones.map((zone) => [zone.zoneId, zone]));
  const [spawns, cooldowns] = await Promise.all([
    listActiveEncounterSpawns(db, input.layerId, input.walletAddress),
    listActiveEncounterCooldowns(db, input.layerId, input.walletAddress)
  ]);

  const summaries = await Promise.all(
    spawns.map(async (spawn) => {
      const zone = zoneById.get(spawn.source_zone_id);
      if (!zone || (zone.status !== "inside" && zone.status !== "nearby")) {
        return null;
      }

      const template = await buildEncounterTemplate(db, input.layerId, zone);
      return mapEncounterProjectionToSummary(
        buildProjection(
          zone,
          template,
          spawn,
          cooldowns.get(spawn.encounter_key) ?? null,
          input.playerPosition
        ),
        input.layerId
      );
    })
  );
  const filteredSummaries = summaries
    .filter((summary): summary is VisibilityEncounterSummaryDTO => summary !== null);

  filteredSummaries.sort((left, right) => {
    const leftDistance = left.distanceMeters ?? Number.POSITIVE_INFINITY;
    const rightDistance = right.distanceMeters ?? Number.POSITIVE_INFINITY;
    return leftDistance - rightDistance;
  });

  return filteredSummaries;
}

export async function projectEncounterById(
  db: DatabaseAdapter,
  input: {
    encounterId: string;
    walletAddress?: string;
    layerId?: string;
    playerPosition?: Coordinates;
  }
): Promise<ProjectedEncounterRuntimeResult | null> {
  const nowIso = new Date().toISOString();
  await expireEncounterCooldowns(db, nowIso);
  await expireEncounterEngagements(db, nowIso);

  let spawn = await getEncounterSpawnById(db, input.encounterId);
  if (!spawn) {
    return null;
  }

  if (input.layerId && spawn.layer_id !== input.layerId) {
    return null;
  }

  const expiresAt = Date.parse(String(normalizeDbTimestamp(spawn.visible_until_at)));
  if (
    (spawn.status === "active" || spawn.status === "engaged") &&
    Number.isFinite(expiresAt) &&
    expiresAt <= Date.parse(nowIso)
  ) {
    await markEncounterSpawnClosed(db, spawn, {
      status: "expired",
      nowIso,
      cooldownReason: "encounter_expired"
    });
    spawn = await getEncounterSpawnById(db, input.encounterId);
    if (!spawn) {
      return null;
    }
  }

  const stakeUsd = await loadStakeUsd(db, input.walletAddress);
  const { zones } = await listZones(
    db,
    input.walletAddress,
    input.playerPosition,
    input.layerId ?? spawn.layer_id
  );
  const zone = zones.find((entry) => entry.zoneId === spawn.source_zone_id);
  if (!zone) {
    return null;
  }

  const zoneVisibility = toVisibilityZone(zone, stakeUsd);
  const template = await buildEncounterTemplate(db, spawn.layer_id, zoneVisibility);
  const [cooldowns, activeEngagement, latestEngagement] = await Promise.all([
    input.walletAddress
      ? listActiveEncounterCooldowns(db, spawn.layer_id, input.walletAddress)
      : Promise.resolve(new Map<string, EncounterCooldownRow>()),
    input.walletAddress
      ? getActiveEncounterEngagement(db, spawn.encounter_id, input.walletAddress)
      : Promise.resolve(null),
    input.walletAddress
      ? getLatestEncounterEngagement(db, spawn.encounter_id, input.walletAddress)
      : Promise.resolve(null)
  ]);
  const latestClaim =
    latestEngagement != null
      ? await getEncounterClaimByEngagementId(db, latestEngagement.engagement_id, spawn.layer_id)
      : null;

  return {
    spawn,
    zone,
    projection: buildProjection(
      zoneVisibility,
      template,
      spawn,
      input.walletAddress ? cooldowns.get(spawn.encounter_key) ?? null : null,
      input.playerPosition
    ),
    activeCooldown: input.walletAddress ? cooldowns.get(spawn.encounter_key) ?? null : null,
    activeEngagement,
    latestEngagement,
    latestClaim
  };
}

export async function reconcileEncounterRuntime(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    walletAddress?: string;
    playerPosition?: Coordinates;
    currentCellCode: string;
    transitionKey: string;
    didTransition: boolean;
    zones: VisibilityZoneSummaryDTO[];
  }
): Promise<EncounterRuntimeReconcileResult> {
  if (!input.walletAddress) {
    return {
      spawnedEncounterIds: [],
      despawnedEncounterIds: [],
      warnings: []
    };
  }

  const nowIso = new Date().toISOString();
  await expireEncounterCooldowns(db, nowIso);

  const zoneById = new Map(input.zones.map((zone) => [zone.zoneId, zone]));
  const [spawns, cooldowns] = await Promise.all([
    listActiveEncounterSpawns(db, input.layerId, input.walletAddress),
    listActiveEncounterCooldowns(db, input.layerId, input.walletAddress)
  ]);

  const spawnedEncounterIds: string[] = [];
  const despawnedEncounterIds: string[] = [];

  for (const spawn of spawns) {
    const zone = zoneById.get(spawn.source_zone_id);
    const expiresAt = Date.parse(String(normalizeDbTimestamp(spawn.visible_until_at)));
    const isExpired = Number.isFinite(expiresAt) && expiresAt <= Date.parse(nowIso);
    const leftSlice = !zone || (zone.status !== "inside" && zone.status !== "nearby");

    if (isExpired || leftSlice) {
      await markEncounterSpawnClosed(db, spawn, {
        status: isExpired ? "expired" : "despawned",
        nowIso,
        cooldownReason: isExpired ? "encounter_expired" : "left_visibility_slice"
      });
      despawnedEncounterIds.push(spawn.encounter_id);
      continue;
    }

    await db.query(
      `
        UPDATE encounter_runtime_spawns
        SET last_seen_at = $2::timestamptz
        WHERE encounter_spawn_id = $1
      `,
      [spawn.encounter_spawn_id, nowIso]
    );
  }

  if (!input.didTransition) {
    return {
      spawnedEncounterIds,
      despawnedEncounterIds,
      warnings: []
    };
  }

  const refreshedSpawns = await listActiveEncounterSpawns(db, input.layerId, input.walletAddress);
  const activeEncounterCount = refreshedSpawns.filter((row) => row.status === "active").length;
  if (activeEncounterCount >= MAX_VISIBLE_ACTIVE_ENCOUNTERS) {
    return {
      spawnedEncounterIds,
      despawnedEncounterIds,
      warnings: []
    };
  }

  const candidateZones = input.zones
    .filter((zone) => zone.isLive && zone.status === "inside")
    .sort((left, right) => {
      const leftDistance = left.distanceMeters ?? Number.POSITIVE_INFINITY;
      const rightDistance = right.distanceMeters ?? Number.POSITIVE_INFINITY;
      return leftDistance - rightDistance;
    });

  let spawnedCount = 0;
  for (const zone of candidateZones) {
    if (spawnedCount >= MAX_NEW_SPAWNS_PER_EVALUATION) {
      break;
    }

    const template = await buildEncounterTemplate(db, input.layerId, zone);
    const activeSpawn = refreshedSpawns.find(
      (spawn) =>
        spawn.encounter_key === template.encounterKey &&
        (spawn.status === "active" || spawn.status === "engaged")
    );
    if (activeSpawn) {
      continue;
    }

    if (cooldowns.has(template.encounterKey)) {
      continue;
    }

    const dedupKey = `${input.transitionKey}:${template.encounterKey}`;
    const existingByDedup = await db.query<EncounterSpawnRow>(
      `
        SELECT
          encounter_spawn_id,
          encounter_id,
          encounter_key,
          layer_id,
          source_zone_id,
          wallet_address,
          encounter_kind,
          difficulty_label,
          anchor_latitude,
          anchor_longitude,
          spawn_cell_code,
          spawn_dedup_key,
          spawned_at,
          visible_until_at,
          last_seen_at,
          despawned_at,
          status
        FROM encounter_runtime_spawns
        WHERE spawn_dedup_key = $1
        LIMIT 1
      `,
      [dedupKey]
    );
    if (existingByDedup.rowCount && existingByDedup.rows[0]) {
      continue;
    }

    const visibleUntilAt = new Date(Date.parse(nowIso) + template.spawnTtlSec * 1000).toISOString();
    const created = await db.query<EncounterSpawnRow>(
      `
        INSERT INTO encounter_runtime_spawns (
          encounter_spawn_id,
          encounter_id,
          encounter_key,
          layer_id,
          source_zone_id,
          wallet_address,
          encounter_kind,
          difficulty_label,
          anchor_latitude,
          anchor_longitude,
          spawn_cell_code,
          spawn_dedup_key,
          visible_until_at
        )
        VALUES (
          gen_random_uuid(),
          gen_random_uuid(),
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          $11::timestamptz
        )
        RETURNING
          encounter_spawn_id,
          encounter_id,
          encounter_key,
          layer_id,
          source_zone_id,
          wallet_address,
          encounter_kind,
          difficulty_label,
          anchor_latitude,
          anchor_longitude,
          spawn_cell_code,
          spawn_dedup_key,
          spawned_at,
          visible_until_at,
          last_seen_at,
          despawned_at,
          status
      `,
      [
        template.encounterKey,
        input.layerId,
        zone.zoneId,
        input.walletAddress,
        template.encounterKind,
        template.difficultyLabel,
        template.anchorLat,
        template.anchorLng,
        input.currentCellCode,
        dedupKey,
        visibleUntilAt
      ]
    );

    const createdSpawn = created.rows[0];
    if (createdSpawn) {
      spawnedEncounterIds.push(createdSpawn.encounter_id);
      spawnedCount += 1;
    }
  }

  return {
    spawnedEncounterIds,
    despawnedEncounterIds,
    warnings: []
  };
}
