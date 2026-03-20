# Milestone 1 – Cell-Evaluation Runtime Skeleton

**Status:** Complete (first pass)  
**Date:** 2026-03-20

---

## What was added

### 1. Shared DTO types (`shared/dto/`)

| File | Contents |
|------|----------|
| `common.ts` | `EntityRefDTO`, `GeoPointDTO`, `ResponseMetaDTO`, `ActionAffordancesDTO`, `GatingStatusDTO`, `GridCellSummaryDTO`, `NavigationHintsDTO`, `UiHintsDTO`, progress patch DTOs (`Zone`, `Quest`, `Route`, `Encounter`), `LayerProfileOverlayDeltaPatchDTO`, event/delta/error envelopes |
| `runtime.ts` | `LayerManifestDTO`, visibility slice DTOs, `ProfileSummaryDTO`, `StakingSummaryDTO`, `LayerBootstrapResponseDTO`, `CellEvaluateRequestParams`, `AuthoritativePositionDTO`, `CellEvaluateResponseDTO` |
| `index.ts` | Barrel re-export |

Both `backend/tsconfig.json` and `frontend/tsconfig.json` now include `../shared/**/*.ts`.

### 2. Backend v2 endpoints

| Endpoint | File | Description |
|----------|------|-------------|
| `GET /v2/layers/:layerId/bootstrap` | `controllers/v2RuntimeController.ts` | Returns `LayerBootstrapResponseDTO` using existing layer/grid/profile/staking services |
| `GET /v2/layers/:layerId/cells/:cellCode/evaluate` | same | Returns `CellEvaluateResponseDTO` with authoritative position, visibility, events, deltas |

Supporting service: `services/evaluateService.ts` — adapts MVP data into v2 DTO shapes.

### 3. Idempotency scaffold

In `evaluateService.ts`:
- Derives `transitionKey` from `layerId + walletAddress + prevCellCode + currentCellCode`.
- In-memory LRU cache (500 entries, 30s TTL).
- Duplicate requests within the window return the cached response with `idempotentReplay: true`.
- **Limitation:** process-local only; production needs Redis or DB persistence.

### 4. Frontend runtime hooks (`frontend/src/runtime/`)

| Hook | Purpose |
|------|---------|
| `useRenderPosition` | Tracks smooth visual position, resolves nearest `candidateCellCode` from known cells |
| `useCellTransitionGate` | Debounced gate (150ms dwell) that fires transitions only when candidate != authoritative |
| `useWorldEvaluationStore` | Orchestrates bootstrap + evaluate fetch calls, tracks `nearbyCells`, `visibility`, `lastEvaluation` |
| `useSelectionState` | Selected/focused entity ref tracking (placeholder) |
| `useNavigationState` | Navigation target, active route, hints (placeholder) |
| `useV2RuntimeBridge` | Glue hook connecting all the above; bootstraps on layer change, feeds position to gate, fires evaluate on transition, updates cell overlay |
| `v2Api.ts` | Thin fetch wrappers for the v2 endpoints |

### 5. MapCellOverlay (`frontend/src/map/MapCellOverlay.ts`)

`MapCellOverlayExtension` implementing `QuestMapExtension`:
- Renders current authoritative cell (green fill), traversed cells (faded), nearby cells (subtle outline).
- Uses MapLibre GeoJSON source + fill/line layers.
- Updated automatically by the v2 runtime bridge.

### 6. Integration into QuestLayerPage

- Added `useV2RuntimeBridge` hook call (lines ~390-395).
- Added `v2Runtime.cellOverlay` to the `mapExtensions` array so it renders alongside existing ghost overlays.
- **No existing behavior was removed or modified** — the v2 loop runs alongside the existing world sync.

---

## What is still stubbed

| Area | Status |
|------|--------|
| Encounter spawning/visibility/resolution | Empty arrays in responses |
| Route progress tracking | Empty arrays |
| Profile overlay deltas (XP/badge changes) | Always `null` |
| Events (cell_entered, zone_entered, etc.) | Empty envelope returned |
| Quest progress patches from evaluate | Empty arrays |
| Place entities | Not implemented |
| Canonical zone/quest templates vs instances | Not split yet |
| Authoring flow | Not touched |
| Unified search | Not touched |
| Full DB migration to canonical model | Not started |

---

## What the next milestone should implement

### Milestone 2 targets

1. **Cell transition events** — emit `cell_entered`/`cell_exited` events from evaluate, with real zone boundary checks.
2. **Zone visibility from position** — resolve which zones the player is inside/nearby using existing geometry data.
3. **Quest progress patches** — track completed quests and return real progress data in evaluate responses.
4. **Profile overlay deltas** — compute XP/reputation changes from cell transitions and return them.
5. **Encounter spawn MVP** — implement basic riddle-encounter spawning tied to cell transitions.
6. **Frontend event processing** — consume events from evaluate responses and display toasts/notifications.
7. **Frontend cell grid polish** — cell labels, hover states, debug panel showing evaluation data.
8. **Persistent idempotency** — move from in-memory to Redis/DB-backed replay cache.
