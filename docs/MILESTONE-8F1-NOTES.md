# Milestone 8F.1 – Bulk External Place Overlay Refresh Checkpoint Flow

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Extend QuestLayer's controlled external overlay refresh/import seam so it can consume MAP-FOLLOW bulk place overlay exports efficiently using:

- `updatedAfter`
- `maxUpdatedAt`

This milestone is intentionally additive.

It does **not** introduce:

- a scheduler
- a background worker
- cross-app write sync
- frontend rewrites

---

## What was added

Extended:

- `backend/src/services/externalPlaceOverlayRefreshService.ts`

New bulk capability:

- fetch `GET /api/place-overlays`
- optionally pass `updatedAfter`
- optionally pass `limit`
- import many overlay items in one run
- upsert snapshots into `external_place_overlay_snapshots`

The existing single-place refresh path remains intact:

- `refreshExternalPlaceOverlay(...)`

Bulk refresh is additive through:

- `refreshExternalPlaceOverlaysBulk(...)`

---

## Checkpoint storage

Added DB storage:

- `external_place_overlay_refresh_checkpoints`

Stored fields include:

- `source_name`
- `last_successful_max_updated_at`
- `last_refresh_attempted_at`
- `last_refresh_completed_at`
- `last_generated_at`
- `last_result_status`
- `last_error`

Default source used by the service:

- `map-follow`

---

## Bulk refresh flow

The bulk refresh flow now works like this:

1. load the existing checkpoint for the source
2. choose `updatedAfter`
   - explicit input wins
   - otherwise use `last_successful_max_updated_at`
3. call MAP-FOLLOW bulk export
4. validate the bulk envelope
5. validate each item individually
6. resolve each item against QuestLayer canonical place identity using:
   - `placeId`
   - fallback `placeKey`
7. upsert valid items into `external_place_overlay_snapshots`
8. update the checkpoint

---

## Partial success behavior

Bulk import is intentionally safe by default.

### When the bulk request fails

- existing snapshots remain untouched
- the checkpoint does not advance
- failure metadata is recorded

### When some items are invalid

- valid items are still imported
- invalid items are skipped
- the checkpoint does **not** advance

This is deliberate:

- QuestLayer can retry the same refresh window later
- invalid items do not cause silent checkpoint drift

### When the bulk response is empty

- no snapshots are changed
- refresh metadata is still updated
- if `maxUpdatedAt` is missing, the previous checkpoint is preserved

---

## Payload parity

Bulk import reuses the same overlay normalization path used by the single-place refresh seam.

QuestLayer still stores and exposes its own place-social interpretation.

This milestone preserves that by:

- importing external overlay data into snapshots only
- keeping QuestLayer place DTOs stable
- letting QuestLayer place read services merge snapshot data into QuestLayer-native responses

---

## Compatibility with current MAP-FOLLOW payloads

The normalization path was widened to safely accept the current MAP-FOLLOW overlay shapes, including:

- current bulk envelope metadata
- media preview objects from MAP-FOLLOW
- curator refs in current MAP-FOLLOW object form
- structured `externalSurfaceHints`

Structured hint fields are flattened into QuestLayer's existing string-array hint shape using lightweight prefixes such as:

- `topic:<slug>`
- `tag:<tag>`

This keeps QuestLayer DTO changes minimal while preserving useful external signals.

---

## Tests added

Covered:

1. successful bulk import
2. checkpoint update from `maxUpdatedAt`
3. `updatedAfter` propagation on later refreshes
4. empty bulk responses
5. invalid item handling during bulk import
6. place detail/list showing refreshed overlay data after bulk import
7. existing single-place refresh path staying intact

---

## Remaining limitations

Still intentionally missing:

- scheduled refresh orchestration
- retry/backoff policy
- pagination over large bulk exports
- chunked import jobs
- admin/manual HTTP trigger surface

The next natural step is a narrow manual/admin refresh entry point or a lightweight scheduled runner that calls the existing service and reuses the checkpoint table.
