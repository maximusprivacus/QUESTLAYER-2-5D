# Milestone 10B - Frontend Adoption Pass for v2 Encounter Seams

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Move the main frontend encounter read flows onto the dedicated v2 encounter backend seams without a broad UI rewrite.

This pass remained intentionally incremental:

- encounter presentation stays lightweight
- encounter logic is centralized in the frontend API/adapters
- evaluate-shaped zone payloads are now fallback data, not the primary encounter read source

---

## Extended frontend v2 encounter API coverage

Extended:

- `frontend/src/runtime/v2ContentApi.ts`
- `frontend/src/runtime/index.ts`

Added centralized frontend helpers for:

- `GET /v2/encounters`
- `GET /v2/encounters/:encounterId`
- `POST /v2/encounters/:encounterId/engage`
- `POST /v2/encounters/:encounterId/resolve`

This keeps encounter read/action logic out of page components and matches the existing v2 place/zone/quest adoption pattern.

---

## Encounter adapter boundary

Extended:

- `frontend/src/game/types.ts`
- `frontend/src/game/v2ContentAdapters.ts`

Added a focused adapter seam for:

- `VisibilityEncounterSummaryDTO`
- `EncounterReadDetailDTO`

The frontend now uses stable encounter consumption shapes for:

- zone-scoped encounter list rows
- selected encounter detail
- active prompt / engagement state
- latest outcome display

Runtime-aligned fields now flow through the adapter boundary, including:

- `availabilityState`
- `visibilityState`
- `engageable`
- `gating`
- `distanceMeters`
- `expiresAt`
- `cooldownUntilAt`
- `encounterKind`
- `difficultyLabel`
- `activePrompt`
- `latestOutcome`
- `sourceRef`

---

## Frontend encounter paths now using v2 seams

### Zone detail live encounter list

`QuestLayerPage` now loads zone-scoped encounter rows through:

- `GET /v2/encounters?zone_id=...`

This is now the primary source for the "Live encounters" block inside zone detail.

If the v2 encounter list is unavailable, the UI falls back to:

- `zoneDetails.linkedEncounters`

from the existing zone detail/evaluate-derived path.

### Selected encounter detail

Clicking an encounter row in the zone detail panel now opens a dedicated encounter sheet.

That sheet uses:

- `GET /v2/encounters/:encounterId`

as the primary detail/read source.

If this detail read fails, the UI can still render a fallback detail shell from the already-loaded encounter summary row.

### Encounter engage / resolve actions

The new encounter sheet now drives interactions through:

- `POST /v2/encounters/:encounterId/engage`
- `POST /v2/encounters/:encounterId/resolve`

This is now the primary frontend action path for encounter interaction.

---

## Presentation impact

Visual behavior remains intentionally stable and compact.

This milestone did not attempt a full encounter UX redesign.

The only additive UI changes were:

- a click-through encounter row inside zone detail
- a lightweight encounter detail sheet
- prompt / outcome / cooldown messaging inside that sheet

The existing zone panel structure and overall shell ownership remain intact.

---

## Fallback behavior

Current fallback strategy:

- zone detail still exposes evaluate-derived `linkedEncounters`
- the zone encounter block falls back to that data if `GET /v2/encounters` fails
- selected encounter detail can fall back to summary-derived data if `GET /v2/encounters/:encounterId` fails

Action paths are not dual-written:

- engage/resolve now use the dedicated v2 endpoints directly

This keeps the interaction seam clean while still allowing safe read-side fallback.

---

## What still remains legacy or evaluate-derived

- global/world encounter visibility on the map still comes from bootstrap/evaluate-driven runtime payloads
- zone detail can still render fallback encounter rows from `linkedEncounters`
- there is still no dedicated encounter-first Explore tab or standalone encounter route
- encounter interaction state is still owned locally inside `QuestLayerPage`, not yet extracted into a dedicated frontend state module

---

## Tests and verification

Added/updated:

- `frontend/test/v2-encounter-adapters.test.ts`
- `frontend/test/index.test.ts`

Verified:

- `npm run test:frontend`
- `npx tsc --noEmit -p frontend/tsconfig.json`
- `npm --prefix frontend run build`

---

## Recommended next step

The clean next step after 10B is either:

- a **frontend adoption pass for encounter/world visibility**, so map and zone encounter surfaces stop depending on evaluate-shaped fallback lists
- or a **shell state extraction pass**, so `QuestLayerPage` stops directly owning as much mixed zone/quest/encounter modal orchestration
