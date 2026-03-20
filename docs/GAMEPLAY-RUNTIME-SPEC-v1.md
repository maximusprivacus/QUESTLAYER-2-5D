# Gameplay Runtime Spec v1

Companion to Architecture Spec v1 for QuestLayer Iteration 1.

Scope:
- Define the authoritative runtime loop.
- Define the per-cell evaluation contract.
- Define gameplay state transitions, progression, encounter behavior, panel ownership, and authoring runtime constraints.

Non-goals:
- No code implementation in this document.
- No removal of the current playable MVP bootstrap flow in the first migration pass.

## Status
### Decision Already Fixed
- Player movement is rendered smoothly.
- Gameplay truth is cell-based using 10x10m addressable `GridCell`s.
- Entering a new cell triggers world evaluation.
- `Place` is the canonical parent for POI-based content.
- Quests support multiple scope types and are not permanently zone-bound.
- Followable is place-centric metadata, not a parallel world model.
- Layers are modular rule/config specializations over shared canonical content.
- Ghost remains UI-switchable but must stay internally isolated.
- Encounters/monsters are a real Iteration 1 subsystem.
- The current playable MVP must survive migration.

### Recommended Default
- Keep `GET /layers/:layerId/world` as bootstrap during the first runtime migration pass.
- Add `GET /v2/layers/:layerId/cells/:cellCode/evaluate` as the new authoritative transition contract.
- Treat evaluation as idempotent by `transitionKey`, even though the transport is `GET`.
- Keep the current MVP quest-creation XP cost unchanged during the first pass.
- Make encounter spawn deterministic per `profile + layer + cell window + worldRevision` to avoid duplicate-spawn thrash.

## 1. Runtime Loop
```mermaid
flowchart LR
  input[InputOrGPS] --> renderPos[RenderPosition]
  renderPos --> candidateCell[ClientCellCandidate]
  candidateCell --> transitionGate[CellTransitionGate]
  transitionGate -->|"stable cell change"| evalReq["GET /v2/layers/:layerId/cells/:cellCode/evaluate"]
  evalReq --> canonicalEval[CanonicalWorldEvaluation]
  canonicalEval --> layerProjection[LayerProjection]
  layerProjection --> evalResp[EvaluationResponse]
  evalResp --> runtimeStore[ClientRuntimeStore]
  runtimeStore --> mapRender[MapAndPanels]
```

### Runtime Terms
- `renderPosition`: continuously animated player position used for map rendering and camera behavior.
- `candidateCellCode`: client-local best guess of the cell under the current render or GPS position.
- `authoritativeCellCode`: last server-accepted gameplay cell.
- `visibleSlice`: projected content summaries relevant to the authoritative cell and its visibility neighborhood.
- `detailState`: richer entity data shown when the user explicitly opens a zone, quest, route, encounter, or place.

### Full Loop
1. Input or GPS updates `renderPosition` continuously on the client.
2. The client derives `candidateCellCode` locally from the latest position.
3. If `candidateCellCode` differs from `authoritativeCellCode`, the client opens a transition gate:
   - `simulation` or drag mode: evaluate immediately on candidate-cell change.
   - `gps` mode: apply jitter hysteresis before evaluate.
4. The client calls `GET /v2/layers/:layerId/cells/:cellCode/evaluate`.
5. The server validates session, position, previous cell, and transition idempotency.
6. The server resolves the authoritative transition path:
   - previous authoritative cell
   - final authoritative cell
   - traversed intermediate cells if more than one cell was crossed
7. The server applies canonical world evaluation:
   - lifecycle changes
   - entered/exited events
   - route checkpoint progression
   - encounter spawn/despawn updates
   - reward reservation/commit
   - profile and overlay deltas
8. The server applies the active layer projection to the canonical result.
9. The client updates:
   - `authoritativeCellCode`
   - visible summaries
   - progress stores
   - notices/attention hints
   - selected/focused entity validity
10. The map keeps using `renderPosition` for smooth movement, but gameplay panels and actions use the latest authoritative state.

### Render Position Vs Authoritative Cell
- `renderPosition` is high-frequency and client-owned.
- `authoritativeCellCode` is low-frequency and server-owned.
- Smooth map movement must not imply progress, reward, encounter spawn, or quest eligibility.
- All gameplay triggers are keyed to authoritative cell transitions or explicit server-validated actions.

### When Evaluation Happens
- Mandatory trigger: stable transition into a different cell.
- Optional trigger: layer change while staying in the same cell.
- Optional trigger: reconnect after offline period.
- Not a trigger by itself: camera change, panel change, hover state, local animation frame.

### Must Be Server-Authoritative
- Accepted `authoritativeCellCode`
- Traversed cell sequence
- Entered/exited gameplay events
- Encounter spawn/engage/resolve state
- Route checkpoint progression
- Reward grants and cooldown starts
- `LayerProfileOverlay` revision changes
- Any gating that affects completion or claimability

### Safe Client-Side Helper
- Render interpolation and camera smoothing
- Local candidate-cell computation
- Local sort/filter within already-authorized visible content
- Map attention ranking and animation priority
- Panel open/close transitions
- Offline display of cached content summaries marked read-only/stale

### Cache Vs Recompute
- Safe to cache by revision:
  - cell topology
  - place summaries
  - compiled zone-cell membership
  - route geometry and checkpoint geometry
  - static layer manifests
- Must be recomputed per evaluation:
  - eligibility
  - cooldown state
  - profile overlay modifiers
  - encounter visibility/spawn changes
  - route progress deltas
  - reward results
  - attention hints tied to current transition

## 2. Cell Evaluation Contract
### Endpoint
`GET /v2/layers/:layerId/cells/:cellCode/evaluate`

### Conceptual Request Context
| Field | Required | Source | Notes |
|---|---|---|---|
| `Authorization` or signed session | Yes | Header | Future production auth; MVP compatibility adapter may still map wallet identity. |
| `layerId` | Yes | Path | Active layer projection target. |
| `cellCode` | Yes | Path | Client candidate cell, not final truth until accepted by server. |
| `prev_cell_code` | Yes after first evaluation | Query | Last server-accepted cell. |
| `lat` / `lng` | Yes | Query | Latest physical/render position used for server validation and anti-abuse. |
| `accuracy_m` | Recommended | Query | GPS quality signal. |
| `speed_mps` | Optional | Query | Useful for anomaly detection and UX hints. |
| `heading_deg` | Optional | Query | Useful for navigation hints only. |
| `client_seq` | Yes | Query | Monotonic per session transition counter. |
| `active_route_id` | Optional | Query | Current route intent for checkpoint evaluation. |
| `selected_entity_ref` | Optional | Query | Advisory UI context only. |
| `known_world_revision` | Optional | Query | Lets server/client skip resending unchanged static slices in future optimization passes. |
| `known_profile_overlay_revision` | Optional | Query | Lets client reconcile stale overlay state. |
| `X-QL-Transition-Key` | Yes | Header | Idempotency key: `<profileId>:<layerId>:<prevCell>:<cellCode>:<clientSeq>`. |

### Request Semantics
- `cellCode` is the client proposal.
- The server resolves the final authoritative cell from `lat/lng` plus transition rules.
- Duplicate requests with the same `X-QL-Transition-Key` must replay the same evaluation result.
- If the request is impossible or stale, the server may reject it with a typed conflict response instead of minting a new evaluation.

### Response Sections
| Section | Purpose |
|---|---|
| `meta` | server time, revisions, evaluation ID, idempotency replay flags |
| `authoritative` | accepted cell transition and normalized position context |
| `events` | entered, exited, expired, attention-worthy transition events |
| `visibility` | projected summaries for cells, places, zones, quests, routes, encounters |
| `encounterChanges` | spawned, updated, despawned, engageable, cooldown changes |
| `progressDeltas` | zone, quest, route, encounter progress changes |
| `profileOverlayDeltas` | XP, overlay stats, cooldowns, bond/staking or layer-local delta patches |
| `navigationHints` | route/checkpoint guidance and next best target hints |
| `uiHints` | advisory focus or notice suggestions, never panel commands |

### Conceptual Response Shape
```json
{
  "meta": {
    "evalId": "eval_01",
    "serverTime": "2026-03-20T12:00:00.000Z",
    "layerId": "core",
    "worldRevision": "wr_1042",
    "profileOverlayRevision": "po_58",
    "transitionKey": "profile:core:a1:b1:44",
    "idempotentReplay": false
  },
  "authoritative": {
    "previousCellCode": "a1",
    "currentCellCode": "b1",
    "traversedCellCodes": ["a2", "b2", "b1"],
    "normalizedInput": false,
    "positionUsed": {
      "lat": 49.7475,
      "lng": 13.3776,
      "accuracyM": 8.0
    }
  },
  "events": {
    "entered": [],
    "exited": [],
    "expired": [],
    "attention": []
  },
  "visibility": {
    "cells": [],
    "places": [],
    "zones": [],
    "quests": [],
    "routes": [],
    "encounters": []
  },
  "encounterChanges": {
    "spawned": [],
    "updated": [],
    "despawned": []
  },
  "progressDeltas": {
    "zones": [],
    "quests": [],
    "routes": [],
    "encounters": []
  },
  "profileOverlayDeltas": {
    "xpDelta": 0,
    "rewardClaims": [],
    "cooldownsStarted": [],
    "cooldownsCleared": [],
    "patch": {}
  },
  "navigationHints": {
    "activeRouteId": null,
    "nextCheckpointId": null,
    "suggestedTargetRef": null
  },
  "uiHints": {
    "focusRef": null,
    "notices": []
  }
}
```

### Event Envelope
- Every event item must contain:
  - `kind`
  - `entityRef`
  - `fromState`
  - `toState`
  - `atCellCode`
  - `serverTime`
  - `reason`
- Supported transition kinds in Iteration 1:
  - `place_entered`
  - `place_exited`
  - `zone_entered`
  - `zone_exited`
  - `zone_became_visible`
  - `zone_became_gated`
  - `quest_became_visible`
  - `quest_became_eligible`
  - `route_checkpoint_reached`
  - `encounter_spawned`
  - `encounter_despawned`
  - `content_expired`

### Visibility Payload Rules
- `visibility` returns summaries, not full detail records.
- Each summary item must contain:
  - canonical ID
  - projected status
  - gating reason if gated
  - distance or rank hint
  - action affordances (`canOpen`, `canTrack`, `canEngage`, `canClaim`)
- `places` may include followable metadata and follow-state badges, but followability remains a place overlay, not a separate runtime entity.
- Full detail remains a separate fetch or bootstrap hydration concern during migration.

### Encounter Changes
- `spawned`: new encounter summaries visible after this evaluation.
- `updated`: status changes for already-known encounters.
- `despawned`: encounters removed by success, expiry, cooldown, or leaving the visibility slice.

### Progress Deltas
- `progressDeltas` are patches, not full snapshots.
- Each delta item must contain:
  - `entityRef`
  - `fromState`
  - `toState`
  - `serverTime`
  - `reason`
  - optional `rewardClaimRef`

### Profile Overlay Deltas
- `xpDelta` is the net authoritative XP change committed in this evaluation.
- `rewardClaims` lists reward grants committed in this evaluation.
- `patch` is a typed overlay patch, not arbitrary free-form client state.
- Layer-local stats such as ghost bond or core staking modifiers belong here, not in canonical place/zone/quest state.

### Navigation Hints
- `navigationHints` are server-authored recommendations derived from canonical progress.
- They may include:
  - active route validation
  - next checkpoint
  - suggested focus target
  - warning that selected route or encounter is no longer valid
- The client may ignore the presentation, but must not invent progress from local route state.

### Server Time And Idempotency
- `serverTime` is the only authoritative clock for cooldown and expiration.
- The same `transitionKey` must return the same `evalId`, progress deltas, and reward claims.
- Reward rolls must be deterministic for a committed evaluation result.
- Recommended retention: replay the same evaluation result for at least 5 minutes or until a newer evaluation supersedes it.

## 3. State Machines
Runtime state is modeled as orthogonal axes when one flat enum would be ambiguous.

### ZoneInstance
- Canonical axes:
  - `lifecycleState`: `scheduled -> live -> expired -> archived`
  - `visibilityState`: `hidden <-> visible`
  - `presenceState`: `outside <-> inside`
  - `eligibilityState`: `eligible <-> gated`
- Transition rules:
  - `scheduled -> live` at `activeFrom`
  - `live -> expired` at `activeUntil`
  - `hidden -> visible` when inside visibility neighborhood after projection
  - `visible -> inside` when authoritative cell intersects zone cell set
  - `inside -> outside` on leaving the zone cell set
  - `eligible -> gated` when layer/profile requirements stop being met
- Notes:
  - A zone may be `visible + gated`.
  - A zone may be `inside + gated`; presence does not imply eligibility.

### QuestInstance
- Canonical axes:
  - `publicationState`: `draft -> review -> published -> expired|disabled -> archived`
  - `availabilityState`: `hidden -> visible -> gated|eligible`
  - `progressState`: `not_started -> in_progress -> awaiting_resolution -> completed|failed_cooldown`
  - `claimState`: `none -> reserved -> granted|voided`
- Transition rules:
  - `visible -> eligible` only when scope is present and gating passes
  - `eligible -> in_progress` on explicit accept/start or checkpoint-route activation
  - `in_progress -> awaiting_resolution` when the runtime prerequisites are satisfied and a validation action is pending
  - `awaiting_resolution -> completed` on successful validation
  - `awaiting_resolution -> failed_cooldown` on failed validation with retry cooldown
  - `completed` is terminal for non-repeatable quests
- MVP compatibility:
  - `AUTO` quests may move from `eligible` to `awaiting_resolution` when opened explicitly in the current UI flow

### EncounterInstance
- Canonical axes:
  - `spawnState`: `seeded -> active -> cooldown|expired`
  - `visibilityState`: `hidden -> visible -> engageable -> engaged`
  - `resolutionState`: `unresolved -> success|fail|aborted`
  - `claimState`: `none -> reserved -> granted|voided`
- Transition rules:
  - `seeded -> active` during cell evaluation when spawn rules pass
  - `active -> visible` when in projected visibility slice
  - `visible -> engageable` when within engagement radius and gating passes
  - `engageable -> engaged` on explicit engage action
  - `engaged -> success` on correct resolution
  - `engaged -> fail` on failed resolution or attempt exhaustion
  - `success|fail -> cooldown` if the encounter template is repeatable
  - `active -> expired` on TTL expiry or source-content expiry

### RouteProgress
- Single-path state machine:
  - `idle -> active -> checkpoint_n -> checkpoint_n+1 -> completed`
  - `active -> abandoned` on cancel, expiry, or timeout
  - `active -> invalidated` if the route revision changes while in progress
  - `completed -> cooldown` for repeatable routes
- Checkpoint rules:
  - Ordered routes must reject out-of-order checkpoint credit.
  - Gap-limited routes must invalidate if checkpoint time gap exceeds route policy.

### Authored Content Lifecycle
- Shared authoring lifecycle:
  - `local_draft -> saved_draft -> validation_pending`
  - `validation_pending -> needs_changes`
  - `validation_pending -> safety_blocked`
  - `validation_pending -> review_pending`
  - `review_pending -> approved`
  - `approved -> publish_pending`
  - `publish_pending -> published -> live`
  - `live -> unpublished|expired -> archived`
- `safety_blocked` is terminal until the draft meaningfully changes.
- `published` means canonical materialization is complete and world revisions have been bumped.

## 4. Progression And Rewards
### XP Flow
- XP is granted only by server-committed outcomes.
- Iteration 1 authoritative XP sources:
  - quest completion
  - encounter success
  - route completion or checkpoint milestones
  - creator reward when another player completes eligible authored content
- XP sink retained from current MVP:
  - quest creation cost
- Recommended default:
  - keep current MVP quest-creation XP cost unchanged during first pass

### Reward Bundle Model
- Every grantable action resolves to a `RewardBundle`.
- `RewardBundle` contains:
  - `sourceRef`
  - `guaranteedRewards[]`
  - `probabilisticRolls[]`
  - `firstCompletionBonus[]`
  - `layerModifiersApplied[]`
  - `claimRef`

### Guaranteed Vs Probabilistic
- Guaranteed rewards:
  - XP
  - reputation
  - fixed currency or overlay stat delta
  - fixed item unlock
- Probabilistic rewards:
  - loot table rolls
  - rarity-based drops
  - encounter bonus drops
- Probabilistic rolls must use deterministic seeds bound to the committed `claimRef`.

### First-Completion Rewards
- Supported first-completion scopes:
  - per player per quest
  - per player per encounter
  - per player per route
  - per player per place-discovery milestone
- Optional future scope:
  - global first completion
- Recommended default:
  - do not ship global-first rewards in the first pass

### Layer-Specific Reward Modifiers
- Layers may modify:
  - multipliers
  - bonus overlay rewards
  - additional gating
  - presentation labels
- Layers must not modify:
  - whether the player physically entered the cell
  - whether the canonical resolution was valid
  - the canonical source entity identity

### Cooldowns And Anti-Farming
- Cell ping-pong must not repeatedly trigger the same rewardable event.
- Repeatable content must define:
  - cooldown scope
  - cooldown duration
  - distinct-place or distinct-cell requirements if applicable
- Recommended anti-farming defaults:
  - suppress rewardable re-entry on immediate boundary bouncing
  - require distinct checkpoint progression for route credit
  - cap encounter rewards by template and daily window
  - suppress spawn/reward side effects during obvious overspeed anomalies

### Claim Lifecycle
- Server-authoritative claim states:
  - `none`
  - `reserved`
  - `granted`
  - `voided`
- Client UI states:
  - `unseen`
  - `seen`
  - `dismissed`
- Immediate claims:
  - `reserved` and `granted` may happen in one transaction
  - duplicate requests must replay the same `claimRef`

## 5. Encounter Runtime
### Encounter Intent
- Encounters are short-lived, system-spawned runtime challenges.
- They are not authored and consumed like ordinary quests.
- They are resolved through explicit engagement and a lightweight question/riddle flow in Iteration 1.

### Spawn Rules
- Spawn anchors may be:
  - current cell
  - place
  - zone
  - route checkpoint
- Spawn happens during cell evaluation after canonical transition resolution and before layer projection output is finalized.
- Spawn eligibility inputs:
  - layer
  - time window
  - cell or anchor presence
  - profile cooldowns
  - encounter caps in the current visibility slice
- Recommended default:
  - max 1 new active encounter spawn per evaluation
  - max 3 visible active encounters in the slice

### Visibility Rules
- An encounter may exist server-side but remain hidden until it enters the projected visibility slice.
- `visible` does not imply `engageable`.
- `engageable` requires:
  - within engagement radius or inside encounter cell set
  - not on cooldown
  - not already resolved
  - layer/profile gating passed

### Engagement Rules
- Engagement is explicit, not automatic on cell entry.
- The server should mint an `engagementToken` or revision snapshot when engagement starts.
- Resolution must reference the latest valid engagement snapshot.

### MVP Resolution
- Iteration 1 resolution mode:
  - one riddle/question prompt
  - one expected answer or answer set
  - optional hint on fail
- Success:
  - mark encounter `success`
  - commit reward bundle
  - optionally unlock linked quest/zone progression
- Fail:
  - mark attempt
  - optionally apply retry cooldown
  - no reward grant

### Cooldowns
- Success cooldown:
  - per player per encounter template or per anchor, depending on template rules
- Fail cooldown:
  - shorter than success cooldown by default
- Encounter visibility during cooldown:
  - recommended default is `visible + non-engageable` if still in slice and thematically relevant

### How Encounters Differ From Quests
| Dimension | Quest | Encounter |
|---|---|---|
| Source | authored or templated persistent content | system-spawned runtime content |
| Lifetime | usually persistent or scheduled | short-lived or cooldown-based |
| Start | explicit accept/open or scope progress | explicit engage after spawn |
| Failure | optional, depends on quest rules | expected and first-class |
| Reward | primary progression content | lightweight bonus or blocker content |
| Visibility | usually stable within content scope | may appear/disappear with runtime conditions |

## 6. Navigation And Panel Ownership
### UI Runtime Slots
| Slot | Owner | Auto-change On Evaluate | Notes |
|---|---|---|---|
| `selectedEntityRef` | Client | No, except invalidation | Explicit user selection. |
| `focusedEntityRef` | Client with server hints | Yes | Ephemeral attention target. |
| `openDrawerId` | Client | No | Evaluation may only suggest, never force. |
| `fullDetailRef` | Client | No | Route-level or fullscreen detail state. |
| `navigationTargetRef` | Shared | Yes | Client chooses target; server validates viability. |
| `activeRouteId` | Shared | Yes | Client selects; server owns progress truth. |
| `returnStack` | Client | No | Used for close/back behavior. |

### Ownership Rules
- `selectedEntityRef` is explicit and sticky.
- `focusedEntityRef` is advisory and may be replaced by evaluation hints.
- `openDrawerId` and `fullDetailRef` are always client-owned.
- The server may return `uiHints.focusRef` or `uiHints.notices`, but never a command to force-open a panel.

### Return-To-Map Behavior
- Closing a full detail screen returns to:
  1. previous drawer if still valid
  2. otherwise map-only state
- If the selected entity expires or becomes invisible while open:
  - keep the detail open
  - mark it `stale`, `expired`, or `gated`
  - disable invalid actions
- If the active route becomes invalid:
  - clear `activeRouteId`
  - keep `navigationTargetRef` only if still meaningful

## 7. Authoring Runtime Constraints
### Shared Draft State
- All authored content starts as `local_draft`.
- Minimum shared draft fields:
  - `draftId`
  - `contentKind`
  - `layerId`
  - `ownerRef`
  - `placeRef` if POI-based
  - `scopeDraft`
  - `geometryDraft`
  - `rewardDraft`
  - `lifecycleDraft`
  - `moderationNotes`
  - `validationIssues[]`
  - `compiledCellPreview[]`

### Quest Authoring
- Required:
  - template intent
  - scope kind
  - owner ref
  - resolution mode
  - reward bundle draft
- Validation:
  - scope can compile to canonical cells or route checkpoints
  - POI-based quests bind to a `Place`
  - map quests are allowed without zone ownership
  - reward policy passes economy limits

### Simple Zone Authoring
- Required:
  - anchor kind (`place` or `synthetic`)
  - geometry draft
  - behavior axes
  - timing policy
- Validation:
  - geometry compiles to a bounded cell set
  - synthetic zones pass stricter safety review by default
  - access rules and visibility rules are valid for the target layer

### Route-Based Quest Flow Authoring
- Required:
  - route draft
  - ordered checkpoints
  - per-checkpoint quest hooks or route-completion quest
- Validation:
  - checkpoint order compiles deterministically
  - checkpoint distances are reasonable
  - gap rules and timeout rules are defined
  - route does not cross blocked or unsafe geography

### Publish Validation Pipeline
1. Schema validation
2. Canonical binding validation
3. Cell compilation
4. Geometry and safety validation
5. Duplicate/conflict detection
6. Reward/economy validation
7. Moderation/review decision
8. Canonical materialization and revision bump

### Safety And Geography Validation
- Must reject or review:
  - unsupported region
  - restricted/private geography
  - dangerous infrastructure or unsafe crossing patterns
  - excessive route length or checkpoint spacing
  - synthetic zones without clear intent or safety clearance

### Canonicalization Rule
- A draft becomes canonical only after:
  - approval
  - successful cell compilation
  - persistent storage of canonical entities
  - world revision increment
  - cache invalidation for affected cells/layers

## 8. Layer Projection Timing
### Ordering
1. Normalize input and session
2. Resolve authoritative cell transition
3. Apply canonical lifecycle transitions
4. Apply canonical progress and reward logic
5. Load canonical visible slice
6. Apply active `LayerRuleSet` and `LayerProfileOverlay`
7. Return projected visibility and overlay deltas

### What Is Canonical
- grid topology
- `Place` identity
- route geometry and checkpoint identity
- zone and quest canonical ownership
- moderation and publication state
- content time windows
- safety verdicts
- reward claim identity and idempotency

### What Is Projected
- visibility
- gating reasons
- reward modifiers
- layer-local overlay stats
- encounter flavor and cosmetic labels
- sort and attention priority
- layer-local recommended targets

### What Can Be Overridden By The Layer
- whether a canonical object is surfaced in the current layer
- how rewards are modified after canonical eligibility
- whether an encounter or quest is additionally gated by the layer
- labels, art, presentation, and supplemental lore

### What Must Never Be Layer-Specific
- `GridCell` truth
- `Place` identity
- canonical authored ownership
- moderation/safety status
- publication/expiry truth
- the authoritative success or failure of a server-validated action

## 9. Failure And Edge Cases
- `Fast movement:` server reconstructs traversed cells between previous and final cell; if hop count or implied speed is abnormal, update authoritative cell and visibility but suppress rewardable side effects for skipped transitions by default.
- `GPS jitter:` client may render continuously but should delay evaluate with hysteresis; server remains authoritative and may reject inconsistent cell changes.
- `Offline mode:` render and cached summaries may continue; progression, encounter resolution, and claims are disabled until reconnect and re-evaluate.
- `Duplicated evaluate calls:` same `transitionKey` must replay the same committed result.
- `Stale encounter resolve:` reject with typed conflict and current encounter summary; never grant a second reward.
- `Crossing many cells quickly:` process sequential entered/exited logic only up to a bounded hop limit; beyond that collapse to final-cell visibility plus anomaly flags.
- `Content expiration during active viewing:` keep the view open, mark content expired, disable invalid actions, and clear active route or engagement if required.
- `Zone visible without eligibility:` show `visible + gated`; entering the zone does not bypass the gate.
- `Quest visible but gated:` keep quest visible, explain gate reason, disable or reject start/complete actions.

## 10. Implementation Guidance
### Milestones
1. Add a client runtime store with separate `renderPosition`, `candidateCellCode`, and `authoritativeCellCode`.
2. Implement the backend `evaluate` contract with idempotency, transition replay, and revision fields, but no encounter resolution yet.
3. Add `MapCellOverlay` and the first client evaluation loop while keeping the existing `/layers/:layerId/world` bootstrap.
4. Refactor frontend state into `useWorldEvaluationStore`, `useNavigationState`, and `useSelectionState` without changing the current playable shell routes.
5. Add canonical route progress tracking and emit `route_checkpoint_reached` deltas from cell evaluation.
6. Implement deterministic encounter spawn plus explicit engage/resolve endpoints and cooldown handling.
7. Add authoring draft states and publish-validation pipeline before replacing the current create flow.

### Backend Contracts To Implement First
- `GET /v2/layers/:layerId/cells/:cellCode/evaluate`
- typed evaluation result and delta envelopes
- revision and idempotency storage
- route progress persistence
- encounter engage/resolve contracts after evaluate is stable

### Frontend State Modules To Implement First
- `useRenderPosition`
- `useCellTransitionGate`
- `useWorldEvaluationStore`
- `useSelectionState`
- `useNavigationState`
- `MapCellOverlay`

### Keep Untouched In First Pass
- current `/layers/:layerId/world` bootstrap
- current panel routes and redirect shells
- existing messaging and staking flows
- existing ghost provider bundle structure
- existing 2.5D marker renderer and major map visual language
- existing quest detail and zone detail fetches until summary/detail split is fully in place
