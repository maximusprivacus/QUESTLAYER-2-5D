# Milestone 9A - Zone Detail/Runtime Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Make `Zone` a first-class backend read/runtime surface with a dedicated v2 detail endpoint aligned with:

- evaluate visibility
- canonical `Place` linkage
- projection-backed quest runtime
- persisted encounter runtime visibility

This milestone is intentionally read-focused.

It does not remove legacy zone reads.
It does not rewrite the frontend.

---

## New endpoint

Added:

- `GET /v2/zones/:zoneId`

Supported additive query params:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`

If `lat` or `lng` is supplied, both must be supplied.

---

## Response shape

The new endpoint returns a clean zone-first payload:

- zone identity and core zone fields
- `placeRef`
- timing:
  - `startsAt`
  - `endsAt`
  - `timeRemainingSec`
  - `lifecycle`
- runtime:
  - `availabilityState`
  - `presenceState`
  - `gating`
  - `distanceMeters`
- `lootPreview`
- `activeQuestCount`
- `visibleEncounterCount`
- `linkedQuests`
- `linkedEncounters`

This avoids depending on older zone wrappers that mixed zone detail with unrelated legacy payload structure.

---

## Centralized zone runtime/read shaping

Added:

- `backend/src/services/zoneReadService.ts`

This service is now the dedicated backend seam for zone detail shaping.

It centralizes:

- runtime mapping from `listZones(...)`
- `placeRef` projection from canonical zone/place linkage
- linked quest summaries via the same quest summary mapper used by the v2 quest seam
- linked encounter summaries via `projectEncounterVisibilitySlice(...)`
- zone timing/runtime presentation in one place

So zone detail no longer needs ad hoc shaping in controllers or another separate read path.

---

## Alignment with existing seams

### Evaluate

Zone detail uses the same underlying zone runtime truth that evaluate visibility depends on:

- live/inactive timing
- stake gating
- presence status
- distance context

### Quests

`linkedQuests` are mapped from zone quest summaries that already carry projection-backed quest runtime fields.

### Encounters

`linkedEncounters` come from the same encounter visibility projection used by evaluate, so persisted spawn/despawn state stays consistent between zone detail and cell evaluation.

### Places

`placeRef` now gives the zone seam the same canonical place linkage already used by quests, places, and runtime visibility.

---

## Runtime fields introduced for zones

### `availabilityState`

Current values:

- `active`
- `gated`
- `inactive`

Meaning:

- `active`: zone is live and not blocked by current gating
- `gated`: zone is live but player-specific gating currently blocks full engagement
- `inactive`: zone is not currently live

### `presenceState`

Current values:

- `inside`
- `nearby`
- `outside`
- `completed`

This is derived from the same zone proximity/status output already used by existing zone reads.

---

## Tests added

Added:

- `backend/src/tests/v2-zone-read.test.ts`

Covered scenarios:

1. active zone detail returns aligned runtime state and correct `placeRef`
2. stake-gated zone returns `gated` runtime with `stake_required`
3. scheduled/timed zone returns inactive runtime with `zone_inactive`
4. zone detail returns linked quest + encounter summaries after encounter spawn
5. zone detail remains consistent with evaluate for the same player context

---

## Remaining limitations

- there is still no dedicated v2 zone list/search seam
- zone runtime is still derived from existing zone summary data rather than a distinct zone projection service/table
- zone counts are intentionally simple:
  - `activeQuestCount` is based on linked quest summaries in the current zone payload
  - `visibleEncounterCount` reflects currently visible projected encounters for the supplied player context
- no frontend integration was added yet beyond keeping the backend seam ready

---

## Recommended next step

The clean next step after 9A is **Milestone 9B: dedicated v2 zone list/search seam**, so zones can become discoverable through the same clean first-class backend contract that places, quests, and encounters already have.
