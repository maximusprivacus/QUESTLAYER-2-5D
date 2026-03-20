# Milestone 8D – Read-Only Followable Place Overlay Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Extend the canonical `Place` seam with a stable read-only followable/social overlay contract that can later be backed by MAP-FOLLOW data, while keeping QuestLayer's own UI interpretation separate.

This milestone stays intentionally narrow:

- additive backend/data-layer overlay shaping
- no social write flows
- no follow/review/media/trollbox implementation
- no frontend presentation coupling

---

## What the overlay represents

The new read-only overlay is a backend contract for place-linked social/discovery signals.

It is **not** a QuestLayer UI spec.
It is **not** a MAP-FOLLOW UI spec.

It is a stable data seam that both products can interpret differently.

Current additive overlay fields include:

- `followerCount`
- `recentActivityAt`
- `postCount`
- `collectionCount`
- `latestMediaPreview`
- `curatorRefs`
- `hasExternalFeed`
- `externalSurfaceHints`

These fields live under the existing additive place social metadata contract and remain read-only.

---

## Contract evolution

Existing `socialMeta` fields were preserved:

- `followable`
- `syncOrigin`
- `externalRefs`
- `coverImageUrl`
- `activitySummary`

This milestone adds:

- `socialMeta.overlay`

That means current consumers remain compatible while future integrations get a stronger, more explicit place overlay hook.

---

## Backend shaping seam

`backend/src/services/placeMetaService.ts` now acts as the stable read-only overlay seam.

It centralizes mapping for:

- followable summary hooks
- activity summary hooks
- media preview hooks
- curator reference hooks
- external surface hints
- external feed presence

This keeps overlay shaping out of controllers and avoids backend presentation drift.

---

## Placeholder fields vs stable hooks

### Stable hooks now

These fields are now part of the stable additive place contract:

- `socialMeta.followable.enabled`
- `socialMeta.followable.slug`
- `socialMeta.followable.followerCount`
- `socialMeta.followable.recentActivityAt`
- `socialMeta.activitySummary`
- `socialMeta.overlay`
- `socialMeta.syncOrigin`
- `socialMeta.externalRefs`
- `socialMeta.coverImageUrl`

### Placeholder values for now

The following values may remain `null` or empty until an external social source exists:

- `followerCount`
- `latestMediaPreview`
- `curatorRefs`
- `hasExternalFeed`
- `externalSurfaceHints`

This is intentional. The contract is stable; the data source is not fully connected yet.

---

## How this preserves separate UI interpretation

QuestLayer and MAP-FOLLOW must remain visually distinct even if they share place identity.

This milestone supports that by:

- exposing only presentation-independent data fields
- avoiding DTO names tied to MAP-FOLLOW screens/components
- keeping overlay semantics generic and product-neutral
- leaving all visual interpretation to downstream clients

So the shared layer is:

- canonical place identity
- read-only social overlay data

But the products still own separate UI language and rendering decisions.

---

## Seed / default behavior

Seeded/backfilled canonical places now carry empty or safe default overlay hooks via existing place metadata fields.

Examples:

- `hasExternalFeed: false`
- `externalSurfaceHints: []`
- `curatorRefs: []`
- `latestMediaPreview: null`

This makes the overlay stable for consumers even before real external data is present.

---

## Tests

Extended place read/list tests to verify:

1. place detail exposes overlay fields safely
2. place list exposes overlay fields safely
3. missing social metadata falls back cleanly
4. existing zone / quest / runtime place linkage remains intact

Covered files:

- `backend/src/tests/v2-place-read.test.ts`
- `backend/src/tests/v2-place-list.test.ts`

---

## What future MAP-FOLLOW-backed data can plug into this seam

Future MAP-FOLLOW integration can backfill or project into:

- follower counts
- post counts
- collection counts
- recency/activity timestamps
- media preview payloads
- curator references
- external feed availability
- surface hint arrays

None of that requires QuestLayer to adopt MAP-FOLLOW visual concepts directly.

---

## Remaining limitations

Still missing:

- real follow state
- real follower counts
- external feed projection jobs
- place-linked media indexing
- curator identity ownership rules
- review/comment/reaction systems

### Recommended next step

The clean next step is a first external-backed read model or sync adapter that can populate the overlay from MAP-FOLLOW-owned data sources while keeping `Place` canonical inside QuestLayer.
