# Milestone 10C - Shell State Extraction Pass

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Reduce `QuestLayerPage` ownership by moving mixed entity selection, modal/sheet transitions, detail loading, fallback reads, and encounter interaction flow into focused frontend hooks.

This pass stayed intentionally additive:

- shell presentation remains visually stable
- existing v2-primary / legacy-fallback behavior is preserved
- orchestration moved into a few clear modules instead of many tiny abstractions

---

## State ownership extracted from `QuestLayerPage`

### Entity selection

Reworked:

- `frontend/src/runtime/useSelectionState.ts`

This hook now owns shell-level entity selection state for:

- `selectedZoneId`
- `selectedQuestId`
- `selectedEncounterId`
- `selectedPlaceId`
- `zoneOpenedFromExplore`

It also centralizes selection reset transitions such as:

- `selectZone`
- `selectQuest`
- `selectEncounter`
- `selectPlace`
- `clearAllSelections`
- `backFromExploreZoneDetail`

### Detail surface transitions

Added:

- `frontend/src/runtime/useDetailSurfaceState.ts`

This hook now owns the main detail open/close/back transition helpers for:

- drawer close
- panel open
- zone detail open
- explore-zone drill-in
- quest modal open/close
- encounter modal open/close
- explore list reset

`QuestLayerPage` still decides when to call those transitions, but no longer owns the raw transition logic inline.

### Mixed detail read orchestration

Added:

- `frontend/src/runtime/useEntityDetailState.ts`

This hook now owns the v2-primary / legacy-fallback detail loading logic for:

- zone detail
- place detail
- quest detail
- zone-scoped encounter list
- encounter detail

This moved the densest mixed read/fallback `useEffect` block out of `QuestLayerPage`.

### Encounter interaction state

Added:

- `frontend/src/runtime/useEncounterInteractionState.ts`

This hook now owns:

- encounter answer draft
- encounter busy state
- engage action flow
- resolve action flow
- prompt/outcome refresh patching

`QuestLayerPage` now delegates encounter interaction behavior instead of embedding the engage/resolve orchestration directly.

---

## What still remains in `QuestLayerPage`

`QuestLayerPage` still owns:

- the main visual shell composition
- non-entity shell state such as dock, camera, filters, messages, authoring form state, staking form state, runtime debug toggle
- world/bootstrap list fetches for v2 zone/place/quest summaries
- quest completion form state (`questionAnswer`, `scanToken`, `photoReference`)
- top-level derived presentation state such as `selectedZone`, `currentQuest`, `currentEncounter`, Explore sorting/filtering, and drawer title/back wiring

That remaining ownership is smaller and more presentation-centric than before 10C.

---

## What this unlocks next

This refactor makes later shell changes lower-risk because:

- entity selection semantics are now reusable
- modal/sheet transitions have one boundary
- mixed detail read fallback logic is no longer spread across the page
- encounter actions can evolve without further bloating `QuestLayerPage`

It also creates a cleaner path toward:

- dedicated shell state tests
- encounter/world visibility extraction
- quest completion orchestration extraction
- eventual shell decomposition into smaller route/panel controllers

---

## Verification

Added/updated:

- `frontend/test/shell-state-hooks.test.ts`
- `frontend/test/index.test.ts`
- existing v2 place/zone/quest/encounter adapter smoke tests updated to reflect hook extraction

Verified:

- `npx tsc --noEmit -p frontend/tsconfig.json`
- `npm run test:frontend`
- `npm --prefix frontend run build`

---

## Recommended next step

The clean next step after 10C is either:

- a **world/runtime shell extraction pass**, moving more bootstrap/evaluate-driven list ownership out of `QuestLayerPage`
- or a **quest interaction extraction pass**, so quest completion form state and completion orchestration stop living inline beside the rest of the shell
