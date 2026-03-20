# Milestone 3B – Persisted Claims and Cooldowns

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Replace the temporary derived-only AUTO quest reward bridge with real persisted runtime state for:

- first-class reward claim records
- persisted quest cooldown state
- repeatable AUTO quest gating inside `evaluate`

This pass stays additive over the current MVP schema and keeps the playable app and legacy manual completion flow working.

---

## What persistence was added

### New tables

Added three additive runtime tables in `database/schema.sql`:

1. `quest_runtime_completions`
   - one row per committed runtime completion attempt
   - stores:
     - quest id
     - wallet
     - completion source (`manual` or `evaluate_auto`)
     - dedup key for evaluate replay safety
     - proof payload snapshot
     - occurred timestamp
     - granted XP / reputation / money amounts
     - creator reward flag
     - optional projection link to legacy `quest_completions`

2. `quest_reward_claims`
   - one persisted claim row per runtime completion
   - stores the reward bundle preview returned to the client
   - is linked 1:1 to `quest_runtime_completions`

3. `quest_cooldowns`
   - one persisted cooldown row per runtime completion that starts a cooldown
   - stores start time, expiry time, reason code, and status

### Why this shape

- It keeps the legacy `quest_completions` table intact for one-shot MVP quest semantics.
- It gives AUTO evaluate its own durable runtime audit trail without requiring a full quest-instance migration yet.
- It supports repeatable AUTO quests in a narrow, explicit way without forcing a broad DTO or domain rewrite.

---

## AUTO claim lifecycle now supported

### Successful AUTO completion

For a successful AUTO completion inside `evaluate`:

1. Runtime completion is committed in `quest_runtime_completions`
2. XP / reputation / money reward side effects are committed
3. A persisted `quest_reward_claims` row is created
4. `claimsAdded` in the evaluate response is built from the persisted claim row

### Duplicate replay behavior

- Evaluate replay still short-circuits through the in-memory transition replay cache first
- In addition, AUTO evaluate now writes a per-quest completion dedup key into `quest_runtime_completions`
- If the same AUTO transition tries to commit again, the runtime completion / claim pair is not duplicated

### Current claim semantics

- Claim kind supported now: `reward_bundle`
- Claim status supported now: `granted`
- Claim rows are created at reward-grant time, not as a separate reserve/claim-later workflow

This is intentionally narrow and practical for the current AUTO quest bridge.

---

## AUTO cooldown lifecycle now supported

### Supported config path

Repeatable AUTO quest cooldowns are supported through quest `validation_payload` when both are present:

- `repeatable: true`
- `successCooldownSec: <positive integer>`

If those flags are not present, the quest stays on the existing one-shot behavior path.

### Successful repeatable AUTO completion

For a repeatable AUTO quest:

1. `evaluate` commits the runtime completion
2. a persisted cooldown row is inserted into `quest_cooldowns`
3. `cooldownsStarted` in the evaluate response is built from that persisted row
4. later visibility for that quest includes `cooldown_active` gating while the cooldown is active

### Active cooldown behavior

- `evaluate` checks persisted cooldown state before committing AUTO completion
- active cooldown blocks progression server-side
- v2 visibility now surfaces this as:
  - gating reason: `cooldown_active`
  - unlock hint with the persisted cooldown expiry timestamp

### Cooldown expiry behavior

- Expired rows are normalized from `active` to `expired` during cooldown reads
- Once expired, repeatable AUTO progression is allowed again
- The current tests cover this end-to-end

---

## What changed in evaluate integration

### `questService`

- `commitQuestCompletion()` now persists:
  - runtime completion row
  - persisted reward claim row
  - persisted cooldown row when applicable
- Added focused helpers for:
  - reward claim creation
  - cooldown creation
  - cooldown lookup / expiry normalization
  - dedup-key lookup for runtime completions

### `evaluateService`

- visibility now overlays persisted cooldown gating onto quests
- AUTO completion orchestration now passes a per-transition dedup key into quest completion
- profile overlay delta now uses persisted:
  - `claimsAdded`
  - `cooldownsStarted`
- runtime events now include `cooldown_started` when a persisted cooldown begins

---

## Exact bridge behavior vs canonical behavior

### Now persisted / real

- AUTO reward claim rows
- AUTO cooldown rows
- runtime completion audit rows
- cooldown gating in evaluate visibility
- cooldown start / replay-safe claim emission in evaluate response

### Still bridge behavior

- Claim rows are still reward-granted records, not a future canonical claim workflow with reserve/collect/redeem states
- Repeatable AUTO support is configured through current quest `validation_payload`, not a dedicated canonical quest-instance model
- One-shot quest completion still projects into legacy `quest_completions`
- Repeatable AUTO completions intentionally do **not** project into legacy `quest_completions`, because that table is still permanently unique per `(quest_id, wallet_address)`

### Important consequence

Repeatable AUTO quests are now runtime-repeatable via persisted cooldown state, but they still sit on top of MVP quest rows and visibility rules. That is acceptable for this milestone, but not the final canonical model.

---

## Test coverage added / extended

The evaluate-focused backend suite now additionally covers:

1. persisted claim row creation on successful AUTO completion
2. persisted cooldown row creation for repeatable AUTO completion
3. duplicate replay does not duplicate persisted claim rows
4. duplicate replay does not duplicate persisted cooldown rows
5. repeatable AUTO quest is blocked while cooldown is active
6. evaluate response `claimsAdded` matches persisted claim data
7. evaluate response `cooldownsStarted` matches persisted cooldown data
8. repeatable AUTO progression works again after cooldown expiry

Verification run for this milestone:

- `npx tsc --noEmit --project backend/tsconfig.json`
- `npm --prefix backend run test`

Both pass.

---

## Remaining replay / idempotency limitations

- Evaluate replay cache is still process-local and in-memory
- Runtime completion dedup is durable only for the exact per-transition dedup key path used by AUTO evaluate
- There is still no multi-instance/global replay coordinator
- There is still no durable canonical event log for all runtime actions

This is materially stronger than 3A, but still not the final production-grade replay architecture.

---

## Recommended next milestone

### Milestone 4A

Focus on the next narrow authoritative runtime step:

1. persist a richer quest runtime state/projection layer beyond reward-only bridge rows
2. define explicit repeatable quest UX semantics in v2 visibility/detail responses
3. start the encounter runtime path with the same pattern:
   - persisted engagement state
   - replay-safe resolve path
   - evaluate-visible encounter gating / availability

Do **not** jump to a full canonical migration yet; keep extending the trustworthy runtime seam first.
