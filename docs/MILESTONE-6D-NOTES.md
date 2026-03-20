# Milestone 6D – Encounter Default Layer and Dedicated List/Search Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Stabilize encounters as a reusable subsystem by:

1. extracting current inferred encounter defaults into one explicit backend seam
2. adding a clean projection-backed encounter list/search endpoint

This is still intentionally additive:

- no full authored encounter template migration yet
- no branching prompt trees
- no advanced combat systems
- no broad frontend refactor

---

## Explicit encounter default/template layer

### New seam

Added:

- `backend/src/services/encounterTemplateService.ts`

This is the first explicit encounter default/template layer in the repo.

### What it centralizes

For the current MVP bridge, the default layer now owns:

- encounter kind
- difficulty label
- spawn TTL
- engagement radius
- prompt defaults
- reward defaults
- cooldown defaults
- answer normalization

### Current source model

Defaults are still derived from zone metadata, but no longer ad hoc in multiple services.

The explicit default seam now maps:

- zone kind -> encounter kind
- loot tier -> difficulty
- radius -> engagement radius
- zone name + kind + difficulty -> prompt text / hint
- difficulty + kind -> XP reward default
- success / fail / despawn -> cooldown defaults

This is still bridge behavior, but it is now centralized and reusable.

---

## What now reuses the default seam

The new default layer is now used consistently by:

- encounter runtime projection / spawn logic
- encounter engage prompt generation
- encounter resolve reward defaults
- encounter resolve cooldown defaults

This removes the previous spread of duplicated inference across runtime and resolve code paths.

---

## New endpoint added

### `GET /v2/encounters`

Added a dedicated projection-backed encounter list/search seam.

Supported query params:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`
- `zone_id`
- `query`
- `availability`
- `engageable`
- `cooldown_active`

### Current response shape

The endpoint returns:

- `meta`
- `count`
- `encounters[]`

`encounters[]` reuses the same encounter summary contract already used in evaluate visibility:

- `VisibilityEncounterSummaryDTO`

So the first encounter-first summary/list shape is now shared across:

- evaluate visibility
- dedicated encounter list
- encounter discovery/search filters

No second search-only summary DTO was introduced.

---

## What is now aligned across evaluate / read / list / search / resolve

The following encounter runtime truth now flows through one shared seam:

- encounter kind
- difficulty label
- visibility / engageability
- gating reasons
- cooldown visibility
- resolved-state behavior
- prompt defaults
- reward defaults
- distance-sensitive projection

Concretely, the same encounter subsystem now feeds:

1. `evaluate`
2. `GET /v2/encounters/:encounterId`
3. `GET /v2/encounters`
4. `POST /v2/encounters/:encounterId/engage`
5. `POST /v2/encounters/:encounterId/resolve`

That is the first clean end-to-end encounter seam in the repository.

---

## Backend changes

### `backend/src/services/encounterTemplateService.ts`

New explicit default layer for:

- template/default inference
- prompt defaults
- reward defaults
- cooldown defaults

### `backend/src/services/encounterRuntimeService.ts`

Refactored to use the default seam for:

- encounter kind
- difficulty
- spawn TTL
- engagement radius
- despawn cooldown behavior

### `backend/src/services/encounterEngagementService.ts`

Refactored to source prompt defaults from the template/default seam instead of local inference.

### `backend/src/services/encounterResolveService.ts`

Refactored to source:

- answer normalization
- XP reward defaults
- success/fail cooldown defaults

from the same default layer.

### `backend/src/services/encounterListService.ts`

New service for the dedicated encounter list/search endpoint.

It reuses projection-backed encounter truth instead of shaping a parallel list model.

### `backend/src/controllers/v2EncounterController.ts`

Extended with:

- `GET /v2/encounters`

---

## Test coverage added

Added:

- `backend/src/tests/v2-encounter-list.test.ts`

Covered scenarios:

1. encounter list returns projection-backed runtime summaries
2. query filtering works
3. engageable and cooldown-active filters work
4. distance-sensitive list ordering stays consistent with encounter read / evaluate
5. extracted default/template layer is used consistently across runtime / read / resolve

---

## What still remains inference / bridge behavior

- Defaults still come from zone metadata, not a canonical persisted encounter-template table yet.
- Encounter summaries still represent player-specific runtime spawns, not a fully canonical encounter catalog.
- Search is still runtime encounter discovery, not a broader cross-content search contract.
- Reward defaults are still small hardcoded XP heuristics, now centralized but not yet authored.

---

## Recommended next milestone

The clean next step is **Milestone 7A: lightweight canonical encounter template persistence**:

1. introduce a narrow encounter template table or authored default record layer
2. keep the same read/list/engage/resolve contracts
3. swap zone-derived defaults for persisted encounter template defaults where available

That would preserve the current stable encounter seam while replacing the last major bridge inference with explicit content data.
