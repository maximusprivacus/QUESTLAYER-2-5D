# Milestone 8A – Canonical Place Model And First v2 Place Read Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Introduce `Place` as a first-class backend content object so zones, quests, and future place-centric features can attach to a canonical place model instead of staying purely zone-centric.

This milestone stays intentionally narrow:

- canonical persisted place storage
- seed/backfill path from current zone anchors
- first dedicated place read endpoint
- additive place linkage in existing quest/zone seams

Not included yet:

- followable state
- media galleries
- review migration to place ownership
- full authored place management

---

## New persistence added

### `places`

Added a new canonical `places` table in `database/schema.sql`.

Stored fields:

- `place_id`
- `place_key`
- `slug`
- `name`
- `place_kind`
- `latitude`
- `longitude`
- `locality_label`
- `region_label`
- `description`
- `display_geometry_geojson`
- `is_enabled`
- timestamps

### `zones.place_id`

Added additive nullable linkage:

- `zones.place_id -> places.place_id`

This is the first stable canonical attachment point from legacy zone content into the new place seam.

---

## Seed / backfill behavior

Implemented in `database/seed.ts`.

### Seed path

Seeded zones now get canonical places materialized automatically:

- one place row per seeded zone anchor
- place kind derived from the current zone kind:
  - `standard -> poi`
  - `staker_gate -> landmark`
  - `event -> synthetic_anchor`

### Backfill path

Added `ensurePlaces()` so startup can backfill existing rows safely:

1. insert configured seed places when provided
2. detect any existing zones with `place_id IS NULL`
3. materialize a stable place row from the zone anchor
4. update the zone to point at the new canonical place

This keeps current world data usable without requiring a full manual migration first.

---

## New endpoint

### `GET /v2/places/:placeId`

Added in:

- `backend/src/controllers/v2PlaceController.ts`
- `backend/src/services/placeReadService.ts`

Returns a place-first payload with:

- canonical place identity
- canonical place summary/detail fields
- linked counts
- related zone links
- related quest links

This is intentionally a clean read seam, not a full runtime projection seam yet.

---

## Existing seams now exposing place linkage

### Legacy zone seam

`backend/src/services/zoneService.ts`

Zones now carry additive canonical linkage via `placeId`.

That means existing `/zones` and `/zones/:id` responses can expose the canonical place attachment without a frontend rewrite.

### v2 quest detail/list seam

`backend/src/services/questReadService.ts`

Quest detail and list now expose:

- `placeRef`

This is derived from the linked zone's `place_id`, which gives quests a primary canonical place attachment without needing a quest-table migration yet.

### Runtime visibility seam

`backend/src/services/evaluateService.ts`

Visibility summaries now expose additive place linkage via:

- `VisibilityZoneSummaryDTO.placeRef`
- `VisibilityQuestSummaryDTO.placeRef`
- `visibility.places`

This keeps the runtime/read surfaces aligned with the canonical place model in a lightweight way.

---

## Tests added

Added:

- `backend/src/tests/v2-place-read.test.ts`

Covered scenarios:

1. seeded canonical place can be read successfully
2. place detail links expected zone and quest refs
3. quest read/list and zone seams stay linked to the same place
4. existing quest/zone behavior still works when place linkage is missing

Existing quest tests were also rerun to confirm that the new place linkage stays additive.

---

## What still remains for 8B / 8C

### Still bridge behavior

- current place backfill is mostly `zone anchor -> place` materialization
- places are canonical, but most content is still authored/owned through legacy zone-centric flows
- place geometry is still optional and mostly unset
- quests inherit `placeRef` through zone linkage rather than an explicit quest-place relation

### Clean next steps

**Milestone 8B** should add a place summary/list/search seam:

- `GET /v2/places`
- text query / locality filters
- reusable place summary DTOs

**Milestone 8C** should start place-centric projections:

- place-linked followable metadata
- place-linked activity/feed hooks
- richer canonical source refs and geometry

That would let the product move from "places exist canonically" to "places are actively navigable and discoverable first-class content."
