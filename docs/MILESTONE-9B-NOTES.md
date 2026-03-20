# Milestone 9B - Dedicated v2 Zone List/Search Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Make `Zone` discoverable as a first-class backend surface by adding a dedicated v2 zone list/search endpoint aligned with:

- the v2 zone detail seam
- evaluate visibility/runtime truth
- canonical `placeRef` linkage
- projection-backed quest summaries
- persisted encounter visibility counts

This milestone stays additive.

It does not remove legacy zone list flows.
It does not rewrite frontend consumers.

---

## New endpoint

Added:

- `GET /v2/zones`

Supported query params:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`
- `query`
- `availability`
- `place_id`
- `zone_kind`
- `limit`

If `lat` or `lng` is provided, both must be provided.

---

## Response shape

Each zone summary now exposes:

- zone identity and core zone fields
- `placeRef`
- timing summary:
  - `startsAt`
  - `endsAt`
  - `lifecycle`
  - `timeRemainingSec`
- runtime summary:
  - `availabilityState`
  - `presenceState`
  - `gating`
  - `distanceMeters`
- `lootPreview`
- `activeQuestCount`
- `visibleEncounterCount`

The list response shape mirrors the new zone detail seam wherever practical, without pulling in full linked quest and encounter arrays for every row.

---

## Centralized zone list/detail shaping

Refined:

- `backend/src/services/zoneReadService.ts`

This service now centralizes both:

- `buildV2ZoneReadResponse(...)`
- `buildV2ZoneListResponse(...)`

Shared mapping now covers:

- timing projection
- runtime state projection
- `lootPreview`
- canonical `placeRef`
- encounter visibility aggregation per zone

So zone detail and zone list no longer drift apart through separate ad hoc mappers.

---

## Alignment across seams

### Zone detail and zone list

Both now use the same summary/runtime mapping logic, so:

- timing fields match
- gating fields match
- distance behavior matches
- counts and place linkage stay consistent

### Evaluate

Zone list/detail runtime continues to align with evaluate-visible zone truth for:

- stake gating
- inactive/scheduled timing
- place linkage
- player-relative presence context

### Quests and encounters

- `activeQuestCount` comes from the zone's linked quest surface
- `visibleEncounterCount` is derived from the same encounter visibility projection used by evaluate

---

## Tests added

Added:

- `backend/src/tests/v2-zone-list.test.ts`

Covered scenarios:

1. zone list returns active, scheduled, and gated zones with correct runtime summary fields
2. query filtering works
3. availability filtering works
4. `place_id` filtering works
5. `lat`/`lng` add consistent `distanceMeters`
6. zone list remains consistent with zone detail and evaluate for the same player context

---

## Remaining limitations

- zone search is still a pragmatic first pass:
  - text search is simple in-memory filtering over current zone summary fields
  - there is no deeper indexed discovery contract yet
- there is still no dedicated v2 unified search contract spanning all entity types
- zone runtime is still derived from existing zone summary state rather than a persisted zone runtime projection layer
- the frontend has not yet been migrated to consume the new zone seam directly

---

## Recommended next step

The clean next step after 9B is a **unified v2 search/discovery seam** or a **zone-driven frontend adoption pass**, depending on whether backend discoverability or frontend read-path migration is the more urgent product need.
