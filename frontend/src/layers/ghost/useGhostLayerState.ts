import { useEffect, useMemo, useState } from "react";

import type { Coordinates, QuestSummary, ZoneSummary } from "../../game/types";
import { loadGhostLayerResources } from "./loadGhostLayerResources";
import type { GhostQuestMetadataMap } from "./metadataRepository";
import { isGhostLayer } from "../registry";
import { GHOST_FEATURE_FLAGS, type GhostFeatureFlags } from "./featureFlags";
import {
  buildGhostQuestCompatibilities,
  buildGhostMapOverlay,
  buildGhostProfileSummary,
  getRitualInteractionState
} from "./integration";
import { resolveGhostProviderBundle } from "./providerBundles";
import {
  applyOverlayPreferencesToState,
  applyQuestCompletionToState,
  applyRitualCheckInToState
} from "./stateTransitions";
import type {
  AavegotchiAssetDescriptor,
  AavegotchiContractReference,
  AavegotchiSourceReference,
  GhostBondState,
  GhostEvent,
  GhostIdentity,
  GhostItem,
  GhostLoadout,
  GhostLoreFragment,
  GhostMapOverlayState,
  GhostOverlayPreferences,
  GhostProfileSummary,
  GhostQuestCompatibility,
  GhostQuestMetadata,
  GhostRank,
  GhostResource,
  GhostRitualInteractionState,
  GhostSeasonProgress,
  GhostSourceMode,
  GhostTraitSet,
  GhostZone,
  RitualNode
} from "./models";
import type { GhostProviderContext } from "./providers";
import {
  GHOST_SCREEN_REGISTRY,
  isGhostScreenEnabled,
  type GhostScreenId
} from "./screenRegistry";
import type { GhostLayerResourceState } from "./resourceState";
import {
  makeDisabledResources,
  makeErrorResources,
  makeLoadingResources,
  makeResolvedResource
} from "./resourceState";

interface GhostLayerStateInput {
  activeLayerId: string;
  walletAddress?: string | null;
  nickname?: string | null;
  playerPosition?: Coordinates | null;
  coreQuests?: QuestSummary[];
  coreZones?: ZoneSummary[];
}

export interface GhostLayerState {
  flags: GhostFeatureFlags;
  activeScreenId: GhostScreenId;
  setActiveScreenId: (screenId: GhostScreenId) => void;
  isGhostLayerActive: boolean;
  screenRegistry: typeof GHOST_SCREEN_REGISTRY;
  providerMode: GhostSourceMode;
  providerLabel: string;
  setOverlayPreferences: (next: GhostOverlayPreferences) => void;
  setSelectedPoiId: (poiId: string | null) => void;
  clearSelectedPoi: () => void;
  getRitualInteraction: (nodeId: string) => GhostRitualInteractionState | null;
  performRitualCheckIn: (nodeId: string) => boolean;
  applyQuestCompletion: (questId: string) => void;
  questCompatibilities: GhostQuestCompatibility[];
  questCompatibilityByQuestId: Record<string, GhostQuestCompatibility>;
  overlay: GhostMapOverlayState;
  profileSummary: GhostProfileSummary | null;
  identity: GhostResource<GhostIdentity>;
  traits: GhostResource<GhostTraitSet>;
  loadout: GhostResource<GhostLoadout>;
  items: GhostResource<GhostItem[]>;
  bond: GhostResource<GhostBondState>;
  rank: GhostResource<GhostRank>;
  questMetadataMap: GhostResource<GhostQuestMetadataMap>;
  quests: GhostResource<GhostQuestMetadata[]>;
  ritualNodes: GhostResource<RitualNode[]>;
  ghostZones: GhostResource<GhostZone[]>;
  overlayPreferences: GhostResource<GhostOverlayPreferences>;
  season: GhostResource<GhostSeasonProgress>;
  lore: GhostResource<GhostLoreFragment[]>;
  events: GhostResource<GhostEvent[]>;
  contracts: GhostResource<AavegotchiContractReference[]>;
  sources: GhostResource<AavegotchiSourceReference[]>;
  assets: GhostResource<AavegotchiAssetDescriptor[]>;
}

function toQuestCompatibilityRecord(compatibilities: GhostQuestCompatibility[]) {
  return compatibilities.reduce<Record<string, GhostQuestCompatibility>>((record, entry) => {
    record[entry.questId] = entry;
    return record;
  }, {});
}

export function useGhostLayerState({
  activeLayerId,
  walletAddress,
  nickname,
  playerPosition = null,
  coreQuests = [],
  coreZones = []
}: GhostLayerStateInput): GhostLayerState {
  const flags = GHOST_FEATURE_FLAGS;
  const providerBundle = useMemo(() => resolveGhostProviderBundle(flags), [flags]);
  const providerMode = providerBundle.mode;
  const providerLabel = providerBundle.label;
  const ghostLayerActive = flags.enableGhostLayer && isGhostLayer(activeLayerId);
  const [activeScreenId, setActiveScreenId] = useState<GhostScreenId>("home");
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const providerContext = useMemo<GhostProviderContext>(
    () => ({
      layerId: activeLayerId,
      walletAddress,
      nickname
    }),
    [activeLayerId, nickname, walletAddress]
  );
  const [resources, setResources] = useState<GhostLayerResourceState>(() =>
    makeDisabledResources("Switch to the ghost layer to preview ghost scaffolding.", providerMode)
  );

  useEffect(() => {
    let cancelled = false;
    let delayId = 0;

    if (!flags.enableGhostLayer) {
      setResources(
        makeDisabledResources("Ghostlayer is disabled by feature flag.", providerMode)
      );
      return () => {
        cancelled = true;
        window.clearTimeout(delayId);
      };
    }

    if (!ghostLayerActive) {
      setResources(
        makeDisabledResources(
          "Ghostlayer screens are registered, but only activate when the ghost layer is selected.",
          providerMode
        )
      );
      return () => {
        cancelled = true;
        window.clearTimeout(delayId);
      };
    }

    if (!flags.enableGhostMockData && !flags.enableGhostLiveAavegotchiProviders) {
      setResources(
        makeDisabledResources(
          "No ghost data provider mode is enabled. Turn on mock data or wire live Aavegotchi providers in a later phase.",
          providerMode
        )
      );
      return () => {
        cancelled = true;
        window.clearTimeout(delayId);
      };
    }

    setResources(makeLoadingResources(providerMode));

    delayId = window.setTimeout(() => {
      loadGhostLayerResources({
        bundle: providerBundle,
        context: providerContext,
        coreQuests,
        coreZones,
        walletAddress,
        flags
      })
        .then((nextResources) => {
          if (cancelled) {
            return;
          }

          setResources(nextResources);
        })
        .catch((error: unknown) => {
          if (cancelled) {
            return;
          }

          const message = error instanceof Error ? error.message : "Could not load ghost scaffolding.";

          setResources(makeErrorResources(message, providerMode));
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(delayId);
    };
  }, [
    activeLayerId,
    flags,
    ghostLayerActive,
    nickname,
    coreQuests,
    coreZones,
    providerMode,
    providerBundle,
    providerContext,
    walletAddress
  ]);

  const resolvedQuestMetadata = useMemo(
    () =>
      coreQuests
        .map((quest) => resources.questMetadataMap.data?.[quest.questId]?.metadata)
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry)),
    [
      coreQuests,
      resources.questMetadataMap.data
    ]
  );

  const questCompatibilities = useMemo(
    () =>
      buildGhostQuestCompatibilities({
        coreQuests,
        metadata: resolvedQuestMetadata,
        identity: resources.identity.data,
        items: resources.items.data ?? [],
        loadout: resources.loadout.data,
        bond: resources.bond.data,
        season: resources.season.data
      }),
    [
      coreQuests,
      resolvedQuestMetadata,
      resources.bond.data,
      resources.identity.data,
      resources.items.data,
      resources.loadout.data,
      resources.season.data
    ]
  );
  const questCompatibilityByQuestId = useMemo(
    () => toQuestCompatibilityRecord(questCompatibilities),
    [questCompatibilities]
  );

  const questsResource = useMemo(() => {
    if (!ghostLayerActive) {
      return resources.quests;
    }

    if (
      !coreQuests.length ||
      ["disabled", "loading", "error"].includes(resources.questMetadataMap.status)
    ) {
      return resources.quests;
    }

    return makeResolvedResource(
      resolvedQuestMetadata,
      resources.quests.mode,
      "No ghost quest metadata has been loaded yet."
    );
  }, [
    coreQuests.length,
    ghostLayerActive,
    resolvedQuestMetadata,
    resources.questMetadataMap.status,
    resources.quests
  ]);

  const overlay = useMemo(
    () =>
      buildGhostMapOverlay({
        ghostZones: resources.ghostZones.data ?? [],
        ritualNodes: resources.ritualNodes.data ?? [],
        lore: resources.lore.data ?? [],
        events: resources.events.data ?? [],
        identity: resources.identity.data,
        overlayPreferences: resources.overlayPreferences.data,
        selectedPoiId
      }),
    [
      resources.events.data,
      resources.ghostZones.data,
      resources.identity.data,
      resources.lore.data,
      resources.overlayPreferences.data,
      resources.ritualNodes.data,
      selectedPoiId
    ]
  );

  const profileSummary = useMemo(
    () =>
      buildGhostProfileSummary(
        resources.identity.data,
        resources.items.data ?? [],
        resources.loadout.data,
        questCompatibilities,
        resources.season.data,
        resources.bond.data
      ),
    [
      questCompatibilities,
      resources.bond.data,
      resources.identity.data,
      resources.items.data,
      resources.loadout.data,
      resources.season.data
    ]
  );

  useEffect(() => {
    if (!overlay.pois.some((poi) => poi.poiId === selectedPoiId)) {
      setSelectedPoiId(null);
    }
  }, [overlay.pois, selectedPoiId]);

  useEffect(() => {
    if (!ghostLayerActive) {
      setSelectedPoiId(null);
    }
  }, [ghostLayerActive]);

  useEffect(() => {
    if (!isGhostScreenEnabled(activeScreenId, flags)) {
      setActiveScreenId("home");
    }
  }, [activeScreenId, flags]);

  function setOverlayPreferences(next: GhostOverlayPreferences) {
    setResources((current) => applyOverlayPreferencesToState(current, next));
  }

  function getRitualInteraction(nodeId: string) {
    return getRitualInteractionState(
      nodeId,
      resources.ritualNodes.data ?? [],
      playerPosition
    );
  }

  function performRitualCheckIn(nodeId: string) {
    const interaction = getRitualInteraction(nodeId);
    if (!interaction?.canCheckIn) {
      return false;
    }

    setResources((current) => applyRitualCheckInToState(current, nodeId));

    return true;
  }

  function applyQuestCompletion(questId: string) {
    const compatibility = questCompatibilityByQuestId[questId];
    if (!compatibility) {
      return;
    }

    setResources((current) =>
      applyQuestCompletionToState(current, questId, questCompatibilities)
    );
  }

  return {
    flags,
    activeScreenId,
    setActiveScreenId,
    isGhostLayerActive: ghostLayerActive,
    screenRegistry: GHOST_SCREEN_REGISTRY,
    providerMode,
    providerLabel,
    setOverlayPreferences,
    setSelectedPoiId,
    clearSelectedPoi() {
      setSelectedPoiId(null);
    },
    getRitualInteraction,
    performRitualCheckIn,
    applyQuestCompletion,
    questCompatibilities,
    questCompatibilityByQuestId,
    overlay,
    profileSummary,
    ...resources,
    quests: questsResource
  };
}
