# Milestone 6C – Encounter Resolve / Riddle MVP

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Complete the first end-to-end encounter runtime loop on top of the existing spawn/read/engage seam by adding:

- engagement-bound prompt state
- narrow resolve endpoint
- persisted success/fail outcome handling
- simple reward + cooldown side effects

This milestone remains deliberately small:

- no broad combat abstraction
- no authored encounter templates yet
- no multi-step prompt trees
- no advanced reward tables

---

## Prompt source model used in MVP

Prompt generation is intentionally deterministic and narrow.

### Current source

Each engagement stores one prompt generated from:

- encounter kind
- source zone name
- inferred difficulty label

The current prompt model is:

- one prompt kind: `riddle_question`
- one answer format: `free_text`
- one deterministic expected answer: the encounter kind name

Examples:

- monster encounter -> answer is `monster`
- anomaly encounter -> answer is `anomaly`
- guardian encounter -> answer is `guardian`

This is intentionally simple, replay-safe, and engagement-bound.

### Why this approach

- It avoids inventing an authored prompt system too early.
- It gives resolve a real server-authoritative question/answer loop now.
- It can later be replaced by authored encounter templates without changing the basic engage/resolve contract shape.

---

## New endpoint added

### `POST /v2/encounters/:encounterId/resolve`

Request fields:

- `wallet_address`
- `layer_id` optional
- `engagement_id`
- `engagement_revision`
- `answer`
- `client_request_id` optional
- `lat` / `lng` optional but supported together

Purpose:

- validate the active engagement
- reject stale revisions
- compare the submitted answer against the engagement-bound prompt
- persist the outcome
- commit reward/cooldown side effects once

---

## Outcome persistence model

### Engagement row extensions

`encounter_engagements` now stores additive resolve state:

- prompt fields:
  - `prompt_kind`
  - `prompt_text`
  - `hint_text`
  - `expected_answer`
- outcome fields:
  - `outcome_status`
  - `resolved_at`
  - `answer_submitted`
  - `fail_count`
  - `reward_committed`
  - `last_resolve_request_id`

This keeps resolve state attached directly to the engagement that produced it.

### Reward claim persistence

Added `encounter_reward_claims`:

- one claim row per successful engagement
- linked 1:1 to the engagement
- stores a narrow reward bundle preview

This mirrors the quest runtime claim pattern closely enough for MVP resolve, without forcing full canonical encounter-reward modeling yet.

---

## Success / fail behavior

### Success

On a correct answer:

1. engagement is closed with `outcome_status = success`
2. encounter spawn transitions to `resolved_success`
3. XP is granted
4. a persisted `encounter_reward_claims` row is created
5. a cooldown row is created in `encounter_runtime_cooldowns`

The resolve response returns:

- `outcome: "success"`
- updated encounter read payload
- engagement payload
- `profileOverlayDelta`
- `rewardClaims`
- `cooldownsStarted`

### Fail

On an incorrect answer:

1. engagement is closed with `outcome_status = fail`
2. encounter spawn transitions to `resolved_fail`
3. no reward claim is created
4. a shorter cooldown row is created

The resolve response returns:

- `outcome: "fail"`
- updated encounter read payload
- engagement payload
- cooldown start info
- no reward claims

---

## Reward and cooldown MVP behavior

### Reward model

The MVP reward is intentionally small and deterministic:

- reward kind: XP only
- XP amount is inferred from difficulty label and encounter kind

Current rough behavior:

- easy -> low XP
- medium -> medium XP
- hard / guardian -> slightly higher XP

This reward is:

- persisted once
- exposed through `encounter_reward_claims`
- echoed through `profileOverlayDelta`

### Cooldown model

Both success and fail now start a cooldown:

- success cooldown: longer
- fail cooldown: shorter

Cooldown is persisted in the existing `encounter_runtime_cooldowns` table and surfaced back through:

- encounter read runtime state
- resolve response `cooldownsStarted`

This is enough to keep resolved/failed encounters from behaving like fresh engageable encounters immediately afterward.

---

## Read / evaluate integration

### Encounter read

`GET /v2/encounters/:encounterId` now surfaces:

- `activePrompt` when an engagement is active
- `latestOutcome` when the latest engagement has already resolved
- reward claim info in `latestOutcome.rewardClaim` when success occurred

### Evaluate

Resolved encounter spawns now transition out of the active visibility loop:

- they no longer appear as fresh active/engageable encounters in evaluate visibility
- cooldown state still blocks immediate respawn of the same encounter key

So read/evaluate/resolve now share one consistent runtime truth path.

---

## Backend changes

### `backend/src/services/encounterResolveService.ts`

New focused resolve orchestrator for:

- revision validation
- answer checking
- transactional outcome commit
- XP reward commit
- reward claim creation
- cooldown creation

### `backend/src/services/encounterRuntimeService.ts`

Extended to support:

- prompt helpers
- latest engagement lookup
- reward claim lookup
- resolved-state projection
- engagement expiry normalization

### `backend/src/services/encounterReadService.ts`

Extended encounter-first read shaping to expose:

- active prompt state
- latest resolved outcome state

### `backend/src/controllers/v2EncounterController.ts`

Added the new resolve route:

- `POST /v2/encounters/:encounterId/resolve`

### `shared/dto/runtime.ts`

Added narrow additive DTOs/fields for:

- prompt state
- outcome state
- resolve response shape

---

## Test coverage added

Added `backend/src/tests/v2-encounter-resolve.test.ts`.

Covered scenarios:

1. resolve succeeds with the correct answer
2. resolve fails with an incorrect answer
3. stale engagement revision is rejected
4. duplicate resolve does not duplicate reward or outcome side effects
5. successful resolve updates encounter read state correctly
6. failed resolve makes the encounter cooldown-gated / non-engageable
7. evaluate / read / resolve remain consistent for the same player context

---

## What remains intentionally unsupported

Milestone 6C still does **not** implement:

- authored encounter templates
- multi-step prompts
- branching outcomes
- explicit fail retries inside one engagement
- items / money rewards
- encounter-linked quest unlock chains
- broader combat stats or turn systems

This is still a very small but trustworthy encounter MVP loop.

---

## Recommended next milestone

The clean next step is **Milestone 6D: encounter template extraction + list/search shaping**:

1. move prompt/reward/cooldown defaults out of pure inference and into a first encounter-template layer
2. add dedicated encounter list/search seams
3. decide whether resolved encounters should remain explicitly viewable in nearby lists or only by direct read id

That would turn the current inferred MVP loop into a more stable encounter content subsystem.
