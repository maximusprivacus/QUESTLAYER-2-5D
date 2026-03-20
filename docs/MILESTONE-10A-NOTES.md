# Milestone 10A - Frontend Adoption Pass for v2 Quest Seams

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Move the main frontend quest read flows onto the dedicated v2 quest backend seams without a broad UI rewrite.

This pass stayed intentionally additive:

- quest UI presentation remains stable
- legacy quest reads were not removed abruptly
- dedicated v2 quest list/detail reads are now the primary low-risk frontend read path

---

## New frontend quest v2 API coverage

Extended:

- `frontend/src/runtime/v2ContentApi.ts`
- `frontend/src/runtime/index.ts`

Added centralized frontend reads for:

- `GET /v2/quests`
- `GET /v2/quests/:questId`

This keeps quest v2 fetch logic out of page components and matches the same adoption pattern already used for v2 places/zones.

---

## Extended adapter boundary

Extended:

- `frontend/src/game/v2ContentAdapters.ts`
- `frontend/src/game/types.ts`

The adapter layer now translates:

- `QuestReadSummaryDTO`
- `QuestReadDetailDTO`

into the existing frontend quest consumption shape.

The adapter preserves useful legacy fields when they still matter to the current UI, including:

- `validationPayload`
- legacy description fallback
- existing reward tier fields

While also attaching runtime-aligned v2 fields such as:

- `runtimeAvailabilityState`
- `runtimeProgressState`
- `gating`
- `isRepeatable`
- `cooldownUntilAt`
- `nextEligibleAt`
- `lastCompletedAt`
- `autoCompletableNow`
- `runtimeDistanceMeters`
- `placeRef`

---

## Frontend quest read paths now using v2 seams

### Explore quest browsing

`QuestLayerPage` now loads:

- `GET /v2/quests` as the primary quest browse/discovery read

The Explore quest list is now primarily backed by projection-aligned v2 quest summaries, while still merging legacy fields where the current UI needs them.

This allows the quest list to surface:

- runtime-aligned availability
- cooldown state
- gating
- repeatability
- `autoCompletableNow`
- runtime distance
- `placeRef`-backed place labels when available

### Quest detail modal in the main shell

Selected quest detail in `QuestLayerPage` now uses:

- `GET /v2/quests/:questId` as the primary read path

The selected quest is adapted back into the current modal shape, with legacy detail used only as fallback.

The modal remains visually familiar, but now receives runtime-aligned quest state for:

- gated quests
- cooldown-active repeatable quests
- auto-ready quests
- canonical place linkage

### Standalone quest page

`frontend/src/pages/quest/[questId].tsx` now also uses:

- `GET /v2/quests/:questId` as the primary quest read

And keeps the existing quest/zone legacy reads as fallback so deep links remain stable during this migration pass.

---

## Presentation impact

Visual behavior remains intentionally stable.

This was a read-path migration, not a quest UI redesign.

Only lightweight runtime indicators were added:

- gated badge
- cooldown badge
- repeatable badge
- auto-ready badge
- optional linked place label
- cooldown/gating helper messaging inside quest detail

---

## Legacy fallback behavior

Current fallback strategy:

- `QuestLayerPage` still falls back to legacy `/zones/quest/:questId` when v2 quest detail fails
- standalone quest detail still falls back to legacy `/zones/quest/:questId`
- zone review data still comes from legacy `/zones/:zoneId`
- map/world/bootstrap flow remains on the existing legacy/adaptive world payload

This keeps frontend quest adoption low-risk while backend/runtime truth stays centralized in the v2 quest seam.

---

## What still remains on legacy flows

- quest completion writes still go through legacy `/quests/complete`
- map/world quest rendering is still rooted in the legacy world bootstrap payload
- some zone-owned quest data still arrives through the old world package and is only enriched by v2
- there is still no dedicated quest-first frontend state module beyond the current page/shell adoption pass

---

## Tests and verification

Added/updated:

- `frontend/test/v2-quest-adapters.test.ts`
- `frontend/test/index.test.ts`
- `frontend/test/routing-smoke.test.ts`

Verified:

- `npm run test:frontend`
- `npx tsc --noEmit -p frontend/tsconfig.json`
- `npm --prefix frontend run build`

---

## Recommended next step

The clean next step after 10A is either:

- a **frontend adoption pass for v2 encounter seams**, so quest and encounter detail/runtime surfaces stay aligned in the shell
- or a **quest-first frontend state extraction pass**, so `QuestLayerPage` stops owning as much mixed legacy/v2 adaptation logic directly
