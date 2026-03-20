# Milestone 8C – Followable-Ready Place Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Prepare QuestLayer's canonical `Place` seam so it can act as the shared place identity layer between:

- QuestLayer as gameplay/runtime owner
- MAP-FOLLOW as future social/content owner

This milestone stays intentionally narrow:

- additive sync/followable-ready place fields
- one lightweight place-meta shaping seam
- additive exposure through place detail/list contracts

Not included:

- full follows
- reviews/media/trollbox
- social write flows
- creator/content ownership migration

---

## New persistence added

Added additive fields on `places` in `database/schema.sql`:

- `followable_enabled`
- `followable_slug`
- `sync_origin`
- `external_refs_json`
- `cover_image_url`
- `activity_summary_json`

These fields are deliberately lightweight:

- enough to identify a place as followable-ready
- enough to carry sync/source metadata
- enough to attach a narrow future activity summary

They do **not** implement the social system itself.

---

## Lightweight place-meta seam

Added:

- `backend/src/services/placeMetaService.ts`

This service is the new narrow attachment point for future MAP-FOLLOW integration.

It currently shapes:

- followable summary metadata
- sync origin metadata
- external references
- cover image hook
- lightweight activity summary

This keeps place social/followable shaping out of controllers and avoids ad hoc mapping spread across services.

---

## Place contract updates

Updated:

- `GET /v2/places/:placeId`
- `GET /v2/places`

Place summary/detail DTOs now expose additive `socialMeta` fields with:

- `followable.enabled`
- `followable.slug`
- `followable.followerCount`
- `followable.recentActivityAt`
- `syncOrigin`
- `externalRefs`
- `coverImageUrl`
- `activitySummary`

Current behavior:

- follower counts are still `null`
- following state is not implemented yet
- activity summary is a stable hook, not a full activity feed

---

## Seed / backfill behavior

`database/seed.ts` now seeds/backfills followable-ready place metadata for current canonical places.

Seed/backfill currently sets pragmatic defaults such as:

- `followable_enabled = true`
- `followable_slug = place.slug`
- `sync_origin = questlayer_seed` or `zone_backfill`
- `external_refs_json` pointing at the source zone anchor
- narrow empty activity summary payload

This gives the place seam stable sync-ready structure immediately without requiring MAP-FOLLOW to exist inside this repo yet.

---

## Existing seams preserved

The following stay intact:

- `zones.place_id`
- quest `placeRef`
- runtime visibility `places`
- runtime zone/quest place linkage
- existing v2 place detail/list behavior

No gameplay/runtime contract was removed or reworked.

---

## Tests added / extended

Extended place tests to cover:

1. place detail includes additive followable-ready metadata
2. place list includes additive followable-ready metadata
3. missing social metadata falls back safely on detail
4. missing social metadata falls back safely on list
5. existing zone / quest / runtime place linkage remains intact

Covered files:

- `backend/src/tests/v2-place-read.test.ts`
- `backend/src/tests/v2-place-list.test.ts`

---

## Why this helps MAP-FOLLOW integration

This milestone makes `Place` a stronger shared identity seam because each place can now carry:

- canonical identity
- canonical gameplay linkage
- stable social/followable capability flags
- sync/source metadata
- future activity summary hooks

That means MAP-FOLLOW can later attach creator posts, follows, collections, comments, or reactions to the same place identity instead of inventing a parallel location graph first.

---

## What still remains for future place social work

Still missing:

- real follow state
- follower counts
- post/comment/reaction ownership
- media/cover pipelines
- review migration to place ownership
- sync jobs / reconciliation logic with external social owners

### Recommended next step

The clean next step after 8C is **Milestone 8D: first followable place overlay seam**:

1. add a stable followable summary contract with optional counts/state
2. introduce a thin read-only place activity summary projection
3. keep QuestLayer as canonical place owner while allowing MAP-FOLLOW to become a social projection owner

That would turn today's followable-ready storage seam into the first real cross-project place integration contract.
