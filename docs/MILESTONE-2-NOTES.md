# Milestone 2 – AUTO Quest Progression Pass

**Status:** In progress  
**Date:** 2026-03-20

---

## Goal

Add the first authoritative quest progression path directly into `GET /v2/layers/:layerId/cells/:cellCode/evaluate` without breaking the playable MVP.

This pass only covers AUTO/proximity-style quest completion that can be resolved from authoritative position context alone.

---

## What was implemented

### 1. Authoritative AUTO quest completion inside evaluate

- `backend/src/services/evaluateService.ts`
  - `evaluate` now detects AUTO-resolvable quests from the current authoritative visibility slice.
  - Supported candidate subset:
    - `requiredConfirmation === "AUTO"`
    - quest is active
    - quest is not already completed by the current wallet
    - quest is not gated by stake, distance, or inactive zone state
  - When one of those quests is satisfied by the authoritative position, `evaluate` commits completion server-side before building the final response.

### 2. Duplicate-safe quest commit bridge

- `backend/src/services/questService.ts`
  - extracted shared commit logic so manual completion flow and evaluate flow reuse the same authoritative reward path
  - inserted quest completion rows using:
    - `INSERT ... ON CONFLICT (quest_id, wallet_address) DO NOTHING RETURNING ...`
  - this makes the commit path safe against duplicate AUTO completion attempts and cell bounce/retry races
  - existing manual `completeQuest()` now uses the same duplicate-safe transaction path
  - new helper:
    - `completeAutoQuestIfEligible()`

### 3. Real evaluate deltas for AUTO completion

- `evaluate` now returns real progression output when AUTO completion succeeds:
  - `questProgressPatches`
    - `available -> completed`
    - includes real `xpAwarded`
    - marks `rewardClaimed: true`
  - `profileOverlayDelta`
    - real `xpDelta`
    - real `reputationDelta`
    - `claimsAdded`
    - `rewardsGranted`
    - `cooldownsStarted` is currently empty in this bridge pass
  - runtime events
    - `quest_completed`
    - `reward_granted`

### 4. Runtime feedback in UI

- `frontend/src/components/QuestLayerPage.tsx`
  - existing runtime notice/toast path now surfaces AUTO completion messages emitted by evaluate
- `frontend/src/runtime/useV2RuntimeBridge.ts`
  - continues exposing last evaluation result so the debug panel and notices can reflect real completions

### 5. DTO additions used by the new delta path

- `shared/dto/common.ts`
  - added:
    - `ClaimRewardPreviewDTO`
    - `ClaimSummaryDTO`
    - `cooldownsStarted`
    - `claimsAdded`
    - `claimsUpdated`
  - these are additive and aligned with the earlier API DTO spec direction

---

## Exact AUTO cases supported now

### Supported

- Zone-anchored AUTO quests where entering the authoritative zone radius is enough
- Point/pin AUTO quests where entering the quest pin radius is enough
- Standard AUTO quests with XP-only rewards
- Money AUTO quests that already use the current MVP staking/reward path
- Completions triggered from evaluate only when the player has a wallet context

### Intentionally unsupported

- `QUESTION` quests
- `SCAN_QR` quests
- `PHOTO` quests
- repeatable quest cooldown cycles
- partial/in-progress multi-step progression
- claim reservation / delayed claim acceptance
- encounter-driven quest progression

---

## Current bridge assumptions

Because the current MVP schema does not yet have canonical quest instances, reward claims, or cooldown rows, this pass uses the cleanest additive bridge over existing tables:

- authoritative completion persistence still relies on `quest_completions`
- XP persistence still relies on `user_profiles.xp` and `xp_logs`
- money rewards still rely on `reward_events` and staking services
- duplicate prevention relies on:
  - `UNIQUE (quest_id, wallet_address)` on `quest_completions`
  - evaluate replay cache by `transitionKey`
- `claimsAdded` is currently derived from the committed quest completion and represented as an immediately granted reward-bundle claim
- `cooldownsStarted` is present in the response shape but currently empty because the MVP schema does not yet model runtime quest cooldown state

---

## Remaining gaps after this pass

- no persistent replay storage beyond process memory
- no explicit quest cooldown table / repeatable AUTO quest cycle
- no manual-proof progression inside evaluate
- no canonical claim entity persisted separately from completion/reward side effects
- no route or encounter progression here yet
- no dedicated backend tests for evaluate AUTO completion yet
  - frontend tests still pass
  - backend typecheck passes
  - backend test suite still has the existing unrelated pg-mem setup limitation

---

## Recommended next milestone

### Milestone 3

1. Add explicit persisted cooldown state for repeatable AUTO quests and surface real `cooldownsStarted`.
2. Introduce persisted claim records instead of deriving immediate granted claims from completion side effects.
3. Add evaluate-focused backend tests covering:
   - AUTO completion
   - duplicate replay
   - money reward path
   - stake-gated AUTO quests
4. Add first MVP encounter spawn/despawn flow after AUTO quest progression is stable.
