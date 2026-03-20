# Milestone 9C - Frontend Adoption Pass for v2 Place/Zone Seams

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Begin moving frontend read flows onto the dedicated v2 place/zone backend seams without a broad UI rewrite.

This milestone is intentionally additive:

- world/map/bootstrap flow stays intact
- legacy reads are not removed abruptly
- v2 seams are adopted first where the risk is low

---

## New frontend API layer

Added:

- `frontend/src/runtime/v2ContentApi.ts`

This centralizes frontend reads for:

- `GET /v2/zones`
- `GET /v2/zones/:zoneId`
- `GET /v2/places`
- `GET /v2/places/:placeId`

So place/zone v2 fetch logic is no longer scattered across page components.

---

## New adapter boundary

Added:

- `frontend/src/game/v2ContentAdapters.ts`

This file provides the low-risk translation boundary between:

- v2 zone/place DTOs
- existing frontend `ZoneSummary` / `ZoneDetails` consumption

It allows the UI to adopt runtime-aligned data without forcing an immediate redesign of the rest of the shell.

---

## Frontend read paths now using v2 seams

### Explore zone browsing

`QuestLayerPage` now loads:

- v2 zone list summaries
- nearby v2 place summaries

These are merged onto existing zone rows for Explore so the browse experience can use:

- runtime-aligned timing
- runtime-aligned distance
- gating
- `placeRef` / linked place context
- visible encounter counts

The legacy world payload still remains the fallback and still powers the map/world shell.

### Zone detail panel

Selected zone detail now uses:

- `GET /v2/zones/:zoneId` as the primary read path

The panel now receives:

- runtime-aligned zone timing/state
- linked quest summaries
- linked encounter summaries
- canonical `placeRef`

Legacy `GET /zones/:zoneId` is still called as a fallback and to preserve review data during this migration pass.

### Place enrichment

The zone Explore/detail flows now also consume:

- `GET /v2/places`
- `GET /v2/places/:placeId`

Used for:

- linked place labels in Explore
- linked place detail block in zone detail
- existing `socialMeta` / overlay hooks

No MAP-FOLLOW UI concepts were introduced in the frontend.

---

## Presentation impact

Visual behavior remains intentionally stable.

This was a read-path migration, not a redesign.

Only lightweight additions were made:

- linked place metadata in zone Explore/detail
- zone gating visibility in the detail panel
- live encounter summary block in the zone detail panel

---

## Legacy fallback behavior

Current fallback strategy:

- map/world still reads legacy `/layers/:layerId/world`
- review data still comes from legacy `/zones/:zoneId`
- if v2 zone/place reads fail, the UI falls back to existing legacy zone state where practical

This keeps the app stable while the frontend adoption is still partial.

---

## What still remains on legacy flows

- map/world zone rendering is still driven by the legacy world payload
- quest detail/read path is still primarily legacy/adaptive in the shell
- standalone quest page still uses the older quest read path
- there is still no first-class place panel/screen in the frontend

---

## Tests and verification

Added/updated:

- `frontend/test/v2-place-zone-adapters.test.ts`
- `frontend/test/index.test.ts`
- `frontend/test/ghost-state-transitions.test.ts`

Verified:

- `npm run test:frontend`
- `npx tsc --noEmit -p frontend/tsconfig.json`
- `npm --prefix frontend run build`

---

## Recommended next step

The clean next step after 9C is a **quest/frontend adoption pass for the v2 quest seams** or a **dedicated place panel/screen adoption pass**, depending on whether the product needs deeper runtime consistency first or explicit place-first UX next.
