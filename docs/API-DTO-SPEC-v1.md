# API DTO Spec v1

Companion to Architecture Spec v1 and `docs/GAMEPLAY-RUNTIME-SPEC-v1.md`.

Goal:
- Freeze the typed request/response contract for QuestLayer Iteration 1.
- Keep `v2` DTOs strict enough that backend and frontend can implement against the same shapes.
- Preserve MVP compatibility where useful, but optimize naming and structure for the target architecture.

Non-goals:
- No code implementation.
- No DB migrations.
- No commitment that legacy MVP endpoints must match `v2` field names.

## Status
### Decision Already Fixed
- Movement is rendered smoothly.
- Gameplay truth is cell-based.
- Entering a new cell triggers authoritative world evaluation.
- `Place` is the canonical parent for POI-based content.
- Quests support multiple scope kinds.
- Followable is place-centric metadata.
- Layers are modular projections/rules over canonical content.
- Ghost is a switchable layer specialization.
- Encounters are a real Iteration 1 subsystem.
- The MVP must survive migration.

### Recommended Default
- All `v2` field names use `camelCase`.
- All `v2` enum values use `snake_case`.
- All `v2` request/response bodies use the same DTO shapes in backend and frontend TypeScript.
- Root content DTOs use `ref: EntityRefDTO`; do not duplicate `placeId`, `zoneId`, `questId`, and similar inside the same response object.
- Summary and detail DTOs are separate types, not one giant optional-field DTO.

## 1. Shared DTO Conventions
### 1.1 Transport Naming Rules
- Field names: `camelCase`
- Query parameter names for `v2`: `camelCase`
- Path params: resource nouns remain plural in paths; variables use `:layerId`, `:cellCode`, `:routeId`
- Enum literal values: `snake_case`
- Timestamp fields: `*At`
- Revision fields: `*Revision`
- Scalar identifiers in requests: `*Id`
- Cross-entity references in responses: `ref` or `*Ref`

### Strict Rule
- `v2` transport naming wins over legacy MVP naming.
- Legacy snake_case request fields such as `wallet_address` and `layer_id` should be treated as compatibility-only, not the future contract.

### 1.2 Common DTO Building Blocks
```ts
type EntityKind =
  | "grid_cell"
  | "place"
  | "zone"
  | "quest"
  | "route"
  | "route_checkpoint"
  | "encounter"
  | "core_profile"
  | "layer_profile_overlay"
  | "claim"
  | "draft";

interface EntityRefDTO<K extends EntityKind = EntityKind> {
  kind: K;
  id: string;
  layerId: string | null;
}

interface GeoPointDTO {
  lat: number;
  lng: number;
}

interface MoneyAmountDTO {
  currencyCode: "USD";
  amount: number;
}

interface DeepLinkDTO {
  href: string;
  panel: "map" | "place" | "zone" | "quest" | "route" | "encounter" | "profile" | null;
  entityRef: EntityRefDTO | null;
}
```

### EntityRef Rules
- `EntityRefDTO` is the only generic cross-entity reference shape.
- `layerId` is:
  - the projected layer for layer-scoped entities
  - `null` for canonical non-layered entities such as `place`, `route`, and `core_profile`
- Requests may use scalar IDs for convenience.
- Responses should use `EntityRefDTO` for links between entities.

### 1.3 Revision Fields
| Field | Scope | Meaning |
|---|---|---|
| `worldRevision` | response-level | Revision of the visible canonical/projection slice used to answer the request |
| `profileOverlayRevision` | response-level | Revision of the player's layer overlay state |
| `canonicalRevision` | entity-level | Revision of canonical content identity/state |
| `projectionRevision` | entity-level | Revision of layer-projected fields returned in the DTO |
| `detailRevision` | detail-level | Revision of the detail payload |
| `draftRevision` | authoring-level | Revision of the mutable draft record |
| `engagementRevision` | encounter runtime | Revision of a specific encounter engagement state |

### Revision Rules
- Revisions are opaque strings.
- Revisions are not timestamps and must not be parsed on the client.
- Response-level revisions are used for cache invalidation and stale detection.
- Entity-level revisions are used for detail refetch and optimistic conflict detection.

### 1.4 Timestamp Rules
- All timestamps use ISO-8601 UTC strings with milliseconds.
- Use `null` when a timestamp field is applicable but currently empty.
- Recommended canonical fields:
  - `createdAt`
  - `updatedAt`
  - `publishedAt`
  - `startsAt`
  - `endsAt`
  - `expiresAt`
  - `cooldownUntilAt`
  - `serverTime`

### 1.5 Status, Gating, And Action Affordances
```ts
type LifecycleState =
  | "draft"
  | "scheduled"
  | "live"
  | "expired"
  | "disabled"
  | "archived";

type AvailabilityState =
  | "hidden"
  | "visible"
  | "gated"
  | "eligible"
  | "active"
  | "completed";

type FreshnessState =
  | "fresh"
  | "stale"
  | "invalidated"
  | "expired";

type GatingReasonCode =
  | "stake_required"
  | "cooldown_active"
  | "layer_locked"
  | "out_of_range"
  | "quest_scope_missing"
  | "encounter_not_engageable"
  | "route_not_active"
  | "review_pending"
  | "safety_blocked"
  | "not_following_place"
  | "profile_required";

interface GatingReasonDTO {
  code: GatingReasonCode;
  message: string;
  blocking: boolean;
  untilAt: string | null;
  relatedRef: EntityRefDTO | null;
}

interface GatingStatusDTO {
  isGated: boolean;
  reasons: GatingReasonDTO[];
}

interface ActionAffordancesDTO {
  canOpen: boolean;
  canTrack: boolean;
  canStart: boolean;
  canEngage: boolean;
  canResolve: boolean;
  canClaim: boolean;
  canFollow: boolean;
  canEdit: boolean;
}
```

### Representation Rules
- `expired` content is not represented by `404` if it is already known and still displayable.
- `gated` content remains visible when the layer/runtime chooses to surface it; it must carry `gating`.
- `stale` detail stays renderable but actions must reflect current affordances.

### 1.6 Summary Vs Detail DTO Rules
| Rule | Summary DTO | Detail DTO |
|---|---|---|
| Primary purpose | lists, map slices, search, evaluate visibility | full screen/detail drawer |
| Geometry | centroid or lightweight preview only | full display geometry if relevant |
| Description/body text | short preview only | full text |
| Moderation/review history | never | only if the screen truly needs it |
| Reward preview | yes | yes, with more explanation |
| Action affordances | yes | yes |
| Gating | yes | yes |
| Revision fields | `canonicalRevision`, `projectionRevision` | plus `detailRevision` |
| Runtime status | yes | yes |

### Strict Rule
- Do not create a single DTO with 50 optional fields to serve both summary and detail.

### 1.7 Pagination And Cursor Rules
```ts
interface CursorPageRequestDTO {
  limit?: number;
  cursor?: string | null;
}

interface CursorPageDTO {
  nextCursor: string | null;
  hasMore: boolean;
}
```

### Cursor Rules
- Cursors are opaque strings.
- Forward-only pagination is the default.
- `nextCursor: null` means the current page is terminal.
- Responses that are not paginated must not include `CursorPageDTO`.

### 1.8 Event Envelope Rules
```ts
type RuntimeEventKind =
  | "place_entered"
  | "place_exited"
  | "zone_entered"
  | "zone_exited"
  | "zone_became_visible"
  | "zone_became_gated"
  | "quest_became_visible"
  | "quest_became_eligible"
  | "route_checkpoint_reached"
  | "encounter_spawned"
  | "encounter_despawned"
  | "content_expired";

interface RuntimeEventEnvelopeDTO<TPayload> {
  eventId: string;
  kind: RuntimeEventKind;
  entityRef: EntityRefDTO;
  occurredAt: string;
  atCellCode: string;
  fromState: string | null;
  toState: string | null;
  reason: string;
  payload: TPayload;
}
```

### 1.9 Delta Envelope Rules
```ts
type RuntimeDeltaKind =
  | "zone_progress_changed"
  | "quest_progress_changed"
  | "route_progress_changed"
  | "encounter_progress_changed"
  | "profile_overlay_changed";

interface RuntimeDeltaEnvelopeDTO<TPatch> {
  deltaId: string;
  kind: RuntimeDeltaKind;
  entityRef: EntityRefDTO;
  occurredAt: string;
  baseRevision: string | null;
  nextRevision: string;
  patch: TPatch;
}
```

### Delta Rules
- Use typed patch objects, not `Record<string, unknown>`.
- Deltas represent committed server state changes only.
- Responses may include empty delta arrays, but not omitted delta sections when the endpoint contract expects them.

### 1.10 Error Envelope Rules
```ts
type ApiErrorCode =
  | "validation_error"
  | "auth_required"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "stale_revision"
  | "rate_limited"
  | "safety_blocked"
  | "service_unavailable"
  | "server_error";

interface FieldErrorDTO {
  fieldPath: string;
  code: string;
  message: string;
}

interface ApiErrorResponseDTO {
  error: {
    code: ApiErrorCode;
    message: string;
    retryable: boolean;
    fieldErrors: FieldErrorDTO[];
    relatedRef: EntityRefDTO | null;
    expectedRevision: string | null;
    currentRevision: string | null;
  };
  requestId: string;
  serverTime: string;
}
```

### HTTP Mapping
| Code | Typical HTTP Status |
|---|---|
| `validation_error` | `400` |
| `auth_required` | `401` |
| `forbidden` | `403` |
| `not_found` | `404` |
| `conflict` | `409` |
| `stale_revision` | `409` |
| `rate_limited` | `429` |
| `safety_blocked` | `422` |
| `service_unavailable` | `503` |
| `server_error` | `500` |

## 2. Runtime DTOs
### 2.1 Shared Runtime Blocks
```ts
interface ResponseMetaDTO {
  requestId: string;
  serverTime: string;
  layerId: string;
  worldRevision: string;
  profileOverlayRevision: string | null;
}

interface AuthoritativePositionDTO {
  cellCode: string;
  position: GeoPointDTO | null;
  accuracyM: number | null;
}

interface GridCellSummaryDTO {
  ref: EntityRefDTO<"grid_cell">;
  cellCode: string;
  gridX: number;
  gridY: number;
  isCurrent: boolean;
  isTraversed: boolean;
}

interface NavigationHintsDTO {
  activeRouteRef: EntityRefDTO<"route"> | null;
  nextCheckpointRef: EntityRefDTO<"route_checkpoint"> | null;
  suggestedTargetRef: EntityRefDTO | null;
  warningCodes: string[];
}

interface UiHintsDTO {
  focusRef: EntityRefDTO | null;
  notices: Array<{
    code: string;
    message: string;
    tone: "info" | "success" | "warning" | "error";
    relatedRef: EntityRefDTO | null;
  }>;
}
```

### 2.2 `GET /v2/layers/:layerId/bootstrap`
### Recommended Method
- `GET`

### Query DTO
```ts
interface GetLayerBootstrapRequestDTO {
  lat?: number;
  lng?: number;
  accuracyM?: number | null;
  activeRouteId?: string | null;
  knownWorldRevision?: string | null;
  knownProfileOverlayRevision?: string | null;
  include?: Array<
    "profile"
    | "overlay"
    | "visibility"
    | "cooldowns"
    | "claims"
    | "route_progress"
  >;
}
```

### Response DTO
```ts
interface LayerManifestDTO {
  layerId: string;
  displayName: string;
  description: string;
  themeKey: string;
  projectionRevision: string;
  capabilities: {
    supportsEncounters: boolean;
    supportsRoutes: boolean;
    supportsAuthoring: boolean;
    supportsStaking: boolean;
    supportsFollowables: boolean;
  };
}

interface VisibilitySliceDTO {
  sliceCenterCellCode: string | null;
  cells: GridCellSummaryDTO[];
  places: PlaceSummaryDTO[];
  zones: ZoneSummaryDTO[];
  quests: QuestSummaryDTO[];
  routes: RouteSummaryDTO[];
  encounters: EncounterSummaryDTO[];
}

interface LayerBootstrapResponseDTO {
  meta: ResponseMetaDTO;
  layer: LayerManifestDTO;
  authoritative: {
    current: AuthoritativePositionDTO | null;
  };
  coreProfile: CoreProfileSummaryDTO | null;
  layerProfileOverlay: LayerProfileOverlaySummaryDTO | null;
  visibility: VisibilitySliceDTO;
  cooldowns: CooldownDTO[];
  pendingClaims: ClaimSummaryDTO[];
  activeRouteProgress: RouteProgressDTO | null;
  navigationHints: NavigationHintsDTO;
  uiHints: UiHintsDTO;
}
```

### Bootstrap Rules
- Bootstrap is an initial snapshot, not a delta.
- Bootstrap may return empty `routes` and `encounters` arrays in MVP-compatible phases.
- Bootstrap must already use the final `v2` DTO shapes even if some data comes from legacy backend services.

### 2.3 `GET /v2/layers/:layerId/cells/:cellCode/evaluate`
### Recommended Method
- `GET`

### Query DTO
```ts
interface GetCellEvaluateRequestDTO {
  prevCellCode: string | null;
  lat: number;
  lng: number;
  accuracyM?: number | null;
  speedMps?: number | null;
  headingDeg?: number | null;
  clientSeq: number;
  activeRouteId?: string | null;
  selectedEntityRef?: EntityRefDTO | null;
  knownWorldRevision?: string | null;
  knownProfileOverlayRevision?: string | null;
}
```

### Header Contract
- `X-QL-Transition-Key: <profileId>:<layerId>:<prevCellCode>:<cellCode>:<clientSeq>`

### Response DTO
```ts
interface CellEvaluateResponseDTO {
  meta: ResponseMetaDTO & {
    evalId: string;
    transitionKey: string;
    idempotentReplay: boolean;
  };
  authoritative: {
    previousCellCode: string | null;
    currentCellCode: string;
    traversedCellCodes: string[];
    normalizedInput: boolean;
    positionUsed: AuthoritativePositionDTO;
  };
  events: {
    entered: RuntimeEventEnvelopeDTO<Record<string, never>>[];
    exited: RuntimeEventEnvelopeDTO<Record<string, never>>[];
    expired: RuntimeEventEnvelopeDTO<Record<string, never>>[];
    attention: RuntimeEventEnvelopeDTO<Record<string, never>>[];
  };
  visibility: VisibilitySliceDTO;
  encounterChanges: {
    spawned: EncounterSummaryDTO[];
    updated: EncounterSummaryDTO[];
    despawned: Array<{
      ref: EntityRefDTO<"encounter">;
      reasonCode: string;
    }>;
  };
  progressDeltas: {
    zones: RuntimeDeltaEnvelopeDTO<ZoneProgressPatchDTO>[];
    quests: RuntimeDeltaEnvelopeDTO<QuestProgressPatchDTO>[];
    routes: RuntimeDeltaEnvelopeDTO<RouteProgressPatchDTO>[];
    encounters: RuntimeDeltaEnvelopeDTO<EncounterProgressPatchDTO>[];
  };
  profileOverlayDelta: LayerProfileOverlayDeltaPatchDTO | null;
  navigationHints: NavigationHintsDTO;
  uiHints: UiHintsDTO;
}
```

### Patch Types
```ts
interface ZoneProgressPatchDTO {
  presenceState?: "outside" | "inside";
  enteredAt?: string | null;
  exitedAt?: string | null;
}

interface QuestProgressPatchDTO {
  progressState:
    | "not_started"
    | "in_progress"
    | "awaiting_resolution"
    | "completed"
    | "failed_cooldown";
  completedAt?: string | null;
  cooldownUntilAt?: string | null;
}

interface RouteProgressPatchDTO {
  progressState: "idle" | "active" | "completed" | "abandoned" | "invalidated" | "cooldown";
  completedCheckpointCount: number;
  nextCheckpointRef: EntityRefDTO<"route_checkpoint"> | null;
}

interface EncounterProgressPatchDTO {
  spawnState: "seeded" | "active" | "cooldown" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  resolutionState: "unresolved" | "success" | "fail" | "aborted";
  cooldownUntilAt?: string | null;
}
```

### 2.4 `POST /v2/layers/:layerId/encounters/:encounterId/engage`
### Request DTO
```ts
interface EncounterEngageRequestDTO {
  encounterRevision: string;
  cellCode: string;
  lat: number;
  lng: number;
  clientRequestId: string;
}
```

### Response DTO
```ts
interface EncounterPromptDTO {
  promptKind: "riddle_question";
  promptText: string;
  hintText: string | null;
  answerFormat: "free_text";
}

interface EncounterEngagementDTO {
  engagementId: string;
  engagementRevision: string;
  startedAt: string;
  expiresAt: string | null;
}

interface EncounterEngageResponseDTO {
  meta: ResponseMetaDTO;
  encounter: EncounterDetailDTO;
  engagement: EncounterEngagementDTO;
  prompt: EncounterPromptDTO;
  navigationHints: NavigationHintsDTO;
  uiHints: UiHintsDTO;
}
```

### 2.5 `POST /v2/layers/:layerId/encounters/:encounterId/resolve`
### Request DTO
```ts
interface EncounterResolveRequestDTO {
  engagementId: string;
  engagementRevision: string;
  resolutionKind: "riddle_answer";
  answer: string;
  clientRequestId: string;
}
```

### Response DTO
```ts
interface EncounterResolveResponseDTO {
  meta: ResponseMetaDTO;
  outcome: "success" | "fail";
  encounter: EncounterSummaryDTO;
  progressDeltas: {
    encounters: RuntimeDeltaEnvelopeDTO<EncounterProgressPatchDTO>[];
    quests: RuntimeDeltaEnvelopeDTO<QuestProgressPatchDTO>[];
  };
  profileOverlayDelta: LayerProfileOverlayDeltaPatchDTO | null;
  rewardClaims: ClaimSummaryDTO[];
  cooldownsStarted: CooldownDTO[];
  nextEligibleAt: string | null;
  uiHints: UiHintsDTO;
}
```

### Conflict Rule
- Stale engagement or stale encounter revision should return `ApiErrorResponseDTO` with `code: "stale_revision"`, not `outcome: "fail"`.

### 2.6 `GET /v2/layers/:layerId/routes/:routeId/progress`
### Request DTO
```ts
interface GetRouteProgressRequestDTO {}
```

### Response DTO
```ts
interface GetRouteProgressResponseDTO {
  meta: ResponseMetaDTO;
  routeRef: EntityRefDTO<"route">;
  progress: RouteProgressDTO | null;
  navigationHints: NavigationHintsDTO;
}
```

## 3. Content Summary And Detail DTOs
### 3.1 Shared Content Base Types
```ts
interface BaseSummaryDTO {
  ref: EntityRefDTO;
  title: string;
  subtitle: string | null;
  canonicalRevision: string;
  projectionRevision: string;
  lifecycleState: LifecycleState;
  availabilityState: AvailabilityState;
  freshnessState: FreshnessState;
  gating: GatingStatusDTO;
  actions: ActionAffordancesDTO;
  deepLink: DeepLinkDTO;
}

interface BaseDetailDTO extends BaseSummaryDTO {
  detailRevision: string;
  staleReasonCode: string | null;
}

interface TimingWindowDTO {
  startsAt: string | null;
  endsAt: string | null;
}

interface RewardItemDTO {
  rewardType: "xp" | "reputation" | "money" | "item" | "overlay_stat";
  label: string;
  guaranteed: boolean;
  amount: number | null;
  money: MoneyAmountDTO | null;
  probability: number | null;
}

interface RewardPreviewDTO {
  guaranteed: RewardItemDTO[];
  possibleBonus: RewardItemDTO[];
  firstCompletionBonus: RewardItemDTO[];
}
```

### 3.2 `PlaceSummaryDTO` And `PlaceDetailDTO`
```ts
interface FollowablePlaceSummaryDTO {
  isFollowable: boolean;
  isFollowing: boolean;
  followerCount: number | null;
  recentActivityAt: string | null;
}

interface PlaceSummaryDTO extends BaseSummaryDTO {
  ref: EntityRefDTO<"place">;
  placeKind: "poi" | "landmark" | "venue" | "district_anchor" | "synthetic_anchor";
  centroid: GeoPointDTO;
  regionTrail: string[];
  followable: FollowablePlaceSummaryDTO;
  linkedCounts: {
    zones: number;
    quests: number;
    routes: number;
  };
}

interface FollowablePlaceDetailDTO extends FollowablePlaceSummaryDTO {
  featuredTagSlugs: string[];
  contentCounts: {
    liveZones: number;
    liveQuests: number;
    liveRoutes: number;
  };
}

interface PlaceDetailDTO extends BaseDetailDTO {
  ref: EntityRefDTO<"place">;
  placeKind: PlaceSummaryDTO["placeKind"];
  centroid: GeoPointDTO;
  regionTrail: string[];
  description: string | null;
  sourceRefs: string[];
  displayGeometryGeoJson: object | null;
  tagSlugs: string[];
  followable: FollowablePlaceDetailDTO;
  relatedZones: ZoneSummaryDTO[];
  relatedQuests: QuestSummaryDTO[];
  relatedRoutes: RouteSummaryDTO[];
}
```

### Place Rules
- `Place` is canonical and not layer-owned.
- Layer-specific visibility or badges belong in projected fields such as `availabilityState`, `gating`, and `projectionRevision`.

### 3.3 `ZoneSummaryDTO` And `ZoneDetailDTO`
```ts
interface ZoneSummaryDTO extends BaseSummaryDTO {
  ref: EntityRefDTO<"zone">;
  zoneKind: "poi_standard" | "synthetic_event" | "route_checkpoint" | "encounter_field";
  placeRef: EntityRefDTO<"place"> | null;
  timing: TimingWindowDTO;
  presenceState: "outside" | "inside";
  distanceM: number | null;
  activeQuestCount: number;
  visibleEncounterCount: number;
}

interface ZoneDetailDTO extends BaseDetailDTO {
  ref: EntityRefDTO<"zone">;
  zoneKind: ZoneSummaryDTO["zoneKind"];
  placeRef: EntityRefDTO<"place"> | null;
  timing: TimingWindowDTO;
  presenceState: "outside" | "inside";
  displayGeometryGeoJson: object | null;
  description: string | null;
  relatedQuests: QuestSummaryDTO[];
  relatedEncounters: EncounterSummaryDTO[];
  routeCheckpointRef: EntityRefDTO<"route_checkpoint"> | null;
}
```

### 3.4 `QuestSummaryDTO` And `QuestDetailDTO`
```ts
type QuestScopeKind = "zone" | "map" | "route" | "region" | "place_pattern";

interface QuestSummaryDTO extends BaseSummaryDTO {
  ref: EntityRefDTO<"quest">;
  ownerRef: EntityRefDTO;
  primaryPlaceRef: EntityRefDTO<"place"> | null;
  scopeKind: QuestScopeKind;
  questKind: "exploration" | "route" | "encounter_linked" | "region_goal" | "place_pattern";
  progressState:
    | "not_started"
    | "in_progress"
    | "awaiting_resolution"
    | "completed"
    | "failed_cooldown";
  timing: TimingWindowDTO;
  distanceM: number | null;
  rewardPreview: RewardPreviewDTO;
}

interface QuestResolutionSpecDTO {
  resolutionKind: "auto" | "question" | "scan_qr" | "photo" | "riddle_answer";
  promptText: string | null;
  requiresOpenAction: boolean;
}

interface QuestDetailDTO extends BaseDetailDTO {
  ref: EntityRefDTO<"quest">;
  ownerRef: EntityRefDTO;
  primaryPlaceRef: EntityRefDTO<"place"> | null;
  scopeKind: QuestScopeKind;
  questKind: QuestSummaryDTO["questKind"];
  progressState: QuestSummaryDTO["progressState"];
  timing: TimingWindowDTO;
  description: string;
  rewardPreview: RewardPreviewDTO;
  resolution: QuestResolutionSpecDTO;
  zoneRef: EntityRefDTO<"zone"> | null;
  routeRef: EntityRefDTO<"route"> | null;
  nextCheckpointRef: EntityRefDTO<"route_checkpoint"> | null;
}
```

### 3.5 `RouteSummaryDTO` And `RouteDetailDTO`
```ts
interface RouteSummaryDTO extends BaseSummaryDTO {
  ref: EntityRefDTO<"route">;
  routeKind: "checkpoint_path" | "guided_walk" | "loop";
  progressState: "idle" | "active" | "completed" | "abandoned" | "invalidated" | "cooldown";
  checkpointCount: number;
  completedCheckpointCount: number;
  distanceToStartM: number | null;
  estimatedDurationMin: number | null;
}

interface RouteCheckpointSummaryDTO {
  ref: EntityRefDTO<"route_checkpoint">;
  title: string;
  orderIndex: number;
  status: "pending" | "current" | "completed";
  position: GeoPointDTO;
}

interface RouteDetailDTO extends BaseDetailDTO {
  ref: EntityRefDTO<"route">;
  routeKind: RouteSummaryDTO["routeKind"];
  progressState: RouteSummaryDTO["progressState"];
  checkpointCount: number;
  polylineGeoJson: object;
  checkpoints: RouteCheckpointSummaryDTO[];
  estimatedDurationMin: number | null;
  linkedQuests: QuestSummaryDTO[];
}
```

### 3.6 `EncounterSummaryDTO` And `EncounterDetailDTO`
```ts
interface EncounterSummaryDTO extends BaseSummaryDTO {
  ref: EntityRefDTO<"encounter">;
  encounterKind: "monster" | "anomaly" | "guardian";
  spawnState: "seeded" | "active" | "cooldown" | "expired";
  visibilityState: "hidden" | "visible" | "engageable" | "engaged";
  resolutionState: "unresolved" | "success" | "fail" | "aborted";
  difficultyLabel: string | null;
  distanceM: number | null;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  rewardPreview: RewardPreviewDTO;
}

interface EncounterDetailDTO extends BaseDetailDTO {
  ref: EntityRefDTO<"encounter">;
  encounterKind: EncounterSummaryDTO["encounterKind"];
  spawnState: EncounterSummaryDTO["spawnState"];
  visibilityState: EncounterSummaryDTO["visibilityState"];
  resolutionState: EncounterSummaryDTO["resolutionState"];
  sourceRef: EntityRefDTO;
  engagementRadiusM: number;
  expiresAt: string | null;
  cooldownUntilAt: string | null;
  rewardPreview: RewardPreviewDTO;
  failPolicyLabel: string | null;
  successPolicyLabel: string | null;
}
```

### 3.7 Stale, Expired, And Gated Content Representation
| Situation | Required Fields |
|---|---|
| stale detail | `freshnessState: "stale"` plus `staleReasonCode` |
| expired content | `lifecycleState: "expired"` plus actions disabled |
| gated content | `availabilityState: "gated"` plus `gating.isGated = true` and reasons |
| invalidated route | `freshnessState: "invalidated"` or route `progressState: "invalidated"` |

### Strict Rule
- Use explicit fields, not missing entities, to represent stale/expired/gated states when the user can still meaningfully view the object.

## 4. Search DTOs
### 4.1 `POST /v2/search`
### Request DTO
```ts
type SearchType = "place" | "zone" | "quest" | "route" | "hashtag";

interface SearchRequestDTO extends CursorPageRequestDTO {
  query: string;
  layerId: string;
  types?: SearchType[];
  near?: GeoPointDTO | null;
  currentCellCode?: string | null;
  regionIds?: string[];
  tagSlugs?: string[];
  followedOnly?: boolean;
  liveOnly?: boolean;
}
```

### Search Match Types
```ts
interface SearchMatchDTO {
  matchedFields: string[];
  highlightedText: string | null;
  rankScore: number;
}
```

### Result Variants
```ts
interface BaseSearchResultItemDTO {
  resultType: SearchType;
  match: SearchMatchDTO;
  deepLink: DeepLinkDTO;
}

interface PlaceSearchResultItemDTO extends BaseSearchResultItemDTO {
  resultType: "place";
  summary: PlaceSummaryDTO;
}

interface ZoneSearchResultItemDTO extends BaseSearchResultItemDTO {
  resultType: "zone";
  summary: ZoneSummaryDTO;
}

interface QuestSearchResultItemDTO extends BaseSearchResultItemDTO {
  resultType: "quest";
  summary: QuestSummaryDTO;
}

interface RouteSearchResultItemDTO extends BaseSearchResultItemDTO {
  resultType: "route";
  summary: RouteSummaryDTO;
}

interface HashtagSearchResultItemDTO extends BaseSearchResultItemDTO {
  resultType: "hashtag";
  hashtag: string;
  label: string;
  hitCount: number;
  suggestedFilters: {
    tagSlugs: string[];
  };
}

type SearchResultItemDTO =
  | PlaceSearchResultItemDTO
  | ZoneSearchResultItemDTO
  | QuestSearchResultItemDTO
  | RouteSearchResultItemDTO
  | HashtagSearchResultItemDTO;
```

### Facets
```ts
interface ResultTypeFacetDTO {
  facetType: "result_type";
  buckets: Array<{ value: SearchType; count: number }>;
}

interface RegionFacetDTO {
  facetType: "region";
  buckets: Array<{ regionId: string; label: string; count: number }>;
}

interface TagFacetDTO {
  facetType: "tag";
  buckets: Array<{ tagSlug: string; label: string; count: number }>;
}

interface AvailabilityFacetDTO {
  facetType: "availability";
  buckets: Array<{ value: "visible" | "gated" | "eligible" | "live"; count: number }>;
}

type SearchFacetDTO =
  | ResultTypeFacetDTO
  | RegionFacetDTO
  | TagFacetDTO
  | AvailabilityFacetDTO;
```

### Response DTO
```ts
interface SearchResponseDTO {
  meta: ResponseMetaDTO;
  items: SearchResultItemDTO[];
  facets: SearchFacetDTO[];
  page: CursorPageDTO;
}
```

## 5. Authoring DTOs
### 5.1 Shared Authoring Types
```ts
type DraftKind = "quest" | "zone" | "route";

type DraftLifecycleState =
  | "local_draft"
  | "saved_draft"
  | "validation_pending"
  | "needs_changes"
  | "safety_blocked"
  | "review_pending"
  | "approved"
  | "publish_pending"
  | "published"
  | "rejected"
  | "archived";

interface DraftBaseDTO {
  ref: EntityRefDTO<"draft">;
  draftKind: DraftKind;
  layerId: string;
  draftRevision: string;
  draftLifecycleState: DraftLifecycleState;
  createdAt: string;
  updatedAt: string;
  publishEligible: boolean;
}

interface ValidationIssueDTO {
  severity: "info" | "warning" | "error";
  code: string;
  fieldPath: string;
  message: string;
  relatedRef: EntityRefDTO | null;
}

interface CompiledPreviewDTO {
  affectedCellCodes: string[];
  previewPlaceRef: EntityRefDTO<"place"> | null;
  previewZoneRefs: EntityRefDTO<"zone">[];
  previewQuestRefs: EntityRefDTO<"quest">[];
  previewRouteRefs: EntityRefDTO<"route">[];
}
```

### 5.2 Quest Draft DTOs
```ts
interface QuestDraftDTO extends DraftBaseDTO {
  draftKind: "quest";
  ownerRef: EntityRefDTO | null;
  placeRef: EntityRefDTO<"place"> | null;
  title: string;
  shortDescription: string;
  scopeKind: QuestScopeKind;
  scopeDraft: {
    zoneRef: EntityRefDTO<"zone"> | null;
    routeRef: EntityRefDTO<"route"> | null;
    anchorPoint: GeoPointDTO | null;
    regionIds: string[];
    placePatternTagSlugs: string[];
  };
  resolutionDraft: QuestResolutionSpecDTO;
  rewardDraft: RewardPreviewDTO;
}

interface CreateQuestDraftRequestDTO {
  layerId: string;
  ownerRef: EntityRefDTO | null;
  placeRef: EntityRefDTO<"place"> | null;
  title: string;
  shortDescription: string;
  scopeKind: QuestScopeKind;
  scopeDraft: QuestDraftDTO["scopeDraft"];
  resolutionDraft: QuestResolutionSpecDTO;
  rewardDraft: RewardPreviewDTO;
}

interface UpdateQuestDraftRequestDTO {
  draftRevision: string;
  patch: {
    ownerRef?: EntityRefDTO | null;
    placeRef?: EntityRefDTO<"place"> | null;
    title?: string;
    shortDescription?: string;
    scopeKind?: QuestScopeKind;
    scopeDraft?: QuestDraftDTO["scopeDraft"];
    resolutionDraft?: QuestResolutionSpecDTO;
    rewardDraft?: RewardPreviewDTO;
  };
}
```

### 5.3 Zone Draft DTOs
```ts
interface ZoneDraftDTO extends DraftBaseDTO {
  draftKind: "zone";
  placeRef: EntityRefDTO<"place"> | null;
  title: string;
  zoneKind: ZoneSummaryDTO["zoneKind"];
  anchorKind: "place" | "synthetic" | "route_checkpoint";
  geometryDraft: {
    geometryKind: "cell_set" | "circle_display" | "polygon_display" | "corridor_display";
    anchorPoint: GeoPointDTO | null;
    radiusM: number | null;
    displayGeometryGeoJson: object | null;
  };
  timing: TimingWindowDTO;
}

interface CreateZoneDraftRequestDTO {
  layerId: string;
  placeRef: EntityRefDTO<"place"> | null;
  title: string;
  zoneKind: ZoneSummaryDTO["zoneKind"];
  anchorKind: ZoneDraftDTO["anchorKind"];
  geometryDraft: ZoneDraftDTO["geometryDraft"];
  timing: TimingWindowDTO;
}

interface UpdateZoneDraftRequestDTO {
  draftRevision: string;
  patch: {
    placeRef?: EntityRefDTO<"place"> | null;
    title?: string;
    zoneKind?: ZoneSummaryDTO["zoneKind"];
    anchorKind?: ZoneDraftDTO["anchorKind"];
    geometryDraft?: ZoneDraftDTO["geometryDraft"];
    timing?: TimingWindowDTO;
  };
}
```

### 5.4 Route Draft DTOs
```ts
interface RouteDraftCheckpointDTO {
  checkpointId: string;
  title: string;
  orderIndex: number;
  position: GeoPointDTO;
}

interface RouteDraftDTO extends DraftBaseDTO {
  draftKind: "route";
  title: string;
  routeKind: RouteSummaryDTO["routeKind"];
  checkpoints: RouteDraftCheckpointDTO[];
  polylineGeoJson: object | null;
  estimatedDurationMin: number | null;
}

interface CreateRouteDraftRequestDTO {
  layerId: string;
  title: string;
  routeKind: RouteSummaryDTO["routeKind"];
  checkpoints: RouteDraftCheckpointDTO[];
  polylineGeoJson: object | null;
  estimatedDurationMin: number | null;
}

interface UpdateRouteDraftRequestDTO {
  draftRevision: string;
  patch: {
    title?: string;
    routeKind?: RouteSummaryDTO["routeKind"];
    checkpoints?: RouteDraftCheckpointDTO[];
    polylineGeoJson?: object | null;
    estimatedDurationMin?: number | null;
  };
}
```

### 5.5 Validation Result DTO
```ts
interface DraftValidationResultDTO {
  meta: ResponseMetaDTO;
  draft: DraftBaseDTO;
  status: "valid" | "needs_changes" | "safety_blocked" | "review_required";
  issues: ValidationIssueDTO[];
  compiledPreview: CompiledPreviewDTO | null;
  publishEligible: boolean;
}
```

### 5.6 Publish Result DTO
```ts
interface DraftPublishResultDTO {
  meta: ResponseMetaDTO;
  draft: DraftBaseDTO;
  publishStatus: "published" | "review_pending" | "rejected";
  canonicalRefs: EntityRefDTO[];
  worldRevision: string | null;
  notices: UiHintsDTO["notices"];
}
```

## 6. Profile And Layer DTOs
### 6.1 Core Profile
```ts
interface CoreProfileSummaryDTO {
  ref: EntityRefDTO<"core_profile">;
  displayName: string;
  avatarImageUrl: string | null;
  globalXp: number;
  reputationScore: number;
  createdAt: string;
}
```

### 6.2 Layer Profile Overlay
```ts
interface StakingSummaryDTO {
  layerId: string;
  stakeMode: "core" | "ghost";
  tierLabel: string | null;
  lockedAmount: MoneyAmountDTO | null;
  pendingYield: MoneyAmountDTO | null;
}

interface LayerProfileOverlaySummaryDTO {
  ref: EntityRefDTO<"layer_profile_overlay">;
  layerId: string;
  overlayRevision: string;
  rankLabel: string | null;
  layerXp: number;
  bondScore: number | null;
  activeCooldownCount: number;
  pendingClaimCount: number;
  staking: StakingSummaryDTO | null;
}

interface LayerProfileOverlayDetailDTO extends LayerProfileOverlaySummaryDTO {
  activeCooldowns: CooldownDTO[];
  pendingClaims: ClaimSummaryDTO[];
  activeRouteProgress: RouteProgressDTO | null;
}
```

### 6.3 Cooldowns, Claims, And Reward DTOs
```ts
interface CooldownDTO {
  cooldownId: string;
  cooldownKind: "quest" | "encounter" | "route" | "place_pattern";
  sourceRef: EntityRefDTO;
  startedAt: string;
  cooldownUntilAt: string;
  reasonCode: string;
}

interface ClaimSummaryDTO {
  claimId: string;
  claimKind: "reward_bundle";
  sourceRef: EntityRefDTO;
  status: "reserved" | "granted" | "voided";
  createdAt: string;
  grantedAt: string | null;
  voidedAt: string | null;
  expiresAt: string | null;
  rewardPreview: RewardPreviewDTO;
}
```

### 6.4 Route Progress DTO
```ts
interface RouteProgressDTO {
  routeRef: EntityRefDTO<"route">;
  routeRevision: string;
  progressState: "idle" | "active" | "completed" | "abandoned" | "invalidated" | "cooldown";
  checkpointCount: number;
  completedCheckpointCount: number;
  nextCheckpointRef: EntityRefDTO<"route_checkpoint"> | null;
  startedAt: string | null;
  updatedAt: string;
  invalidationReasonCode: string | null;
}
```

### 6.5 Layer Profile Overlay Delta Patch
```ts
interface LayerProfileOverlayDeltaPatchDTO {
  baseOverlayRevision: string | null;
  nextOverlayRevision: string;
  xpDelta: number;
  reputationDelta: number;
  bondDelta: number | null;
  staking: {
    nextTierLabel: string | null;
    lockedAmount: MoneyAmountDTO | null;
    pendingYield: MoneyAmountDTO | null;
  } | null;
  cooldownsStarted: CooldownDTO[];
  cooldownsCleared: EntityRefDTO[];
  claimsAdded: ClaimSummaryDTO[];
  claimsUpdated: ClaimSummaryDTO[];
  activeRouteProgress: RouteProgressDTO | null;
}
```

### Patch Rule
- Do not use a catch-all `patch: Record<string, unknown>` for overlay deltas.

## 7. Naming And Typing Rules
### 7.1 Enum Naming
- Field names: `camelCase`
- Enum literal values: `snake_case`
- DTO names: `PascalCase` ending in `DTO`

### 7.2 IDs Vs Refs
- Requests:
  - use scalar `*Id` fields where ergonomic
  - use `EntityRefDTO` only when the input truly accepts multiple entity kinds
- Responses:
  - root objects use `ref`
  - linked objects use `*Ref`
  - do not duplicate root scalar IDs inside the same DTO

### 7.3 Nullable Vs Omitted
- Use `null` when:
  - the field is part of the DTO shape
  - the value is currently empty or unknown
- Omit only when:
  - the field does not apply to that discriminated variant

### Examples
- `cooldownUntilAt: null` on a quest that can cool down but is not cooling down
- `prompt` omitted from `EncounterDetailDTO` because the prompt belongs to `EncounterEngageResponseDTO`

### 7.4 Discriminated Unions
- Use a required discriminator field on every union:
  - `resultType`
  - `draftKind`
  - `resolutionKind`
  - `promptKind`
  - `cooldownKind`
- Do not use untyped `type` plus free-form object blobs.

### 7.5 Canonical Field Names To Use Everywhere
- `ref`
- `layerId`
- `worldRevision`
- `profileOverlayRevision`
- `canonicalRevision`
- `projectionRevision`
- `detailRevision`
- `lifecycleState`
- `availabilityState`
- `freshnessState`
- `gating`
- `actions`
- `rewardPreview`
- `cooldownUntilAt`
- `deepLink`

## 8. Recommended TypeScript Type Organization
### Recommended Default
- Create one shared DTO source used by backend and frontend.
- If a dedicated workspace package is too heavy on day one, start with a root shared folder and promote later.

### Suggested Layout
```text
shared/dto/
  common/
    refs.ts
    meta.ts
    revisions.ts
    timestamps.ts
    status.ts
    actions.ts
    pagination.ts
    money.ts
    rewards.ts
    deepLinks.ts
  runtime/
    bootstrap.ts
    evaluate.ts
    encounters.ts
    routes.ts
  content/
    places.ts
    zones.ts
    quests.ts
    routes.ts
    encounters.ts
  search/
    requests.ts
    results.ts
    facets.ts
  authoring/
    common.ts
    questDrafts.ts
    zoneDrafts.ts
    routeDrafts.ts
    validation.ts
    publish.ts
  profile/
    coreProfile.ts
    layerOverlay.ts
    cooldowns.ts
    claims.ts
  events/
    runtimeEvents.ts
    runtimeDeltas.ts
  errors/
    apiErrors.ts
  index.ts
```

## 9. DTOs That Can Be Implemented Immediately Without Major Backend Refactor
- `EntityRefDTO`, common revisions, status, affordance, pagination, event, delta, and error envelopes
- `LayerManifestDTO`
- `LayerBootstrapResponseDTO` with MVP-backed compatibility data
- `CellEvaluateResponseDTO` shell, even if some arrays are initially empty
- `ZoneSummaryDTO` and `ZoneDetailDTO` as adapters over current zone APIs
- `QuestSummaryDTO` and `QuestDetailDTO` as adapters over current quest APIs
- `CoreProfileSummaryDTO`
- `LayerProfileOverlaySummaryDTO` using current profile/staking data as a first pass
- `CooldownDTO`, `ClaimSummaryDTO`, and `StakingSummaryDTO` placeholders

## 10. DTOs That Should Wait Until Canonical Entities Exist
- `PlaceSummaryDTO` and `PlaceDetailDTO`
- `RouteSummaryDTO`, `RouteDetailDTO`, and `RouteProgressDTO`
- `EncounterSummaryDTO`, `EncounterDetailDTO`, engage/resolve DTOs with live semantics
- authoring publish results that return true canonical refs
- search result unions involving places, routes, hashtags, and followable-aware ranking
- overlay delta patches that depend on canonical reward claim and cooldown subsystems

## 11. Most Important Naming Decisions To Freeze Now
- `v2` field and query names use `camelCase`; do not carry legacy snake_case forward.
- Enum values use `snake_case`.
- Root response DTOs expose `ref`, not duplicated `placeId` / `zoneId` / `questId` fields.
- All linked references use `EntityRefDTO`.
- Summary/detail pairs are mandatory and named `XSummaryDTO` / `XDetailDTO`.
- Revision names are fixed: `worldRevision`, `profileOverlayRevision`, `canonicalRevision`, `projectionRevision`, `detailRevision`, `draftRevision`, `engagementRevision`.
- Gated, stale, and expired states must be explicit fields, never inferred from missing entities.
- Action affordances live in `actions`; gating reasons live in `gating`.
- Reward previews use `RewardPreviewDTO`; claims use `ClaimSummaryDTO`; cooldowns use `CooldownDTO`.
- Runtime event and delta envelopes are typed and discriminated; no arbitrary JSON patches.
