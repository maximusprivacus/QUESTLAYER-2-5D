# Milestone 5A – Dedicated v2 Quest Read Contract

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Add a clean dedicated v2 quest read/detail endpoint that exposes projection-backed quest runtime state directly, without relying on the older zone-centric quest read shape.

This milestone keeps the legacy quest read path intact, but introduces a clearer contract for future v2 read consumers.

---

## New endpoint

Added:

- `GET /v2/quests/:questId`

Supported query params:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`

`lat` and `lng` are optional, but if one is present the other must also be present.

These let the endpoint project distance-sensitive and eligibility-sensitive runtime state using the same player context model as `evaluate`.

---

## Response shape and purpose

The new response is a dedicated v2 quest read payload, not a zone wrapper.

It now cleanly exposes:

- quest identity
- core quest fields
- reward preview
- claim hint
- zone reference
- projection-backed runtime state

The response is backed by:

- `shared/dto/runtime.ts`
- `backend/src/services/questReadService.ts`

The runtime section includes:

- `availabilityState`
- `progressState`
- `gating`
- `isRepeatable`
- `cooldownUntilAt`
- `nextEligibleAt`
- `lastCompletedAt`
- `autoCompletableNow`
- `distanceMeters`

The reward section includes:

- XP reward
- resolved money reward preview
- locked-tier hint
- latest claim hint when available

---

## How it differs from the legacy quest read path

### Legacy path

- `GET /zones/quest/:questId`
- still returns the older quest + zone-centric structure
- still exists for current frontend compatibility

### New v2 path

- `GET /v2/quests/:questId`
- returns a quest-first dedicated payload
- does not depend on zone-centric response wrapping
- uses `questRuntimeService` directly through a focused read mapper

So both paths coexist, but the v2 path is the cleaner contract for future quest detail/read consumers.

---

## What runtime truth is now centralized

The following runtime truth is now centralized through `questRuntimeService` and used by:

- `evaluate`
- legacy quest read/list shaping
- the new v2 quest read endpoint

Shared runtime truth now covers:

- completion truth
- cooldown truth
- stake gating
- live/inactive gating
- repeatability
- AUTO eligibility
- distance-sensitive availability
- claim hint projection

This removes another major source of read/runtime drift.

---

## Files added / changed

Main additions:

- `backend/src/controllers/v2QuestController.ts`
- `backend/src/services/questReadService.ts`
- `backend/src/tests/v2-quest-read.test.ts`
- `docs/MILESTONE-5A-NOTES.md`

Main updates:

- `backend/src/routes/index.ts`
- `shared/dto/runtime.ts`
- `shared/dto/index.ts`

---

## Tests added

Added dedicated backend HTTP tests for the new endpoint covering:

1. eligible projection-backed quest read
2. completed one-shot quest read
3. repeatable cooldown quest read
4. stake-gated quest read
5. lat/lng affecting distance and eligibility
6. consistency with `evaluate` for the same player context

Verification run:

- `npm --prefix backend run test`
- `npx tsc --noEmit --project backend/tsconfig.json`

Both pass.

---

## What still remains bridge behavior

- The v2 quest read payload still sits on top of MVP quest rows plus additive runtime projection
- `placeRef` and `routeRef` remain `null` placeholders for now
- This is still not a canonical quest-instance read model
- Search/read unification has not happened yet
- The current frontend still primarily uses older/adaptive read paths

So 5A gives the backend a clean dedicated v2 quest read contract, but not the final canonical quest read architecture.

---

## Recommended next milestone

### Milestone 5B

Use the new dedicated quest read contract as the start of a broader v2 read-side seam:

1. align quest search/list shaping with the same projection-backed read model
2. add a v2 quest summary/list endpoint if needed
3. then apply the same pattern to encounter reads once encounter runtime work starts

The key principle stays the same:

keep extending clean v2 read/write seams before attempting a full canonical migration.
