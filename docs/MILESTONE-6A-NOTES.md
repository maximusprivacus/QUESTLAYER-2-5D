# Milestone 6A – Encounter Runtime Projection and Spawn/Despawn MVP

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Introduce the first clean encounter runtime seam using the same pattern already established for quests:

- projection-backed runtime truth
- narrow persisted runtime state
- evaluate-visible lifecycle changes

This pass stays intentionally small:

- no encounter engage endpoint yet
- no riddle/resolve workflow yet
- no broad frontend refactor
- no full canonical encounter migration yet

---

## What encounter runtime state now exists

### Encounter source model in 6A

This repository still does not have canonical authored encounter templates.

For Milestone 6A, encounters are derived additively from visible zone anchors:

- one synthetic encounter key per zone: `zone:<zoneId>`
- encounter kind is inferred from zone kind:
  - `standard -> monster`
  - `event -> anomaly`
  - `staker_gate -> guardian`
- difficulty label is inferred from zone loot tier

This keeps the seam small while still creating a real runtime lifecycle that later authored encounter/template work can replace.

### Projection fields now centralized

`backend/src/services/encounterRuntimeService.ts` now projects encounter runtime state for a player / layer / position context, including:

- `availabilityState`
- `visibilityState`
- `engageable`
- gating reasons
- `distanceMeters`
- `expiresAt`
- `cooldownUntilAt`
- inferred encounter kind
- inferred difficulty label
- whether the encounter is currently visible in the active slice

For 6A, spawnability is computed internally by the runtime service and used during evaluate-driven reconciliation.

---

## What persistence was added

### New tables

Added two additive runtime tables in `database/schema.sql`:

1. `encounter_runtime_spawns`
   - one row per materialized runtime encounter spawn
   - stores:
     - encounter id
     - synthetic encounter key
     - source zone id
     - wallet and layer
     - encounter kind / difficulty label snapshot
     - anchor location
     - spawn cell code
     - visibility expiry timestamp
     - status
     - spawn dedup key for transition replay safety

2. `encounter_runtime_cooldowns`
   - one row per post-despawn / post-expiry cooldown window
   - stores:
     - encounter key
     - source zone id
     - wallet and layer
     - source spawn id
     - reason code
     - cooldown expiry timestamp
     - status

### Why this shape

- It is enough to support replay-safe spawn/despawn without inventing combat state too early.
- It mirrors the quest runtime pattern:
  - projection service
  - persisted runtime rows
  - evaluate-driven lifecycle changes
- It leaves room for future authored encounter templates and explicit engagement state.

---

## What evaluate now does for encounters

### Visibility shaping

`buildVisibilitySlice()` now projects real encounter summaries into `visibility.encounters` instead of returning an always-empty placeholder.

Each encounter summary now includes additive runtime fields such as:

- `encounterKind`
- `spawnState`
- `visibilityState`
- `difficultyLabel`
- `distanceMeters`
- `expiresAt`
- `cooldownUntilAt`
- `engageable`
- gating info
- `sourceRef`

### Transition-driven reconciliation

During `evaluate`:

1. Current zone visibility is computed
2. AUTO quest progression still runs as before
3. Encounter runtime reconciliation runs for the current transition
4. A fresh visibility slice is rebuilt if encounter runtime changed

The encounter reconciliation path currently:

- expires old active encounter spawns when TTL has elapsed
- despawns active encounters that are no longer valid for the current slice
- starts a short anti-thrash cooldown after despawn / expiry
- spawns at most one new encounter per evaluation
- caps visible active encounters
- skips duplicate spawn creation through `spawn_dedup_key`

### Runtime events and deltas

`evaluate` now emits first real encounter lifecycle outputs:

- event: `encounter_spawned`
- event: `encounter_despawned`
- delta patch: encounter `spawned`
- delta patch: encounter `despawned`

This is the first real evaluate-visible encounter lifecycle seam in the repository.

---

## Current engageability / gating behavior

### Engageability

In 6A, an active encounter becomes:

- `engageable` when:
  - it is visible in the current slice
  - the player is within the inferred engagement radius
  - no runtime gating reasons remain

- `visible` but not engageable when:
  - stake gating fails
  - cooldown gating applies
  - the player is still too far from the anchor

### Supported gating reasons

The current projection can surface:

- `stake_required`
- `zone_inactive`
- `distance_too_far`
- `cooldown_active`

This is intentionally narrow and enough for spawn/despawn MVP.

---

## What is intentionally unsupported

Milestone 6A does **not** yet implement:

- encounter engage endpoint
- encounter resolve endpoint
- riddle prompt generation
- success/fail outcome handling
- encounter reward grants
- explicit engagement revisions/tokens
- authored encounter templates
- dedicated v2 encounter detail/list endpoints

Those remain the next logical layer on top of this spawn/despawn seam.

---

## Backend changes

### `backend/src/services/encounterRuntimeService.ts`

New encounter runtime service that centralizes:

- encounter template inference from visible zones
- active spawn reads
- cooldown reads / expiry normalization
- encounter visibility projection
- evaluate-time spawn/despawn reconciliation

### `backend/src/services/evaluateService.ts`

Updated to:

- include projected encounter summaries in visibility
- call encounter reconciliation during evaluate
- emit encounter runtime events
- emit encounter progress delta patches
- surface `showEncounterRadar` when encounters are visible

### `shared/dto/common.ts`

Extended runtime event kinds to include:

- `encounter_despawned`

### `shared/dto/runtime.ts`

Extended `VisibilityEncounterSummaryDTO` with additive runtime fields needed for the first real encounter seam.

---

## Test coverage added

Added `backend/src/tests/encounter-runtime.test.ts`.

Covered scenarios:

1. encounter spawns on a valid authoritative cell transition
2. replay does not duplicate persisted encounter spawn state
3. runtime expiry causes encounter despawn behavior
4. gating prevents engageable visibility when stake rules fail
5. evaluate encounter visibility stays consistent with direct projection output
6. no encounter spawn occurs without a real cell transition

This keeps the encounter runtime MVP regression-safe without mixing it into the existing quest-focused tests.

---

## Remaining bridge behavior / limitations

- Encounters are still synthetic zone-derived runtime objects, not canonical authored entities yet.
- Difficulty / kind labels are inferred from zone metadata, not authored encounter config.
- Cooldown behavior is currently a small anti-thrash spawn/despawn helper, not a full success/fail combat cooldown model.
- Encounter read/detail contracts are still evaluate-shaped only; no dedicated v2 encounter endpoint was added in 6A.
- UI integration remains additive through the existing runtime visibility/debug seam only.

---

## Recommended next milestone

The clean next step is **Milestone 6B: explicit encounter engage/read seam**:

1. add a dedicated encounter detail/read mapper and optional v2 encounter read endpoint
2. implement encounter engage start with engagement revision / token
3. keep rewards and riddle resolution out until that seam is stable

After that, the repo will be ready for the first true encounter resolve/riddle workflow milestone.
