# Milestone 5C – Projection-Backed v2 Quest Search/Discovery Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Make quest search/discovery use the same projection-backed quest-first seam as:

- `evaluate`
- v2 quest detail
- v2 quest list

instead of inventing a separate search result shape or reintroducing legacy zone-centric packaging.

---

## Endpoint / path added

For this repository, the cleanest first version is an extension of the existing list seam:

- `GET /v2/quests`

Search/discovery is now expressed through additive query params on the same endpoint, rather than creating a parallel `/search` endpoint with a second summary contract.

---

## Supported query params

The v2 quest list/search seam now supports:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`
- `zone_id`
- `query`
- `availability`
- `repeatable`
- `auto_completable`
- `cooldown_active`

Notes:

- `lat` and `lng` must still be provided together
- `availability` supports:
  - `eligible`
  - `gated`
  - `completed`
- boolean filters support the same query conventions already used elsewhere:
  - `true`
  - `false`
  - `1`
  - `0`

This keeps the first search/discovery version narrow and practical.

---

## Response shape reuse

Search/discovery results reuse exactly the same quest-first summary contract already used by `GET /v2/quests`:

- `meta`
- `count`
- `quests[]`

Each quest summary still exposes:

- quest identity
- core quest fields
- `zoneRef`
- reward preview
- runtime projection fields

No second search-only summary DTO was introduced.

This means detail/list/search now all share one clean v2 quest-first read seam.

---

## What is now aligned across detail / list / search / evaluate

The following runtime truth is now shared across all quest-facing backend seams:

- completion truth
- cooldown truth
- stake gating
- inactive/live gating
- repeatability
- AUTO eligibility
- distance-sensitive availability
- claim hint projection

Concretely, the same runtime seam now feeds:

1. `evaluate`
2. `GET /v2/quests/:questId`
3. `GET /v2/quests`
4. filtered quest discovery via `GET /v2/quests?...`

So quest detail/list/search/evaluate are now aligned through one backend runtime truth path.

---

## Implementation notes

### `backend/src/controllers/v2QuestController.ts`

Extended list query parsing to accept search/discovery filters:

- text query
- availability
- repeatable
- auto completable
- cooldown active

### `backend/src/services/questReadService.ts`

Extended `buildV2QuestListResponse()` to apply discovery filters on top of the already projection-backed quest list.

Important:

- filtering reuses the existing quest-first summary seam
- runtime-based filters are driven from `quest.runtime`
- cooldown/completion/gating logic is not reimplemented here

This keeps search/discovery as a thin layer over the centralized runtime truth rather than another branching adapter.

---

## Tests added

Extended `backend/src/tests/v2-quest-list.test.ts` to cover:

1. text query filtering
2. distance-sensitive ordering / eligibility behavior
3. availability filtering
4. repeatable + cooldown-active filtering
5. consistency with:
   - v2 quest detail
   - `evaluate`

Verification run:

- `npm --prefix backend run test`
- `npx tsc --noEmit --project backend/tsconfig.json`

Both pass.

---

## What still remains bridge behavior

- Search/discovery still runs over the current MVP-backed quest loading path before canonical quest-instance migration
- This is still filtered list discovery, not a full dedicated search subsystem with ranking/facets/indexing
- Frontend consumers have not yet been migrated broadly onto the v2 quest list/search seam
- Canonical search across other entity types is still not part of this milestone

So 5C completes the clean backend quest seam for detail/list/search, but not the final unified discovery architecture.

---

## Recommended next milestone

### Milestone 6A

Use the now-aligned quest read seam as a base for broader discovery/runtime work:

1. start a clean v2 search contract that can later include places/zones/routes
2. migrate low-risk quest discovery consumers to `/v2/quests`
3. then begin the same dedicated detail/list/search seam for encounters once encounter runtime work starts

The key rule remains:

keep extending clean, shared v2 seams before attempting the larger canonical migration.
