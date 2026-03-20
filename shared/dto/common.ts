// ---------------------------------------------------------------------------
// QuestLayer v2 – Shared DTO building-blocks
// Spec ref: docs/API-DTO-SPEC-v1.md §1
// ---------------------------------------------------------------------------

/** Generic typed reference to any addressable entity. */
export interface EntityRefDTO {
  entityType:
    | "place"
    | "zone"
    | "quest"
    | "route"
    | "route_checkpoint"
    | "encounter"
    | "grid_cell"
    | "profile"
    | "layer";
  entityId: string;
  layerId?: string;
  revision?: number;
}

/** Latitude / longitude pair. */
export interface GeoPointDTO {
  lat: number;
  lng: number;
}

/** Standard response metadata block (every v2 response). */
export interface ResponseMetaDTO {
  serverTime: string;
  evalId: string | null;
  layerId: string;
  /** Client sequence number echoed back for ordering. */
  clientSeqEcho: number | null;
  warnings: string[];
}

/** What the player can do right now with an entity. */
export interface ActionAffordancesDTO {
  canOpen: boolean;
  canTrack: boolean;
  canEngage: boolean;
  canResolve: boolean;
  canClaim: boolean;
  canAbandon: boolean;
  canNavigate: boolean;
  canFollow: boolean;
  canReview: boolean;
}

export type GatingReason =
  | "level_too_low"
  | "cooldown_active"
  | "prerequisite_incomplete"
  | "zone_inactive"
  | "distance_too_far"
  | "stake_required"
  | "already_completed"
  | "capacity_full"
  | "not_eligible";

export interface GatingStatusDTO {
  isGated: boolean;
  reasons: GatingReason[];
  unlockHint: string | null;
}

// ---------------------------------------------------------------------------
// Event / Delta / Error envelopes
// ---------------------------------------------------------------------------

export type RuntimeEventKind =
  | "cell_entered"
  | "cell_exited"
  | "zone_entered"
  | "zone_exited"
  | "zone_became_visible"
  | "zone_became_gated"
  | "quest_became_visible"
  | "quest_became_eligible"
  | "quest_available"
  | "quest_completed"
  | "encounter_spawned"
  | "encounter_despawned"
  | "encounter_resolved"
  | "route_checkpoint_reached"
  | "reward_granted"
  | "level_up"
  | "cooldown_started"
  | "cooldown_expired";

export interface RuntimeEventDTO {
  eventId: string;
  kind: RuntimeEventKind;
  ref: EntityRefDTO | null;
  message: string | null;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface RuntimeEventEnvelopeDTO {
  events: RuntimeEventDTO[];
  /** Monotonic sequence for client-side ordering. */
  seq: number;
}

export interface RuntimeDeltaEnvelopeDTO {
  zoneProgressPatches: ZoneProgressPatchDTO[];
  questProgressPatches: QuestProgressPatchDTO[];
  routeProgressPatches: RouteProgressPatchDTO[];
  encounterProgressPatches: EncounterProgressPatchDTO[];
  profileOverlayDelta: LayerProfileOverlayDeltaPatchDTO | null;
}

export interface ApiErrorResponseDTO {
  error: string;
  code: string;
  details: Record<string, unknown> | null;
  retryable: boolean;
}

// ---------------------------------------------------------------------------
// Grid / Navigation / UI hints
// ---------------------------------------------------------------------------

export interface GridCellSummaryDTO {
  cellCode: string;
  gridX: number;
  gridY: number;
  centerLat: number;
  centerLng: number;
  sizeMeters: number;
  generatedName: string;
  distanceMeters: number | null;
}

export interface NavigationHintsDTO {
  suggestedBearing: number | null;
  nearestPointOfInterest: EntityRefDTO | null;
  distanceToNearest: number | null;
  activeRouteNextCheckpoint: EntityRefDTO | null;
}

export interface UiHintsDTO {
  showCellGrid: boolean;
  showEncounterRadar: boolean;
  showRouteOverlay: boolean;
  toastMessage: string | null;
  badgeAwarded: string | null;
}

// ---------------------------------------------------------------------------
// Progress patch DTOs
// ---------------------------------------------------------------------------

export interface ZoneProgressPatchDTO {
  zoneId: string;
  status: "entered" | "exited" | "active" | "completed" | "expired";
  questsAvailable: number;
  questsCompleted: number;
  xpEarned: number;
}

export interface QuestProgressPatchDTO {
  questId: string;
  status: "available" | "in_progress" | "completed" | "failed" | "expired" | "gated";
  completionPct: number;
  xpAwarded: number;
  rewardClaimed: boolean;
}

export interface RouteProgressPatchDTO {
  routeId: string;
  status: "idle" | "active" | "completed" | "abandoned" | "invalidated";
  checkpointsReached: number;
  checkpointsTotal: number;
  elapsedSec: number;
}

export interface EncounterProgressPatchDTO {
  encounterId: string;
  status: "spawned" | "visible" | "engaged" | "resolved_success" | "resolved_fail" | "despawned";
  cooldownUntil: string | null;
}

// ---------------------------------------------------------------------------
// Profile overlay delta
// ---------------------------------------------------------------------------

export interface LayerProfileOverlayDeltaPatchDTO {
  xpDelta: number;
  reputationDelta: number;
  newBadges: string[];
  cooldownsChanged: CooldownPatchDTO[];
  cooldownsStarted: CooldownPatchDTO[];
  claimsAdded: ClaimSummaryDTO[];
  claimsUpdated: ClaimSummaryDTO[];
  rewardsGranted: RewardGrantDTO[];
}

export interface CooldownPatchDTO {
  ref: EntityRefDTO;
  expiresAt: string;
  reason: string;
}

export interface RewardGrantDTO {
  rewardId: string;
  kind: "xp" | "badge" | "item" | "currency";
  amount: number;
  label: string;
}

export interface ClaimRewardPreviewDTO {
  xp: number;
  reputation: number;
  moneyUsd: number;
  label: string;
}

export interface ClaimSummaryDTO {
  claimId: string;
  claimKind: "reward_bundle";
  sourceRef: EntityRefDTO;
  status: "reserved" | "granted" | "voided";
  createdAt: string;
  grantedAt: string | null;
  voidedAt: string | null;
  expiresAt: string | null;
  rewardPreview: ClaimRewardPreviewDTO;
}
