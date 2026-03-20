# Milestone 11A Notes

## Scope

Milestone 11A introduces the first clean Route seam in QuestLayer:

- canonical persisted `routes`
- ordered persisted `route_checkpoints`
- persisted per-player `route_progress`
- persisted per-player `route_checkpoint_reaches`
- dedicated v2 route list/detail reads
- a small backend runtime seam for activating route progress and advancing checkpoints in order
- minimal frontend read/adaptation helpers for v2 route payloads

This pass keeps the UI stable and does not attempt to ship a full navigation UX yet.

## Persistence Added

Additive schema tables:

- `routes`
  - canonical route identity
  - `route_kind`
  - optional `place_id` / `zone_id` anchor refs
  - `estimated_duration_min`
  - enablement + timestamps
- `route_checkpoints`
  - ordered checkpoint records per route
  - checkpoint coordinates
  - checkpoint radius
  - optional `place_id` / `zone_id` refs
- `route_progress`
  - per-wallet route status
  - completed checkpoint count
  - active checkpoint pointer
  - started / last-checkpoint / completed timestamps
- `route_checkpoint_reaches`
  - replay-safe per-wallet reached-checkpoint rows
  - preserves checkpoint order history

## Seed / Backfill Path

`database/seed.ts` now includes `ensureRoutes()`:

- if routes already exist, it leaves them untouched
- if routes are missing, it derives a small stable starter route set from existing seeded/backfilled zones with place linkage
- fresh DB init gets routes automatically
- existing seeded/test DBs also get route backfill during `initializeDatabase()`

This keeps the migration additive without requiring a broad authored route CMS yet.

## New Backend Seams

### Runtime / progress seam

`backend/src/services/routeRuntimeService.ts`

- loads canonical routes + ordered checkpoints
- projects per-player route progress
- derives next checkpoint semantics
- computes `distanceToStartMeters`
- supports backend-side activation of a route
- supports ordered checkpoint reach progression
- rejects out-of-order checkpoint progression
- keeps duplicate checkpoint reaches idempotent

Current runtime semantics:

- first unread checkpoint is the `nextCheckpoint`
- completing the final checkpoint marks the route `completed`
- duplicate reach of an already-completed checkpoint is treated as a no-op
- activating one route idles other active routes in the same layer for that wallet

### Read seam

`backend/src/services/routeReadService.ts`

- powers route-first list/detail shaping
- keeps list/detail aligned to the same persisted progress projection
- maps ordered checkpoint summaries with `pending` / `next` / `completed` state

## New Endpoints

### `GET /v2/routes`

Supported query params:

- `wallet_address`
- `layer_id`
- `query`
- `route_kind`
- `progress_state`
- `lat`
- `lng`

Response shape highlights:

- route identity + core fields
- route kind
- checkpoint count
- estimated duration
- anchor `placeRef` / `zoneRef`
- `distanceToStartMeters`
- progress block:
  - `progressState`
  - `completedCheckpointCount`
  - `checkpointCount`
  - `nextCheckpointRef`
  - timestamps

### `GET /v2/routes/:routeId`

Adds:

- ordered checkpoint summaries
- checkpoint location / radius
- per-checkpoint status:
  - `pending`
  - `next`
  - `completed`

## Frontend Minimal Consumption Seam

Added:

- `fetchV2RouteList()`
- `fetchV2RouteDetail()`
- `adaptV2RouteSummary()`
- `adaptV2RouteDetail()`
- frontend `RouteSummary` / `RouteDetails` types

This is intentionally API/adaptation-only:

- no broad shell redesign
- no new route panel
- no new navigation overlay UI

## Tests Added

Backend:

- `backend/src/tests/route-runtime.test.ts`
  - activation
  - ordered progression
  - next-checkpoint behavior
  - duplicate reach idempotency
  - out-of-order rejection
- `backend/src/tests/v2-route.test.ts`
  - route list summary fields
  - route detail checkpoint ordering
  - route list/detail progress consistency

Frontend:

- `frontend/test/v2-route-adapters.test.ts`
  - route summary adapter
  - route detail adapter
  - v2 route API/adaptation helper exposure

## Verification

Verified in this pass:

- `npm --prefix backend run build`
- `npm --prefix backend run test`
- `npx tsc --noEmit -p frontend/tsconfig.json`
- `npm run test:frontend`
- `npm --prefix frontend run build`

## Intentional Limitations

Still intentionally out of scope for 11A:

- no route navigation UI in the shell yet
- no public route mutation endpoint yet for activate / checkpoint reach
- no evaluate-driven checkpoint advancement yet
- no route-linked quest authoring model yet
- no map overlay / turn-by-turn path rendering yet
- no anti-spoof / movement-validation logic beyond ordered persisted checkpoint progression

For now, route progression is a trustworthy backend seam and public read surface, but not yet a full player-facing interaction loop.

## Recommended Next Step

Clean next milestone after 11A:

- expose a narrow public route progress mutation seam
  - activate route
  - checkpoint reach / advance
- then wire that seam into navigation hints and low-risk shell UI adoption

That would turn the current route read/runtime foundation into the first real player-facing navigation loop.
