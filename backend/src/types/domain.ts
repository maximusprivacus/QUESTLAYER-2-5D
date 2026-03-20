import type { ClaimSummaryDTO, GatingReason } from "../../../shared/dto/index.js";

export type ConfirmationType = "AUTO" | "QUESTION" | "SCAN_QR" | "PHOTO";
export type LootTier = "low" | "medium" | "high";

export interface QueryResultLike<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface DatabaseAdapter {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResultLike<T>>;
}

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface UserProfile {
  walletAddress: string;
  nickname: string;
  xp: number;
  reputationScore: number;
  messagesPublicKey: string;
  createdAt: string;
  bio?: string;
  badges?: string[];
}

export interface QuestSummary {
  questId: string;
  layerId: string;
  zoneId: string;
  placeId?: string | null;
  creatorWalletAddress: string | null;
  title: string;
  description: string;
  xpReward: number;
  questCategory: "standard" | "money";
  rewardUsdTier0: number;
  rewardUsdTier10: number;
  rewardUsdTier100: number;
  resolvedRewardUsd: number;
  rewardLockedTierUsd: number;
  requiredConfirmation: ConfirmationType;
  validationPayload: Record<string, unknown>;
  locationLatitude?: number | null;
  locationLongitude?: number | null;
  locationRadiusMeters?: number | null;
  imageUrl?: string | null;
  requireCheckpointOrder?: boolean;
  maxCheckpointGapSec?: number | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  completedByUser?: boolean;
  creatorNickname?: string | null;
  runtime?: QuestRuntimeReadModel;
}

export interface QuestRuntimeReadModel {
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
}

export interface ZoneSummary {
  zoneId: string;
  layerId: string;
  placeId?: string | null;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  radius: number;
  lootScore: number;
  lootTier: LootTier;
  lootTable: string[];
  shapeSeed: number;
  isTemporary: boolean;
  activeFrom: string | null;
  activeUntil: string | null;
  lifecycle: "active" | "scheduled" | "expired";
  startsInSeconds: number | null;
  endsInSeconds: number | null;
  isLive: boolean;
  eventTag: string | null;
  district: string | null;
  createdAt: string;
  sizeTier: "S" | "M" | "L" | "XL";
  dropRatePct: number;
  minStakeUsd: number;
  zoneKind: "standard" | "event" | "staker_gate";
  distanceMeters?: number;
  status?: "inside" | "nearby" | "available" | "completed";
  quests: QuestSummary[];
  /** Sum of XP from quest pins that fall inside this zone boundary */
  pinXpTotal?: number;
}

export interface PlaceSummary {
  placeId: string;
  placeKey: string;
  slug: string;
  name: string;
  placeKind: "poi" | "landmark" | "venue" | "district_anchor" | "synthetic_anchor";
  latitude: number;
  longitude: number;
  localityLabel: string | null;
  regionLabel: string | null;
  description: string | null;
  displayGeometryGeoJson: Record<string, unknown> | null;
  followableEnabled: boolean;
  followableSlug: string | null;
  syncOrigin: string | null;
  externalRefsJson: Record<string, unknown> | null;
  coverImageUrl: string | null;
  activitySummaryJson: Record<string, unknown> | null;
  isEnabled: boolean;
  createdAt: string;
}

export interface RouteCheckpointSummary {
  checkpointId: string;
  routeId: string;
  checkpointOrder: number;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  placeId?: string | null;
  zoneId?: string | null;
  createdAt: string;
}

export interface RouteSummary {
  routeId: string;
  layerId: string;
  placeId?: string | null;
  zoneId?: string | null;
  name: string;
  slug: string;
  routeKind: "linear" | "loop" | "tour";
  estimatedDurationMin: number | null;
  isEnabled: boolean;
  createdAt: string;
  checkpoints: RouteCheckpointSummary[];
}

export interface ReviewRecord {
  reviewId: string;
  questId: string | null;
  zoneId: string | null;
  walletAddress: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  nickname?: string;
}

export interface ProfileOverview {
  profile: UserProfile;
  staking: StakingOverview;
  recentRewardEvents: RewardEvent[];
  completedQuestIds: string[];
  recentXpLog: XpLogRecord[];
  knownPlayers: UserProfile[];
  activeCreatedQuests: QuestSummary[];
}

export interface XpLogRecord {
  xpLogId: string;
  walletAddress: string;
  amount: number;
  reason: string;
  questId: string | null;
  relatedWalletAddress: string | null;
  createdAt: string;
}

export interface MessageRecord {
  messageId: string;
  fromAddress: string;
  toAddress: string;
  encryptedContent: string;
  createdAt: string;
}

export interface StakingOverview {
  walletAddress: string;
  apy: number;
  stakedUsd: number;
  pendingYieldUsd: number;
  totalWithdrawnUsd: number;
  totalQuestRewardsUsd: number;
  tier: "none" | "tier10" | "tier100";
  nextTierUsd: number | null;
  updatedAt: string;
}

export interface RewardEvent {
  rewardEventId: string;
  walletAddress: string;
  source: string;
  questId: string | null;
  amountUsd: number;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface LayerDefinition {
  layerId: string;
  name: string;
  description: string;
  typographyFamily: string;
  primaryHex: string;
  accentHex: string;
  mapTone: string;
  zoneStyleHint: string;
  questStyleHint: string;
  avatarImageUrls: string[];
  rewardImageUrls: string[];
  createdAt: string;
}

export interface ZoneGeometryRecord {
  geometryId: string;
  zoneId: string;
  geometryKind: "rounded_seed" | "polygon";
  shapeSeed: number | null;
  polygonJson: unknown;
}

export interface GridCellRecord {
  gridCellId: string;
  layerId: string;
  gridX: number;
  gridY: number;
  centerLatitude: number;
  centerLongitude: number;
  sizeMeters: number;
  cellCode: string;
  generatedName: string;
  distanceMeters?: number;
}

export interface LayerWorldPayload {
  layer: LayerDefinition;
  world: {
    generatedAt: string;
    grid: {
      cellSizeMeters: number;
      namingScheme: string;
      focusCell: GridCellRecord | null;
      cellsPreview: GridCellRecord[];
    };
    zoneCount: number;
    questCount: number;
    zones: ZoneSummary[];
    standaloneQuests: QuestSummary[];
    zoneGeometries: ZoneGeometryRecord[];
  };
}
