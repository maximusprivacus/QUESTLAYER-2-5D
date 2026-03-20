# Milestone 3A – Backend Runtime Hardening

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Harden the new evaluate-driven AUTO quest progression path before introducing persisted cooldowns, persisted claims, or encounters.

This pass focuses on:
- backend test reliability
- evaluate-focused regression coverage
- replay/idempotency trustworthiness
- small correctness fixes discovered while writing tests

---

## Test strategy now in place

### 1. pg-mem harness fix

- Added `backend/src/tests/testDb.ts`
- Registered `gen_random_uuid()` in pg-mem so the existing schema can initialize without failing on `ghost_ritual_check_ins`
- Kept the change minimal and local to test infrastructure

### 2. Reusable seeded DB for evaluate tests

- Added `createReusableTestDatabase()` in `backend/src/tests/testDb.ts`
- The evaluate suite now:
  - initializes one seeded pg-mem database once
  - restores a snapshot before each test
  - resets the evaluate replay cache before each test
- This avoids a broad test infrastructure rewrite while making evaluate tests fast enough and isolated enough to be practical

### 3. Evaluate-focused service tests

- Added `backend/src/tests/evaluate.test.ts`
- Tests are service-level against `evaluateCell()` directly
- This keeps test scope tight around the new runtime path without dragging in broader HTTP/controller concerns

---

## Scenarios covered

The current evaluate-focused suite covers:

1. AUTO quest completes when entering a valid authoritative position
   - zone-anchored AUTO quest
2. AUTO quest completes for a point/pin quest when entering the pin radius
3. Duplicate evaluate replay does not create a second quest completion row
4. Duplicate evaluate replay does not grant duplicate XP or money rewards
5. Already-completed AUTO quest is not granted again on a later non-replay evaluate
6. Stake-gated AUTO quest does not complete when the stake gate fails
7. Expired AUTO quest does not complete
8. Inactive AUTO quest does not complete
9. Evaluate success response includes:
   - `quest_completed` event
   - `questProgressPatch` with `completed`
   - real `profileOverlayDelta`
10. Rejected/ineligible AUTO cases return no success delta
   - no `quest_completed`
   - no profile success delta
   - no persisted completion row

---

## Hardening changes made

### 1. Replay cache testability

- Added `resetEvaluateReplayCache()` in `backend/src/services/evaluateService.ts`
- This is test-only support for deterministic suite isolation

### 2. Previous visibility correctness fix

- `evaluate` now computes `previousVisibility` **before** AUTO completion side effects are committed
- This prevents previous-snapshot diffing from accidentally reading already-mutated quest completion state
- This materially improves trustworthiness of:
  - `questProgressPatches`
  - success transition detection
  - later non-replay evaluate behavior

### 3. Completion patch behavior tightened

- `questProgressPatches` no longer emit a synthetic `completed` patch merely because a quest is already completed in current visibility
- A `completed` patch is now tied to an actual AUTO completion committed during that evaluation

---

## Replay / idempotency limitations still present

- Replay cache is still process-local in memory
- It still uses a short TTL window and does not survive process restart
- It is still keyed by:
  - `layerId`
  - `walletAddress`
  - `prevCellCode`
  - `currentCellCode`
- That is good enough for the current MVP bridge, but not enough for:
  - multi-instance backend deployment
  - durable replay after crash/restart
  - persisted reward/claim audit guarantees

The current path is trustworthy enough for local runtime hardening because:
- duplicate reward safety is also backed by `UNIQUE (quest_id, wallet_address)` in `quest_completions`
- reward side effects only happen after the completion insert succeeds

---

## What still blocks full persisted claims / cooldowns

- No dedicated runtime cooldown table exists yet
- `cooldownsStarted` remains DTO-only / placeholder behavior
- `claimsAdded` are still derived from committed completion side effects, not stored as first-class persisted claim records
- There is still no canonical quest-instance layer separate from MVP quest rows

---

## Recommended next step

### Milestone 3B

1. Add persisted quest cooldown state for repeatable AUTO quests
2. Add first-class persisted claim rows instead of derived granted claims
3. Extend evaluate tests to cover:
   - cooldown start
   - cooldown rejection
   - claim persistence
   - replay after cooldown edge cases
4. Only after that, start encounter runtime work
