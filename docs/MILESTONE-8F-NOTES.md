# Milestone 8F – Controlled External Place Overlay Refresh/Import Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Allow QuestLayer to refresh and store place overlay snapshots from external MAP-FOLLOW overlay endpoints while preserving:

- QuestLayer's canonical `Place`
- QuestLayer's place-first API contracts
- QuestLayer's own UI interpretation of social/place data

This milestone is intentionally explicit and controlled.

No scheduler was added.
No background orchestration was added.

---

## Refresh/import seam added

Added:

- `backend/src/services/externalPlaceOverlayRefreshService.ts`

This service is the new controlled refresh/import seam.

It:

1. loads canonical QuestLayer place identity
2. fetches external overlay data by `placeId`
3. falls back to `placeKey` when needed
4. validates/maps the external payload
5. upserts `external_place_overlay_snapshots`

This keeps fetch/import logic out of controllers and out of place read shaping.

---

## Expected external payload contract

The refresh service assumes a narrow read-only external payload with fields such as:

- `placeId`
- `placeKey`
- `followable.enabled`
- `followable.slug`
- `followerCount`
- `recentActivityAt`
- `postCount`
- `collectionCount`
- `latestMediaPreview`
- `curatorRefs`
- `hasExternalFeed`
- `externalSurfaceHints`
- `source`
- `updatedAt`

Validation is strict enough to reject clearly invalid payloads while still accepting practical partial payloads.

---

## Snapshot upsert behavior

Imported overlay data is written to:

- `external_place_overlay_snapshots`

Upsert behavior:

- refresh looks for an existing row by `place_id` or `place_key`
- if found, it updates that row
- if not found, it inserts a new snapshot row

This means repeated refreshes stay stable and do not grow duplicate snapshots for the same place identity in normal use.

---

## Merge / fallback behavior

Existing place detail/list enrichment remains unchanged in shape.

Refresh/import only affects the data source used by the existing adapter seam.

### When refresh succeeds

- imported external snapshot values are used by `externalPlaceOverlayAdapter`
- place detail/list show enriched overlay data

### When refresh fails

- existing snapshot rows remain untouched
- canonical place metadata still provides the fallback overlay
- current place contracts remain stable

### When external data is partial

- available fields are imported
- missing fields fall back to `null`, empty arrays, or local metadata as appropriate

---

## How this preserves separate UI interpretation

QuestLayer is still not coupled to MAP-FOLLOW presentation.

This milestone preserves that by:

- importing only generic place-social overlay fields
- avoiding MAP-FOLLOW UI naming in QuestLayer DTOs
- keeping QuestLayer's place-first contracts unchanged
- leaving all visual interpretation to QuestLayer clients

So MAP-FOLLOW can become the social/content owner without becoming the UI language owner inside QuestLayer.

---

## Tests added

Added:

- `backend/src/tests/external-place-overlay-refresh.test.ts`

Covered scenarios:

1. successful import and upsert from external overlay payload
2. refresh by `placeId`
3. `placeKey` fallback when `placeId` lookup returns 404
4. partial payload handling
5. invalid payload rejection without corrupting existing snapshots
6. place detail/list showing refreshed overlay data after import
7. existing place/zone/quest/runtime linkage remaining intact

---

## Remaining limitations

Still missing:

- explicit admin/internal HTTP refresh endpoint
- scheduled refresh orchestration
- retry/backoff policy
- freshness/TTL policy
- real network credentials/config lifecycle for external imports

---

## Recommended next step

The clean next step is a narrow admin/dev refresh entry point or controlled manual sync command that calls `externalPlaceOverlayRefreshService`, followed later by a small scheduled refresh strategy once MAP-FOLLOW integration behavior is stable.
