import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import {
  buildGhostQuestInputSignature,
  buildGhostZoneInputSignature,
  buildQuestMapExtensions,
  filterSelectableLayers,
  sanitizeSelectableLayerId
} from "../src/components/questLayerGuards";
import type { LayerDefinition, QuestSummary, ZoneSummary } from "../src/game/types";
import type { GhostMapOverlayState } from "../src/layers/ghost/models";

function readQuestLayerPage() {
  return readFileSync(
    resolve(process.cwd(), "frontend/src/components/QuestLayerPage.tsx"),
    "utf8"
  );
}

test("sanitizeSelectableLayerId blocks ghost when the feature flag is off", () => {
  assert.equal(sanitizeSelectableLayerId("ghost", false), "core");
  assert.equal(sanitizeSelectableLayerId("ghost", true), "ghost");
  assert.equal(sanitizeSelectableLayerId(null, false), "core");
});

test("filterSelectableLayers hides ghost from world selectors when the feature flag is off", () => {
  const layers = [
    { layerId: "core", name: "Core" },
    { layerId: "ghost", name: "Ghost" }
  ] as LayerDefinition[];

  assert.deepEqual(
    filterSelectableLayers(layers, false).map((layer) => layer.layerId),
    ["core"]
  );
  assert.deepEqual(
    filterSelectableLayers(layers, true).map((layer) => layer.layerId),
    ["core", "ghost"]
  );
});

test("ghost quest input signature ignores completion-status churn", () => {
  const baseQuest: QuestSummary = {
    questId: "quest-1",
    layerId: "core",
    zoneId: "zone-1",
    creatorWalletAddress: null,
    title: "Echo Survey",
    description: "Inspect the marker.",
    xpReward: 120,
    questCategory: "standard",
    rewardUsdTier0: 0,
    rewardUsdTier10: 0,
    rewardUsdTier100: 0,
    resolvedRewardUsd: 0,
    rewardLockedTierUsd: 0,
    requiredConfirmation: "PHOTO",
    validationPayload: {},
    isDefault: false,
    isActive: true,
    createdAt: "2026-03-19T10:00:00.000Z",
    completedByUser: false
  };

  assert.equal(
    buildGhostQuestInputSignature([baseQuest]),
    buildGhostQuestInputSignature([{ ...baseQuest, completedByUser: true }])
  );
});

test("ghost zone input signature ignores movement-derived zone status churn", () => {
  const baseZone: ZoneSummary = {
    zoneId: "zone-1",
    layerId: "core",
    name: "Echo Quarter",
    slug: "echo-quarter",
    latitude: 49.7487,
    longitude: 13.3772,
    radius: 140,
    lootScore: 72,
    lootTier: "medium",
    lootTable: [],
    shapeSeed: 4,
    isTemporary: false,
    activeFrom: null,
    activeUntil: null,
    lifecycle: "active",
    startsInSeconds: null,
    endsInSeconds: null,
    isLive: true,
    eventTag: null,
    district: "Plzen",
    createdAt: "2026-03-19T10:00:00.000Z",
    quests: [],
    status: "available",
    distanceMeters: 80
  };

  assert.equal(
    buildGhostZoneInputSignature([baseZone]),
    buildGhostZoneInputSignature([
      { ...baseZone, status: "inside", distanceMeters: 5 }
    ])
  );
});

test("buildQuestMapExtensions keeps a disabled ghost extension mounted for cleanup", () => {
  const overlay: GhostMapOverlayState = {
    zones: [],
    pois: [],
    selectedPoiId: null,
    selectedPoi: null
  };
  const extensions = buildQuestMapExtensions({
    ghostLayerActive: false,
    ghostMapOverlaysEnabled: true,
    overlay,
    onSelectPoi: () => {}
  });

  assert.equal(extensions.length, 1);
  assert.equal(extensions[0].isEnabled, false);
  assert.deepEqual(extensions[0].getInteractiveLayerIds(), []);
});

test("QuestLayerPage uses stable ghost inputs and non-blocking ghost completion updates", () => {
  const source = readQuestLayerPage();

  assert.match(source, /coreQuests: ghostStableCoreQuests/);
  assert.match(source, /coreZones: ghostStableCoreZones/);
  assert.match(source, /buildQuestMapExtensions\(/);
  assert.doesNotMatch(source, /ghostCompatibility\.gateStatus === "open"/);
});
