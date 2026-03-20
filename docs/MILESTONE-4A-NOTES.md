# Milestone 4A – Quest Runtime Projection Layer

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Introduce a focused quest runtime projection/read model so backend runtime paths no longer need to manually recombine:

- base quest rows
- zone liveness
- stake gating
- persisted cooldown rows
- persisted runtime completion rows
- persisted claim rows

This milestone keeps the current MVP schema and DTO layer intact enough for the existing app, while centralizing the runtime logic that `evaluate` and later detail/search/read APIs should depend on.

---

## What the projection now represents

Added `backend/src/services/questRuntimeService.ts`.

For a given quest + player + optional position context, the projection derives:

- `availabilityState`
  - `eligible`
  - `gated`
  - `completed`
- `progressState`
  - `not_started`
  - `completed`
  - `cooldown_active`
- `gatingReasons`
- `unlockHint`
- `isRepeatable`
- `cooldownUntilAt`
- `nextEligibleAt`
- `lastCompletedAt`
- `claimSummaryHint`
- `autoCompletableNow`
- `distanceMeters`
- `playRadiusMeters`

The projection is intentionally a read model, not a full canonical quest-instance system.

---

## What moved out of evaluate

### Before 4A

`evaluateService.ts` manually mixed together:

- quest distance checks
- zone live checks
- completion checks
- cooldown checks
- affordance flags
- auto-eligibility decisions

across multiple loops and summary mappers.

### After 4A

`evaluateService.ts` now relies on quest projection logic for quest runtime shaping:

- visibility gating
- cooldown gating
- repeatable quest runtime fields
- `autoCompletableNow`
- availability/progress state for quest summaries
- candidate selection for AUTO completion
- quest progress patch status derivation

The remaining work inside `evaluate` is now mostly:

- loading world/cell context
- invoking AUTO completion
- diffing previous/current visibility
- building runtime events/deltas

---

## DTO shaping change kept intentionally small

`VisibilityQuestSummaryDTO` was extended additively with runtime projection fields:

- `availabilityState`
- `progressState`
- `isRepeatable`
- `cooldownUntilAt`
- `nextEligibleAt`
- `lastCompletedAt`
- `autoCompletableNow`

This keeps the existing frontend stable while making the runtime summary more explicit and future-proof for:

- quest detail adapters
- read-side APIs
- search/runtime list shaping

No broad frontend shell rewrite was required.

---

## Runtime read-model helpers now available

`questRuntimeService.ts` now provides:

1. `resolveQuestRuntimeConfig()`
   - parses repeatable/cooldown behavior from current quest payloads

2. cooldown read helpers
   - cooldown expiry normalization
   - active cooldown lookup
   - bulk active cooldown lookup

3. runtime projection context loader
   - loads latest cooldown/completion/claim context for a player across quest ids

4. pure projection function
   - `projectQuestRuntimeState()`

5. single-quest projection entry point
   - `projectQuestRuntimeById()`

This gives the backend one clear place to evolve quest runtime semantics without pushing more conditional logic back into `evaluate`.

---

## Tests added

Added `backend/src/tests/quest-runtime-projection.test.ts`.

Covered scenarios:

1. one-shot AUTO quest projects as eligible when valid
2. completed one-shot AUTO quest projects as completed / not eligible
3. repeatable AUTO quest projects as gated during active cooldown
4. repeatable AUTO quest projects as eligible again after cooldown expiry
5. stake-gated AUTO quest projects with `stake_required`
6. inactive / expired quest projects as gated
7. `evaluate` still completes AUTO quests correctly through the projection-backed path

Existing evaluate-focused regression tests continue to pass.

---

## What still remains bridge behavior

- Projection still sits on top of MVP `quests` rows rather than canonical quest instances
- One-shot completion truth still partly depends on legacy `quest_completions`
- Repeatable runtime semantics still come from current `validation_payload`
- Claim hinting is still based on the persisted reward-claim bridge introduced in 3B, not a future canonical claim lifecycle

This is acceptable for the current runtime seam, but it is not yet the final domain model.

---

## Recommended next milestone

### Milestone 4B

Use the new projection layer to tighten read-side quest APIs:

1. add a quest detail/read endpoint or adapter that explicitly returns projection-backed runtime fields
2. align search/list shaping with the same projection model
3. only then start encounter runtime projection/state with the same pattern

The important rule stays the same:

do not jump to a full canonical migration yet; keep extending the trustworthy read/write runtime seam first.
