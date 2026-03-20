import assert from "node:assert/strict";
import test from "node:test";

import { buildGhostQuestCompatibilities } from "../src/layers/ghost/integration";
import {
  buildMockAssetDescriptors,
  buildMockBondState,
  buildMockEvents,
  buildMockGhostIdentity,
  buildMockGhostZones,
  buildMockItems,
  buildMockLoadout,
  buildMockLoreFragments,
  buildMockOverlayPreferences,
  buildMockQuestMetadata,
  buildMockRank,
  buildMockRitualNodes,
  buildMockSeasonProgress,
  buildMockTraitSet,
  MOCK_AAVEGOTCHI_SOURCE_REFERENCES
} from "../src/layers/ghost/mockData";
import { makeResolvedResource } from "../src/layers/ghost/resourceState";
import {
  applyQuestCompletionToState,
  applyRitualCheckInToState
} from "../src/layers/ghost/stateTransitions";
import type { QuestSummary } from "../src/game/types";

function buildCoreQuest(questId: string, zoneId: string): QuestSummary {
  return {
    questId,
    layerId: "ghost",
    zoneId,
    creatorWalletAddress: null,
    title: "Echo Hunt",
    description: "Trace the signal.",
    xpReward: 120,
    questCategory: "standard",
    rewardUsdTier0: 0,
    rewardUsdTier10: 0,
    rewardUsdTier100: 0,
    resolvedRewardUsd: 0,
    rewardLockedTierUsd: 0,
    requiredConfirmation: "PHOTO",
    validationPayload: {},
    locationLatitude: 49.7487,
    locationLongitude: 13.3772,
    locationRadiusMeters: 120,
    imageUrl: null,
    requireCheckpointOrder: false,
    maxCheckpointGapSec: null,
    isDefault: false,
    isActive: true,
    createdAt: "2026-03-19T10:00:00.000Z",
    completedByUser: false,
    creatorNickname: "builder"
  };
}

function buildState() {
  const identity = buildMockGhostIdentity("0xabc", "Traveler");
  const traits = buildMockTraitSet();
  const loadout = buildMockLoadout();
  const items = buildMockItems();
  const bond = buildMockBondState();
  const rank = buildMockRank();
  const metadata = buildMockQuestMetadata();
  const ritualNodes = buildMockRitualNodes();
  const ghostZones = buildMockGhostZones();
  const overlayPreferences = buildMockOverlayPreferences();
  const season = buildMockSeasonProgress();
  const lore = buildMockLoreFragments();
  const events = buildMockEvents();
  const assets = buildMockAssetDescriptors();

  return {
    identity: makeResolvedResource(identity, "source-backed", "identity"),
    traits: makeResolvedResource(traits, "source-backed", "traits"),
    loadout: makeResolvedResource(loadout, "source-backed", "loadout"),
    items: makeResolvedResource(items, "source-backed", "items"),
    bond: makeResolvedResource(bond, "source-backed", "bond"),
    rank: makeResolvedResource(rank, "source-backed", "rank"),
    questMetadataMap: makeResolvedResource({}, "source-backed", "quest map"),
    quests: makeResolvedResource(metadata, "source-backed", "quests"),
    ritualNodes: makeResolvedResource(ritualNodes, "source-backed", "rituals"),
    ghostZones: makeResolvedResource(ghostZones, "source-backed", "zones"),
    overlayPreferences: makeResolvedResource(
      overlayPreferences,
      "source-backed",
      "overlay prefs"
    ),
    season: makeResolvedResource(season, "source-backed", "season"),
    lore: makeResolvedResource(lore, "source-backed", "lore"),
    events: makeResolvedResource(events, "source-backed", "events"),
    contracts: makeResolvedResource([], "source-backed", "contracts"),
    sources: makeResolvedResource(
      MOCK_AAVEGOTCHI_SOURCE_REFERENCES,
      "source-backed",
      "sources"
    ),
    assets: makeResolvedResource(assets, "source-backed", "assets")
  };
}

test("ritual check-in transition updates bond, ritual nodes, and event state", () => {
  const state = buildState();
  const next = applyRitualCheckInToState(state, "ritual-mirror-well");

  assert.ok(next.bond.data);
  assert.ok(state.bond.data);
  assert.equal(next.bond.data.kinship, state.bond.data.kinship + 2);
  assert.equal(next.bond.data.streakDays, state.bond.data.streakDays + 1);
  assert.equal(
    next.ritualNodes.data?.find((node) => node.nodeId === "ritual-mirror-well")?.state,
    "cooldown"
  );
  assert.equal(next.events.data?.[0]?.state, "live");
});

test("quest completion transition updates progression without changing selector ownership", () => {
  const state = buildState();
  const metadata = buildMockQuestMetadata();
  const coreQuest = buildCoreQuest(metadata[0].questId, metadata[0].zoneId ?? "zone-mock-echo");
  const compatibilities = buildGhostQuestCompatibilities({
    coreQuests: [coreQuest],
    metadata: [metadata[0]],
    identity: state.identity.data,
    items: state.items.data ?? [],
    loadout: state.loadout.data,
    bond: state.bond.data,
    season: state.season.data
  });

  const next = applyQuestCompletionToState(state, coreQuest.questId, compatibilities);

  assert.ok(next.bond.data && state.bond.data);
  assert.ok(next.traits.data && state.traits.data);
  assert.ok(next.season.data && state.season.data);
  const nextSeasonXp = next.season.data.xpValue ?? 0;
  const previousSeasonXp = state.season.data.xpValue ?? 0;
  assert.equal(next.bond.data.kinship > state.bond.data.kinship, true);
  assert.equal(next.traits.data.experience > state.traits.data.experience, true);
  assert.equal(nextSeasonXp > previousSeasonXp, true);
});
