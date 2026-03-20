# Milestone 7A – Lightweight Persisted Encounter Template Layer

**Status:** Complete  
**Date:** 2026-03-20

---

## Goal

Replace the last major encounter bridge inference with a small persisted template/default layer while preserving the existing encounter contracts:

- evaluate visibility
- encounter read
- encounter list/search
- engage
- resolve

This milestone stays intentionally narrow:

- no full authored encounter CMS
- no DTO redesign
- no broad frontend work

---

## New persistence added

### `encounter_templates`

Added a lightweight persisted template/default table in `database/schema.sql`.

Stored fields include:

- `template_id`
- `template_key`
- optional `layer_id`
- source binding:
  - `source_binding_type`
  - `source_zone_kind`
  - `source_loot_tier`
- `encounter_kind`
- `difficulty_label`
- `prompt_defaults`
- `reward_defaults`
- `cooldown_defaults`
- `spawn_ttl_sec`
- engagement radius runtime knobs:
  - `engagement_radius_ratio`
  - `engagement_radius_min_m`
  - `engagement_radius_max_m`
- `is_enabled`
- timestamps

This is the first explicit persisted encounter default layer in the repo.

---

## Template lookup / fallback rules

`backend/src/services/encounterTemplateService.ts` now works in two steps:

1. try to load a persisted enabled template row matching:
   - `source_binding_type = zone_kind_loot_tier`
   - current zone kind
   - current loot tier
   - current layer if a layer-specific override exists
2. if nothing matches, fall back to the previous derived default behavior

### Why this keeps the migration safe

- Existing content still behaves the same if no template row is present.
- Persisted templates can now override encounter defaults cleanly.
- Runtime/read/resolve/list no longer need to duplicate heuristic logic.

---

## Minimal seed / backfill path

Added an explicit bootstrap seeding path in `database/seed.ts`:

- `buildEncounterTemplates()`
- `ensureEncounterTemplates()`

This seeds narrow default rows for the current bridge bindings:

- `standard x low|medium|high`
- `event x low|medium|high`
- `staker_gate x low|medium|high`

So current runtime usage has persisted defaults immediately, without requiring a manual authoring flow first.

`backend/src/db/init.ts` now ensures these template rows exist during DB initialization as well.

---

## What existing seams now use persisted templates

The persisted/default layer is now reused by:

### Encounter runtime projection / spawn

`backend/src/services/encounterRuntimeService.ts`

Now uses persisted template lookup for:

- encounter kind
- difficulty
- spawn TTL
- engagement radius
- despawn cooldown defaults

### Encounter engage

`backend/src/services/encounterEngagementService.ts`

Now uses persisted templates for:

- prompt defaults
- expected answer defaults

### Encounter resolve

`backend/src/services/encounterResolveService.ts`

Now uses persisted templates for:

- answer normalization path
- reward defaults
- success/fail cooldown defaults

### Encounter list/search

`backend/src/services/encounterListService.ts`

Still reuses projection-backed encounter truth, which now indirectly depends on persisted templates for newly spawned runtime encounters.

---

## What still remains bridge behavior

- Templates are still bound to zone kind + loot tier, not authored as fully independent encounter content records yet.
- Prompt/reward/cooldown defaults are persisted, but still represent system defaults rather than user-authored encounter design.
- Existing active spawns keep the template-resolved values that were materialized when they were created.

So the major bridge inference is now behind one persisted seam, but the subsystem is not yet a full canonical authored encounter model.

---

## Test coverage added / updated

Extended encounter list/search coverage to verify:

1. persisted template defaults override derived behavior
2. fallback to derived defaults still works when no template row exists
3. runtime/read/resolve/list remain consistent when persisted templates are present
4. existing encounter behavior is preserved for zones without templates

This is covered in:

- `backend/src/tests/v2-encounter-list.test.ts`

---

## Recommended next milestone

The clean next step is **Milestone 7B: layer-specific encounter template overrides or a first authoring seam**:

1. allow explicit layer-specific template rows where needed
2. decide whether encounter templates should become directly addressable content objects
3. keep the current read/list/engage/resolve contracts stable while widening authoring control

That would move the subsystem from "persisted defaults" toward true encounter content ownership without losing the current stable runtime seam.
