import type {
  EntityRefDTO,
  GatingStatusDTO,
  EncounterEngagementDTO,
  EncounterOutcomeDTO,
  EncounterPromptDTO,
  RouteReadProgressDTO,
  PlaceReadSummaryDTO,
  VisibilityEncounterSummaryDTO
} from "../../../shared/dto";

export type ConfirmationType = "AUTO" | "QUESTION" | "SCAN_QR" | "PHOTO";
export type TrackingMode = "simulation" | "gps";
export type LootTier = "low" | "medium" | "high";
export type PanelId =
  | "map"
  | "explore"
  | "zone"
  | "quest"
  | "staking"
  | "profile"
  | "messages"
  | "create"
  | "settings";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface MapPlayerPresence {
  playerId: string;
  walletAddress?: string | null;
  nickname: string;
  latitude: number;
  longitude: number;
  heading: number;
  pulse: number;
  /** Optional avatar for UI / future map markers */
  avatarImageUrl?: string | null;
}

export interface QuestSummary {
  questId: string;
  layerId: string;
  zoneId: string;
  zoneRef?: EntityRefDTO | null;
  placeRef?: EntityRefDTO | null;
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
  runtimeAvailabilityState?: "eligible" | "gated" | "completed";
  runtimeProgressState?: "not_started" | "completed" | "cooldown_active";
  gating?: GatingStatusDTO;
  isRepeatable?: boolean;
  cooldownUntilAt?: string | null;
  nextEligibleAt?: string | null;
  lastCompletedAt?: string | null;
  autoCompletableNow?: boolean;
  runtimeDistanceMeters?: number | null;
  placeSummary?: PlaceReadSummaryDTO | null;
}

export interface ZoneSummary {
  zoneId: string;
  layerId: string;
  placeRef?: EntityRefDTO | null;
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
  sizeTier?: "S" | "M" | "L" | "XL";
  dropRatePct?: number;
  minStakeUsd?: number;
  zoneKind?: "standard" | "event" | "staker_gate";
  distanceMeters?: number;
  status?: "inside" | "nearby" | "available" | "completed";
  runtimeAvailabilityState?: "active" | "gated" | "inactive";
  gating?: GatingStatusDTO;
  activeQuestCount?: number;
  visibleEncounterCount?: number;
  linkedEncounters?: VisibilityEncounterSummaryDTO[];
  placeSummary?: PlaceReadSummaryDTO | null;
  quests: QuestSummary[];
  /** XP from quest pins inside zone boundary (server) */
  pinXpTotal?: number;
  /** Optional emoji or short label for 3D zone marker texture (future API) */
  poiGlyph?: string | null;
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

export interface ZoneDetails extends ZoneSummary {
  reviews: ReviewRecord[];
  reviewStats: {
    averageRating: number;
    reviewCount: number;
  };
}

export interface QuestDetailsResponse {
  quest: QuestSummary;
  zone: ZoneSummary;
}

export interface EncounterSummary {
  encounterId: string;
  layerId: string;
  sourceRef: EntityRefDTO | null;
  encounterKind: "monster" | "anomaly" | "guardian";
  difficultyLabel: string | null;
  latitude: number;
  longitude: number;
  availabilityState?: "gated" | "active" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  engageable: boolean;
  gating: GatingStatusDTO;
  distanceMeters: number | null;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  spawnStatus: "active" | "engaged" | "despawned" | "expired" | "cooldown";
  isVisibleInSlice: boolean;
  status?: VisibilityEncounterSummaryDTO["status"];
  despawnsAt?: string | null;
}

export interface EncounterDetails extends EncounterSummary {
  activeEngagement: EncounterEngagementDTO | null;
  activePrompt: EncounterPromptDTO | null;
  latestOutcome: EncounterOutcomeDTO | null;
  spawnedAt: string | null;
}

export interface RouteCheckpointSummary {
  checkpointId: string;
  checkpointOrder: number;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  placeRef: EntityRefDTO | null;
  zoneRef: EntityRefDTO | null;
  status: "pending" | "next" | "completed";
  distanceMeters: number | null;
}

export interface RouteSummary {
  routeId: string;
  layerId: string;
  name: string;
  slug: string;
  routeKind: "linear" | "loop" | "tour";
  placeRef: EntityRefDTO | null;
  zoneRef: EntityRefDTO | null;
  checkpointCount: number;
  estimatedDurationMin: number | null;
  distanceToStartMeters: number | null;
  progress: RouteReadProgressDTO;
}

export interface RouteDetails extends RouteSummary {
  checkpoints: RouteCheckpointSummary[];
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

export interface XpLogRecord {
  xpLogId: string;
  walletAddress: string;
  amount: number;
  reason: string;
  questId: string | null;
  relatedWalletAddress: string | null;
  createdAt: string;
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

export interface MessageRecord {
  messageId: string;
  fromAddress: string;
  toAddress: string;
  encryptedContent: string;
  createdAt: string;
}

export interface MessageThreadResponse {
  count: number;
  messages: MessageRecord[];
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

export interface LayerWorldResponse {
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
    /** Quests with pins away from zone hub — complete at pin location */
    standaloneQuests?: QuestSummary[];
    zoneGeometries: ZoneGeometryRecord[];
  };
}
