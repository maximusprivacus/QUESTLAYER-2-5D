# Milestone 6B – Dedicated Encounter Read and Engage Seam

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Add the first explicit encounter read/engage contract on top of the persisted encounter runtime seam introduced in 6A:

- dedicated encounter-first read endpoint
- persisted engagement start state
- replay-safe duplicate engagement handling

This milestone stays intentionally narrow:

- no encounter resolve endpoint yet
- no riddle/question prompt flow yet
- no rewards or success/fail outcomes yet
- no full canonical encounter template migration yet

---

## New endpoints

### `GET /v2/encounters/:encounterId`

Dedicated encounter-first read endpoint.

Supported additive query params:

- `wallet_address`
- `layer_id`
- `lat`
- `lng`

Purpose:

- load persisted encounter runtime state by `encounterId`
- apply runtime projection for the current player context
- return a dedicated encounter detail payload instead of relying only on evaluate-shaped map visibility

### `POST /v2/encounters/:encounterId/engage`

Starts an encounter engagement when the encounter is currently engageable.

Request body:

- `wallet_address`
- `layer_id` optional
- `lat`
- `lng`
- `client_request_id` optional

Purpose:

- validate current runtime state
- create or replay a persisted engagement record
- transition the encounter spawn into `engaged`
- return encounter detail plus engagement state

---

## Dedicated read contract added

Added small additive DTOs in `shared/dto/runtime.ts`:

- `EncounterReadRuntimeDTO`
- `EncounterReadDetailDTO`
- `EncounterEngagementDTO`
- `V2EncounterReadResponseDTO`
- `EncounterEngageResponseDTO`

The dedicated read payload now exposes:

- encounter identity
- source zone reference
- encounter kind
- difficulty label
- projected availability state
- projected visibility state
- engageable flag
- gating reasons + unlock hint
- distance meters
- expires / cooldown timestamps
- spawn status
- active engagement if present

This is the first clean encounter-first read shape in the repo.

---

## Engagement persistence added

### New table

Added `encounter_engagements` in `database/schema.sql`.

Stored fields:

- `engagement_id`
- `encounter_id`
- `layer_id`
- `wallet_address`
- `client_request_id`
- `engagement_revision`
- `started_at`
- `expires_at`
- `closed_at`
- `status`

### Current semantics

- one active engagement is reused for duplicate engage attempts by the same player on the same encounter
- optional `client_request_id` supports request-level deduplication
- engagement expiry is normalized back into runtime state
- expired active engagements release the encounter back from `engaged` to `active`

This is intentionally only enough for engage-start persistence, not for full combat/resolution state.

---

## What logic is now centralized

### `backend/src/services/encounterRuntimeService.ts`

Extended to support:

- loading encounter runtime by id
- expiry normalization for cooldowns and engagements
- projection of persisted encounter state outside evaluate-only visibility shaping
- active engagement lookup

### `backend/src/services/encounterReadService.ts`

New focused mapper/service for:

- encounter-first read shaping
- DTO mapping
- encounter detail contract generation

### `backend/src/services/encounterEngagementService.ts`

New focused service for:

- engage validation
- duplicate-safe engagement start
- persisted engagement creation
- engaged status transition

This keeps engageability rules and read shaping anchored to the same encounter runtime seam instead of scattering them across controllers.

---

## Current engage behavior

Engage succeeds only when:

- encounter exists
- encounter has not expired
- encounter is still visible in the current slice
- encounter projection says it is engageable
- gating reasons are empty

Engage is blocked for:

- stake-gated encounters
- distance-gated encounters
- cooldown-gated encounters
- expired encounters
- encounters no longer visible in the active slice

Duplicate engage requests now return the same active engagement record instead of creating multiple active rows.

---

## Backend test coverage added

Added `backend/src/tests/v2-encounter.test.ts`.

Covered scenarios:

1. encounter read returns projection-backed runtime state
2. engage succeeds when encounter is engageable
3. engage is blocked when gating fails
4. duplicate engage does not create duplicate active engagement rows
5. expired encounter cannot be engaged
6. encounter read remains consistent with evaluate for the same player context

---

## What is still intentionally unsupported

Milestone 6B still does **not** implement:

- encounter resolve endpoint
- riddle/question prompt generation
- answer validation
- reward grants
- success/fail outcome state
- encounter-linked quest unlock effects
- canonical authored encounter templates
- dedicated encounter list/search endpoints

This seam is explicitly about read + engage start only.

---

## Recommended next milestone

The clean next step is **Milestone 6C: encounter resolve/riddle MVP**:

1. add engagement-bound prompt/read state
2. add `POST /v2/encounters/:encounterId/resolve`
3. validate engagement revision freshness
4. support first fail/success outcome transitions without broad combat abstraction

That would complete the first end-to-end encounter runtime loop on top of the read/engage seam added here.
