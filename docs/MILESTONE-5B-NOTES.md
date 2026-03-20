# Milestone 5B – Projection-Backed v2 Quest Summary/List Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Add a clean dedicated v2 quest summary/list endpoint so quest list/read/search consumers no longer need to depend on legacy zone-centric packaging.

This milestone extends the quest-first v2 read seam introduced in 5A:

- 5A: dedicated quest detail
- 5B: dedicated quest summary/list

Both are projection-backed and aligned with `evaluate`.

---

## New endpoint

Added:

- `GET /v2/quests`

Supported query params:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`
- `zone_id`

`lat` and `lng` are optional, but if one is provided the other must also be provided.

`zone_id` is an additive narrow filter for the first version of the endpoint.

---

## Response shape and intended consumers

The new endpoint returns a quest-first summary list contract:

- `meta`
- `count`
- `quests[]`

Each quest summary exposes:

- quest identity
- core quest fields
- `zoneRef`
- reward preview
- projection-backed runtime state

Runtime summary fields include:

- `availabilityState`
- `progressState`
- `gating`
- `isRepeatable`
- `cooldownUntilAt`
- `nextEligibleAt`
- `lastCompletedAt`
- `autoCompletableNow`
- `distanceMeters`

This endpoint is intended to become the clean backend seam for:

- future quest list UI
- future search/list shaping
- future quest browser/discovery screens

without forcing those consumers through legacy zone wrappers.

---

## What is now aligned across evaluate / detail / list

Quest runtime truth is now shared across:

1. `evaluate`
2. legacy read/list shaping
3. v2 quest detail: `GET /v2/quests/:questId`
4. v2 quest list: `GET /v2/quests`

Aligned runtime truth now includes:

- completion truth
- cooldown truth
- stake gating
- inactive/live gating
- repeatability
- AUTO eligibility
- distance-sensitive availability
- claim hint projection

So the backend now has a consistent quest runtime seam for:

- cell evaluate
- quest detail
- quest list

instead of separate drifting logic branches.

---

## Implementation notes

### `backend/src/services/questReadService.ts`

Extended to provide:

- shared detail mapper
- shared summary mapper
- `buildV2QuestListResponse()`

This keeps the v2 read contract unified instead of re-implementing quest shaping in controllers.

### `backend/src/controllers/v2QuestController.ts`

Now serves both:

- `GET /v2/quests`
- `GET /v2/quests/:questId`

with the same validation rules for player-position query context.

### `shared/dto/runtime.ts`

Added narrow additive DTOs for:

- `QuestReadSummaryDTO`
- `V2QuestListResponseDTO`

The DTO change stays small and practical; it does not redesign the broader DTO layer.

---

## Tests added

Added `backend/src/tests/v2-quest-list.test.ts`.

Covered scenarios:

1. eligible quest summary appears with correct runtime state
2. completed one-shot quest summary shows completed / not eligible
3. repeatable cooldown quest summary shows cooldown-active state
4. stake-gated quest summary shows correct gating
5. lat/lng affects distance and eligibility consistently
6. v2 quest list stays consistent with both:
   - v2 quest detail
   - `evaluate`

Verification run:

- `npm --prefix backend run test`
- `npx tsc --noEmit --project backend/tsconfig.json`

Both pass.

---

## What still remains bridge behavior

- The list endpoint still sits on top of MVP quest rows and additive runtime projection
- It still reuses current backend quest loading that ultimately originates from legacy world/zone data loading
- Search is not yet redirected to this seam
- The frontend still primarily uses legacy/adaptive list flows
- Canonical quest-instance read models still do not exist

So 5B gives us a clean v2 quest list contract, but not the final canonical quest discovery/search architecture.

---

## Recommended next milestone

### Milestone 5C

Use the new quest-first list/detail seam as the base for search/discovery:

1. add a v2 quest search/list query path backed by the same projection model
2. move any low-risk read consumers from legacy zone-centric quest listing onto `/v2/quests`
3. after that, start the same dedicated read-seam work for encounters

The key rule remains:

extend clean v2 read/write seams first, then migrate consumers, and only later pursue the larger canonical model shift.
