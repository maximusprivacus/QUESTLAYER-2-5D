# Milestone 8E – External-Backed Place Overlay Adapter Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Allow QuestLayer to enrich its existing read-only place social overlay from an external MAP-FOLLOW-style source while preserving:

- QuestLayer's own place-first contracts
- QuestLayer's own UI interpretation
- current gameplay/runtime behavior

This milestone remains read-only and additive.

---

## Adapter seam added

Added:

- `backend/src/services/externalPlaceOverlayAdapter.ts`

This is a focused read-only adapter seam that resolves external overlay data by:

1. `placeId`
2. `placeKey` fallback

The seam is intentionally isolated so it can later be swapped from today's DB-backed snapshot/cache representation to a different sync or fetch mechanism.

---

## External payload shape assumed

The adapter maps a narrow external payload contract with fields such as:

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

Current implementation stores this in a narrow additive cache/snapshot table:

- `external_place_overlay_snapshots`

This keeps the QuestLayer seam stable without hard-coding direct runtime coupling to an external app.

---

## Merge and fallback rules

`backend/src/services/placeMetaService.ts` now applies merge rules in one place:

### External data takes precedence for overlay-like social signals

- followable enabled/slug
- follower counts
- activity recency
- post / collection counts
- latest media preview
- curator refs
- external feed flags
- surface hints
- overlay `source`
- overlay `updatedAt`

### Canonical place metadata remains the fallback

If no external row exists:

- existing place metadata continues to shape `socialMeta`
- seeded/backfilled defaults still work
- contracts stay stable

If external data is only partially present:

- missing values fall back to QuestLayer's existing place metadata hooks where possible

---

## Place contract impact

The place-first API shape did not change structurally.

Still used:

- `GET /v2/places/:placeId`
- `GET /v2/places`

The existing additive `socialMeta.overlay` contract now supports external-backed enrichment through:

- `source`
- `updatedAt`

No DTO names were changed to reflect MAP-FOLLOW screens or UI concepts.

---

## Why this preserves separate UI interpretation

QuestLayer and MAP-FOLLOW must remain visually distinct even when they share place identity.

This milestone preserves that by:

- keeping the contract presentation-independent
- exposing only generic place-social overlay fields
- making the adapter enrich data, not UI semantics

So the shared layer is:

- canonical `Place`
- generic read-only social overlay data

But each product still decides how to render and prioritize that data.

---

## Tests added / extended

Extended place tests to verify:

1. external overlay data maps correctly into place detail
2. external overlay data maps correctly into place list
3. `placeKey` fallback works when `placeId` is absent in external data
4. missing external data falls back cleanly
5. existing place / zone / quest / runtime linkage remains intact

Covered files:

- `backend/src/tests/v2-place-read.test.ts`
- `backend/src/tests/v2-place-list.test.ts`

---

## Remaining limitations

Still missing:

- real remote fetch or sync job from MAP-FOLLOW
- freshness policy / cache invalidation strategy
- stronger ownership/reconciliation rules between local and external metadata
- real follower/activity/media counts from a live external source

---

## Recommended next step

The clean next step is a first sync or projection milestone that populates `external_place_overlay_snapshots` from MAP-FOLLOW-owned place-social data on a controlled refresh path, while keeping QuestLayer's canonical `Place` model and UI interpretation unchanged.
