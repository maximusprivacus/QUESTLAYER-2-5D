import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import type {
  EncounterReadDetailDTO,
  VisibilityEncounterSummaryDTO
} from "../../shared/dto";
import {
  adaptV2EncounterDetail,
  adaptV2EncounterSummary
} from "../src/game/v2ContentAdapters";

function readFile(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("adaptV2EncounterSummary normalizes v2 encounter visibility summary for frontend encounter rows", () => {
  const input: VisibilityEncounterSummaryDTO = {
    encounterId: "enc-1",
    kind: "zone_spawn",
    location: { lat: 49.75, lng: 13.37 },
    status: "visible",
    despawnsAt: "2026-03-21T10:15:00.000Z",
    encounterKind: "guardian",
    spawnState: "cooldown",
    visibilityState: "engageable",
    difficultyLabel: "elite",
    distanceMeters: 18,
    expiresAt: "2026-03-21T10:15:00.000Z",
    cooldownUntilAt: "2026-03-21T10:30:00.000Z",
    engageable: true,
    isVisibleInSlice: true,
    gating: {
      isGated: false,
      reasons: [],
      unlockHint: null
    },
    sourceRef: { entityType: "zone", entityId: "zone-1", layerId: "core" }
  };

  const adapted = adaptV2EncounterSummary(input);

  assert.equal(adapted.encounterId, "enc-1");
  assert.equal(adapted.visibilityState, "engageable");
  assert.equal(adapted.spawnStatus, "cooldown");
  assert.equal(adapted.sourceRef?.entityId, "zone-1");
});

test("adaptV2EncounterDetail preserves engagement prompt and latest outcome data", () => {
  const detail: EncounterReadDetailDTO = {
    ref: { entityType: "encounter", entityId: "enc-1", layerId: "core" },
    encounterId: "enc-1",
    layerId: "core",
    sourceRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    encounterKind: "monster",
    difficultyLabel: "rare",
    location: { lat: 49.75, lng: 13.37 },
    runtime: {
      availabilityState: "active",
      visibilityState: "engaged",
      engageable: false,
      gating: {
        isGated: false,
        reasons: [],
        unlockHint: null
      },
      distanceMeters: 7,
      expiresAt: "2026-03-21T10:15:00.000Z",
      cooldownUntilAt: null,
      spawnStatus: "engaged",
      isVisibleInSlice: true
    },
    activeEngagement: {
      engagementId: "eng-1",
      encounterId: "enc-1",
      layerId: "core",
      walletAddress: "0xabc",
      status: "active",
      engagementRevision: "rev-1",
      outcomeStatus: "pending",
      startedAt: "2026-03-21T10:00:00.000Z",
      expiresAt: "2026-03-21T10:10:00.000Z",
      resolvedAt: null
    },
    activePrompt: {
      promptKind: "riddle_question",
      promptText: "What stalks this zone?",
      hintText: "Same as the encounter kind.",
      answerFormat: "free_text"
    },
    latestOutcome: {
      outcome: "fail",
      resolvedAt: "2026-03-21T09:58:00.000Z",
      answerSubmitted: "wrong",
      failCount: 1,
      rewardClaim: null,
      cooldownUntilAt: "2026-03-21T10:20:00.000Z"
    },
    spawnedAt: "2026-03-21T09:55:00.000Z"
  };

  const adapted = adaptV2EncounterDetail(detail, null);

  assert.equal(adapted.availabilityState, "active");
  assert.equal(adapted.activePrompt?.promptText, "What stalks this zone?");
  assert.equal(adapted.latestOutcome?.outcome, "fail");
  assert.equal(adapted.activeEngagement?.engagementRevision, "rev-1");
});

test("QuestLayerPage adopts v2 encounter read and action seams with centralized API helpers", () => {
  const questLayerPage = readFile("frontend/src/components/QuestLayerPage.tsx");
  const v2ContentApi = readFile("frontend/src/runtime/v2ContentApi.ts");
  const detailHook = readFile("frontend/src/runtime/useEntityDetailState.ts");
  const interactionHook = readFile("frontend/src/runtime/useEncounterInteractionState.ts");

  assert.match(v2ContentApi, /fetchV2EncounterList/);
  assert.match(v2ContentApi, /fetchV2EncounterDetail/);
  assert.match(v2ContentApi, /engageV2Encounter/);
  assert.match(v2ContentApi, /resolveV2Encounter/);

  assert.match(questLayerPage, /useEntityDetailState\(/);
  assert.match(questLayerPage, /useEncounterInteractionState\(/);
  assert.match(detailHook, /fetchV2EncounterList\(/);
  assert.match(detailHook, /fetchV2EncounterDetail\(/);
  assert.match(interactionHook, /engageV2Encounter\(/);
  assert.match(interactionHook, /resolveV2Encounter\(/);
  assert.match(questLayerPage, /openEncounter\(/);
});
