// ---------------------------------------------------------------------------
// QuestLayer v2 – Runtime DTOs (bootstrap + cell evaluate)
// Spec ref: docs/API-DTO-SPEC-v1.md §2
// ---------------------------------------------------------------------------

import type {
  ActionAffordancesDTO,
  ClaimSummaryDTO,
  CooldownPatchDTO,
  EntityRefDTO,
  GatingStatusDTO,
  GeoPointDTO,
  GridCellSummaryDTO,
  NavigationHintsDTO,
  ResponseMetaDTO,
  RuntimeDeltaEnvelopeDTO,
  RuntimeEventEnvelopeDTO,
  UiHintsDTO,
} from "./common.js";

// ---------------------------------------------------------------------------
// Layer manifest (returned once during bootstrap)
// ---------------------------------------------------------------------------

export interface LayerManifestDTO {
  layerId: string;
  name: string;
  description: string;
  primaryHex: string;
  accentHex: string;
  mapTone: string;
  typographyFamily: string;
  zoneStyleHint: string;
  questStyleHint: string;
  avatarImageUrls: string[];
  rewardImageUrls: string[];
  cellSizeMeters: number;
  gridNamingScheme: string;
}

// ---------------------------------------------------------------------------
// Visibility slice – lightweight summaries for map/list rendering
// ---------------------------------------------------------------------------

export interface VisibilityZoneSummaryDTO {
  zoneId: string;
  name: string;
  slug: string;
  placeRef: EntityRefDTO | null;
  lat: number;
  lng: number;
  radius: number;
  lifecycle: "active" | "scheduled" | "expired";
  isLive: boolean;
  sizeTier: "S" | "M" | "L" | "XL";
  zoneKind: "standard" | "event" | "staker_gate";
  questCount: number;
  lootTier: "low" | "medium" | "high";
  distanceMeters: number | null;
  status: "inside" | "nearby" | "available" | "completed" | null;
  gating: GatingStatusDTO;
  affordances: ActionAffordancesDTO;
}

export interface VisibilityQuestSummaryDTO {
  questId: string;
  zoneId: string;
  placeRef: EntityRefDTO | null;
  title: string;
  xpReward: number;
  questCategory: "standard" | "money";
  requiredConfirmation: "AUTO" | "QUESTION" | "SCAN_QR" | "PHOTO";
  location: GeoPointDTO | null;
  isCompleted: boolean;
  isActive: boolean;
  availabilityState: "eligible" | "gated" | "completed";
  progressState: "not_started" | "completed" | "cooldown_active";
  isRepeatable: boolean;
  cooldownUntilAt: string | null;
  nextEligibleAt: string | null;
  lastCompletedAt: string | null;
  autoCompletableNow: boolean;
  distanceMeters: number | null;
  gating: GatingStatusDTO;
  affordances: ActionAffordancesDTO;
  visibilityRank: number | null;
}

export interface VisibilityEncounterSummaryDTO {
  encounterId: string;
  kind: string;
  location: GeoPointDTO;
  status: "spawned" | "visible" | "engaged";
  despawnsAt: string | null;
  encounterKind: "monster" | "anomaly" | "guardian";
  spawnState: "active" | "cooldown" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  difficultyLabel: string | null;
  distanceMeters: number | null;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  engageable: boolean;
  isVisibleInSlice: boolean;
  gating: GatingStatusDTO;
  sourceRef: EntityRefDTO | null;
}

export interface VisibilitySliceDTO {
  zones: VisibilityZoneSummaryDTO[];
  quests: VisibilityQuestSummaryDTO[];
  encounters: VisibilityEncounterSummaryDTO[];
  places: EntityRefDTO[];
}

// ---------------------------------------------------------------------------
// Profile / staking summaries (compact shapes for bootstrap & evaluate)
// ---------------------------------------------------------------------------

export interface ProfileSummaryDTO {
  walletAddress: string;
  nickname: string;
  xp: number;
  reputationScore: number;
  badges: string[];
}

export interface StakingSummaryDTO {
  stakedUsd: number;
  tier: "none" | "tier10" | "tier100";
  pendingYieldUsd: number;
  apy: number;
}

// ---------------------------------------------------------------------------
// Bootstrap response
// ---------------------------------------------------------------------------

export interface LayerBootstrapResponseDTO {
  meta: ResponseMetaDTO;
  manifest: LayerManifestDTO;
  focusCell: GridCellSummaryDTO | null;
  nearbyCells: GridCellSummaryDTO[];
  visibility: VisibilitySliceDTO;
  profile: ProfileSummaryDTO | null;
  staking: StakingSummaryDTO | null;
  navigationHints: NavigationHintsDTO;
  uiHints: UiHintsDTO;
}

// ---------------------------------------------------------------------------
// Cell evaluate request query params (GET)
// ---------------------------------------------------------------------------

export interface CellEvaluateRequestParams {
  prevCellCode?: string;
  lat?: number;
  lng?: number;
  clientSeq?: number;
  trackingMode?: "simulation" | "gps";
  includeVisibility?: boolean;
}

// ---------------------------------------------------------------------------
// Authoritative position block
// ---------------------------------------------------------------------------

export interface AuthoritativePositionDTO {
  previousCellCode: string | null;
  currentCellCode: string;
  currentCell: GridCellSummaryDTO;
  traversedCellCodes: string[];
  transitionKey: string;
  idempotentReplay: boolean;
}

// ---------------------------------------------------------------------------
// Cell evaluate response
// ---------------------------------------------------------------------------

export interface CellEvaluateResponseDTO {
  meta: ResponseMetaDTO;
  position: AuthoritativePositionDTO;
  visibility: VisibilitySliceDTO;
  events: RuntimeEventEnvelopeDTO;
  deltas: RuntimeDeltaEnvelopeDTO;
  navigationHints: NavigationHintsDTO;
  uiHints: UiHintsDTO;
}

// ---------------------------------------------------------------------------
// Dedicated v2 quest read/detail response
// ---------------------------------------------------------------------------

export interface QuestReadRuntimeDTO {
  availabilityState: "eligible" | "gated" | "completed";
  progressState: "not_started" | "completed" | "cooldown_active";
  gating: GatingStatusDTO;
  isRepeatable: boolean;
  cooldownUntilAt: string | null;
  nextEligibleAt: string | null;
  lastCompletedAt: string | null;
  autoCompletableNow: boolean;
  distanceMeters: number | null;
}

export interface QuestReadRewardPreviewDTO {
  xpReward: number;
  moneyUsd: number;
  rewardLockedTierUsd: number;
  claimHint: ClaimSummaryDTO | null;
}

export interface QuestReadDetailDTO {
  ref: EntityRefDTO;
  questId: string;
  layerId: string;
  title: string;
  description: string;
  questCategory: "standard" | "money";
  requiredConfirmation: "AUTO" | "QUESTION" | "SCAN_QR" | "PHOTO";
  xpReward: number;
  creatorWalletAddress: string | null;
  creatorNickname: string | null;
  imageUrl: string | null;
  location: GeoPointDTO | null;
  zoneRef: EntityRefDTO | null;
  placeRef: EntityRefDTO | null;
  routeRef: EntityRefDTO | null;
  rewardPreview: QuestReadRewardPreviewDTO;
  runtime: QuestReadRuntimeDTO;
  createdAt: string;
}

export interface QuestReadSummaryDTO {
  ref: EntityRefDTO;
  questId: string;
  layerId: string;
  title: string;
  questCategory: "standard" | "money";
  requiredConfirmation: "AUTO" | "QUESTION" | "SCAN_QR" | "PHOTO";
  xpReward: number;
  creatorNickname: string | null;
  imageUrl: string | null;
  location: GeoPointDTO | null;
  zoneRef: EntityRefDTO | null;
  placeRef: EntityRefDTO | null;
  rewardPreview: QuestReadRewardPreviewDTO;
  runtime: QuestReadRuntimeDTO;
  createdAt: string;
}

export interface V2QuestReadResponseDTO {
  meta: ResponseMetaDTO;
  quest: QuestReadDetailDTO;
}

export interface V2QuestListResponseDTO {
  meta: ResponseMetaDTO;
  count: number;
  quests: QuestReadSummaryDTO[];
}

export interface RouteCheckpointSummaryDTO {
  ref: EntityRefDTO;
  checkpointId: string;
  checkpointOrder: number;
  name: string;
  location: GeoPointDTO;
  radiusMeters: number;
  placeRef: EntityRefDTO | null;
  zoneRef: EntityRefDTO | null;
  status: "pending" | "next" | "completed";
  distanceMeters: number | null;
}

export interface RouteReadProgressDTO {
  progressState: "idle" | "active" | "completed" | "abandoned" | "invalidated";
  completedCheckpointCount: number;
  checkpointCount: number;
  nextCheckpointRef: EntityRefDTO | null;
  startedAt: string | null;
  lastCheckpointAt: string | null;
  completedAt: string | null;
  isActiveSelected: boolean;
}

export interface RouteReadSummaryDTO {
  ref: EntityRefDTO;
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
  createdAt: string;
}

export interface RouteReadDetailDTO extends RouteReadSummaryDTO {
  checkpoints: RouteCheckpointSummaryDTO[];
}

export interface V2RouteReadResponseDTO {
  meta: ResponseMetaDTO;
  route: RouteReadDetailDTO;
}

export interface V2RouteListResponseDTO {
  meta: ResponseMetaDTO;
  count: number;
  routes: RouteReadSummaryDTO[];
}

export interface PlaceReadSummaryDTO {
  ref: EntityRefDTO;
  placeId: string;
  slug: string;
  name: string;
  placeKind: "poi" | "landmark" | "venue" | "district_anchor" | "synthetic_anchor";
  centroid: GeoPointDTO;
  localityLabel: string | null;
  regionLabel: string | null;
  distanceMeters: number | null;
  socialMeta: PlaceSocialMetadataDTO;
  linkedCounts: {
    zones: number;
    quests: number;
  };
  createdAt: string;
}

export interface PlaceFollowableSummaryDTO {
  enabled: boolean;
  slug: string | null;
  followerCount: number | null;
  recentActivityAt: string | null;
}

export interface PlaceActivitySummaryDTO {
  recentActivityAt: string | null;
  postCount: number | null;
  collectionCount: number | null;
  topicSlugs: string[];
}

export interface PlaceLatestMediaPreviewDTO {
  mediaKind: "image" | "video" | null;
  url: string | null;
  thumbnailUrl: string | null;
}

export interface PlaceFollowableOverlayDTO {
  followerCount: number | null;
  recentActivityAt: string | null;
  postCount: number | null;
  collectionCount: number | null;
  latestMediaPreview: PlaceLatestMediaPreviewDTO | null;
  curatorRefs: EntityRefDTO[];
  hasExternalFeed: boolean | null;
  externalSurfaceHints: string[];
  source: string | null;
  updatedAt: string | null;
}

export interface PlaceSocialMetadataDTO {
  followable: PlaceFollowableSummaryDTO;
  syncOrigin: string | null;
  externalRefs: Record<string, unknown>;
  coverImageUrl: string | null;
  activitySummary: PlaceActivitySummaryDTO | null;
  overlay: PlaceFollowableOverlayDTO | null;
}

export interface PlaceReadLinkedZoneDTO {
  ref: EntityRefDTO;
  zoneId: string;
  layerId: string;
  name: string;
  slug: string;
  zoneKind: "standard" | "event" | "staker_gate";
}

export interface PlaceReadLinkedQuestDTO {
  ref: EntityRefDTO;
  questId: string;
  layerId: string;
  title: string;
  zoneRef: EntityRefDTO | null;
}

export interface PlaceReadDetailDTO extends PlaceReadSummaryDTO {
  description: string | null;
  displayGeometryGeoJson: Record<string, unknown> | null;
  relatedZones: PlaceReadLinkedZoneDTO[];
  relatedQuests: PlaceReadLinkedQuestDTO[];
}

export interface V2PlaceReadResponseDTO {
  meta: ResponseMetaDTO;
  place: PlaceReadDetailDTO;
}

export interface V2PlaceListResponseDTO {
  meta: ResponseMetaDTO;
  count: number;
  places: PlaceReadSummaryDTO[];
}

export interface ZoneReadTimingDTO {
  lifecycle: "active" | "scheduled" | "expired";
  startsAt: string | null;
  endsAt: string | null;
  timeRemainingSec: number | null;
}

export interface ZoneReadRuntimeDTO {
  availabilityState: "active" | "gated" | "inactive";
  presenceState: "inside" | "nearby" | "outside" | "completed";
  gating: GatingStatusDTO;
  distanceMeters: number | null;
}

export interface ZoneReadLootPreviewDTO {
  lootTier: "low" | "medium" | "high";
  lootTable: string[];
  dropRatePct: number;
  pinXpTotal: number;
}

export interface ZoneReadSummaryDTO {
  ref: EntityRefDTO;
  zoneId: string;
  layerId: string;
  name: string;
  slug: string;
  zoneKind: "standard" | "event" | "staker_gate";
  placeRef: EntityRefDTO | null;
  location: GeoPointDTO;
  radius: number;
  sizeTier: "S" | "M" | "L" | "XL";
  timing: ZoneReadTimingDTO;
  runtime: ZoneReadRuntimeDTO;
  lootPreview: ZoneReadLootPreviewDTO;
  activeQuestCount: number;
  visibleEncounterCount: number;
  createdAt: string;
}

export interface ZoneReadDetailDTO extends ZoneReadSummaryDTO {
  linkedQuests: QuestReadSummaryDTO[];
  linkedEncounters: VisibilityEncounterSummaryDTO[];
}

export interface V2ZoneReadResponseDTO {
  meta: ResponseMetaDTO;
  zone: ZoneReadDetailDTO;
}

export interface V2ZoneListResponseDTO {
  meta: ResponseMetaDTO;
  count: number;
  zones: ZoneReadSummaryDTO[];
}

export interface EncounterEngagementDTO {
  engagementId: string;
  encounterId: string;
  layerId: string;
  walletAddress: string;
  status: "active" | "expired" | "closed";
  engagementRevision: string;
  outcomeStatus: "pending" | "success" | "fail";
  startedAt: string;
  expiresAt: string | null;
  resolvedAt: string | null;
}

export interface EncounterPromptDTO {
  promptKind: "riddle_question";
  promptText: string;
  hintText: string | null;
  answerFormat: "free_text";
}

export interface EncounterOutcomeDTO {
  outcome: "success" | "fail";
  resolvedAt: string;
  answerSubmitted: string | null;
  failCount: number;
  rewardClaim: ClaimSummaryDTO | null;
  cooldownUntilAt: string | null;
}

export interface EncounterReadRuntimeDTO {
  availabilityState: "gated" | "active" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  engageable: boolean;
  gating: GatingStatusDTO;
  distanceMeters: number | null;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  spawnStatus: "active" | "engaged" | "despawned" | "expired";
  isVisibleInSlice: boolean;
}

export interface EncounterReadDetailDTO {
  ref: EntityRefDTO;
  encounterId: string;
  layerId: string;
  sourceRef: EntityRefDTO | null;
  encounterKind: "monster" | "anomaly" | "guardian";
  difficultyLabel: string | null;
  location: GeoPointDTO;
  runtime: EncounterReadRuntimeDTO;
  activeEngagement: EncounterEngagementDTO | null;
  activePrompt: EncounterPromptDTO | null;
  latestOutcome: EncounterOutcomeDTO | null;
  spawnedAt: string;
}

export interface V2EncounterReadResponseDTO {
  meta: ResponseMetaDTO;
  encounter: EncounterReadDetailDTO;
}

export interface V2EncounterListResponseDTO {
  meta: ResponseMetaDTO;
  count: number;
  encounters: VisibilityEncounterSummaryDTO[];
}

export interface EncounterEngageResponseDTO {
  meta: ResponseMetaDTO;
  encounter: EncounterReadDetailDTO;
  engagement: EncounterEngagementDTO;
  prompt: EncounterPromptDTO;
}

export interface EncounterResolveResponseDTO {
  meta: ResponseMetaDTO;
  outcome: "success" | "fail";
  encounter: EncounterReadDetailDTO;
  engagement: EncounterEngagementDTO;
  profileOverlayDelta: RuntimeDeltaEnvelopeDTO["profileOverlayDelta"];
  rewardClaims: ClaimSummaryDTO[];
  cooldownsStarted: CooldownPatchDTO[];
}
