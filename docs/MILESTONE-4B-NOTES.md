# Milestone 4B – Projection-Backed Quest Read Shaping

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Align quest read-side shaping with the same centralized runtime truth already used by `evaluate`.

This milestone focuses on making quest detail/list responses stop drifting away from runtime state by reusing `backend/src/services/questRuntimeService.ts` instead of re-implementing:

- completion truth
- cooldown truth
- stake gating
- live/inactive gating
- AUTO eligibility

---

## Read paths now using the projection

### 1. `listZones()`

`backend/src/services/zoneService.ts`

Quest summaries returned inside:

- `zones[].quests`
- `standaloneQuests`

now include a projection-backed `quest.runtime` block derived through `questRuntimeService`.

### 2. `getQuestById()`

`backend/src/services/zoneService.ts`

Quest detail shaping now also uses `questRuntimeService`, so `GET /zones/quest/:questId` returns the same runtime read model for a given player context.

### 3. `GET /zones/quest/:questId`

`backend/src/controllers/zonesController.ts`

This endpoint now accepts optional additive query context:

- `latitude`
- `longitude`

This allows detail reads to project the same position-dependent runtime state that `evaluate` uses.

---

## Runtime fields now consistent across evaluate and read APIs

The shared quest runtime truth now covers:

- `availabilityState`
- `progressState`
- `gatingReasons`
- `unlockHint`
- `isRepeatable`
- `cooldownUntilAt`
- `nextEligibleAt`
- `lastCompletedAt`
- `claimSummaryHint`
- `autoCompletableNow`
- `distanceMeters`

For `evaluate`, these fields are surfaced in `VisibilityQuestSummaryDTO`.

For read-side quest shaping, they are now exposed as:

- `quest.runtime`

inside legacy/adaptive quest summary/detail payloads.

This keeps the change additive and frontend-safe while aligning runtime truth.

---

## What changed technically

### `backend/src/types/domain.ts`

Added a narrow additive `QuestRuntimeReadModel` and optional:

- `quest.runtime`

on `QuestSummary`.

### `backend/src/services/questRuntimeService.ts`

Now also exports helpers used by read shaping:

- `resolveZoneRuntimeState()`
- `toQuestRuntimeReadModel()`

### `backend/src/services/zoneService.ts`

Refactored to:

- load projection context in `listZones()`
- attach projection-backed runtime info to quest summaries
- use projection-backed detail shaping in `getQuestById()`
- accept player position in `getQuestById()` so runtime detail state can be position-aware

### `backend/src/controllers/zonesController.ts`

Quest detail endpoint now forwards optional lat/lng player context into `getQuestById()`.

---

## Tests added

Extended `backend/src/tests/quest-runtime-projection.test.ts` to cover:

1. quest detail read path returns projection-backed runtime state for eligible quest
2. completed one-shot quest detail path shows completed / not eligible
3. repeatable cooldown quest detail path shows cooldown-active state
4. quest list read path shows `stake_required` correctly
5. quest detail shaping stays consistent with `evaluate` for the same player context

Existing evaluate regression tests still pass.

---

## What still remains drift-prone / bridge behavior

- Read-side payloads are still legacy/adaptive shapes, not final v2 canonical quest DTOs
- `quest.runtime` is additive bridge data attached to existing quest objects
- Some older read APIs still remain zone-centric rather than quest-centric
- Canonical claim lifecycle and canonical quest-instance lifecycle still do not exist yet

So 4B removes the biggest runtime drift in quest reads, but it does not finish the broader read-model migration.

---

## Recommended next step

### Milestone 5A

Use the same approach for the next read/runtime seam:

1. add a dedicated projection-backed quest detail/read contract or v2 quest read endpoint
2. align search/list shaping to the same projection model
3. then begin encounter runtime projection/read state

The priority should remain:

extend the shared runtime seam first, not a broad frontend or canonical-entity rewrite.
