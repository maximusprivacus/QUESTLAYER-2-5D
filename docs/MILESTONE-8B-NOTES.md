# Milestone 8B – Dedicated v2 Place List/Search Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Make `Place` discoverable as a first-class backend content object by adding a clean place-first list/search endpoint that does not depend on zone-centric packaging.

This milestone stays intentionally narrow:

- add `GET /v2/places`
- reuse the canonical place seam introduced in 8A
- keep detail/list shaping aligned
- avoid followable/media/review scope expansion

---

## New endpoint

### `GET /v2/places`

Added a dedicated place list/search seam in:

- `backend/src/controllers/v2PlaceController.ts`
- `backend/src/services/placeReadService.ts`

Supported query params:

- `query`
- `place_kind`
- `region`
- `locality`
- `lat`
- `lng`
- `limit`

Validation rules:

- `lat` and `lng` must be provided together
- `limit` is bounded to a small practical range

---

## Response shape

Added a dedicated list contract:

- `V2PlaceListResponseDTO`

The place summary contract now exposes:

- canonical place identity
- `name`
- `placeKind`
- `centroid`
- `localityLabel`
- `regionLabel`
- `linkedCounts`
- `distanceMeters`
- `createdAt`

This stays intentionally lightweight and avoids speculative followable/runtime fields.

---

## Centralized shaping

`backend/src/services/placeReadService.ts` now owns both:

- place detail shaping
- place list/search shaping

The shared seam now centralizes:

- canonical place row mapping
- place summary mapping
- linked zone / quest counts
- list filtering
- distance calculation when player position is supplied

This keeps place detail and place list aligned and gives later discovery/followable work one backend seam to extend.

---

## Search/filter behavior

### Text query

`query` matches against:

- place name
- slug
- locality label
- region label

### Stable filters

- `place_kind` filters by canonical place type
- `region` filters by exact normalized region label
- `locality` filters by exact normalized locality label

### Distance

When `lat` and `lng` are provided:

- each place summary gets `distanceMeters`
- results sort by distance first, then by name

Without coordinates:

- `distanceMeters` is `null`
- results sort by name

---

## What remains aligned

The following place seams are now aligned through one service:

- `GET /v2/places/:placeId`
- `GET /v2/places`

Existing additive place linkage remains intact:

- zones still expose `placeId`
- v2 quest detail/list still expose `placeRef`
- runtime visibility still exposes place references where available

No legacy zone-centric flow was removed.

---

## Tests added

Added:

- `backend/src/tests/v2-place-list.test.ts`

Covered scenarios:

1. seeded/backfilled places appear in the list
2. text query filtering works
3. `place_kind` filtering works
4. `region` and `locality` filtering work
5. `lat` / `lng` add consistent `distanceMeters`
6. place list summaries stay consistent with place detail

---

## What still remains for 8C

### Still missing

- dedicated place search ranking beyond simple text matching
- place-first activity/discovery badges
- followable place overlay state
- richer place geometry and source refs
- place ownership as the primary authoring root for more entity types

### Recommended next step

**Milestone 8C** should add the first place-centric discovery overlay:

1. richer place list/search ranking
2. first followable summary placeholders on place DTOs
3. stronger integration between place list/search and runtime visibility

That would evolve `Place` from a canonical storage/read seam into a real product-level discovery surface.
