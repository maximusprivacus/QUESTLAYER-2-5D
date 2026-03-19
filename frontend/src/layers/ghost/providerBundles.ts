import type { GhostFeatureFlags } from "./featureFlags";
import { createFallbackGhostQuestMetadataRepository } from "./metadataRepository";
import {
  buildMockAssetDescriptors,
  buildMockAvatarRenderState,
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
} from "./mockData";
import type {
  GhostAvatarRenderState,
  GhostIdentity,
  GhostLoadout,
  GhostSourceMode
} from "./models";
import type {
  GhostAvatarRendererAdapter,
  GhostLayerProviders,
  GhostProviderContext
} from "./providers";
import { buildAavegotchiAvatarPreviewRenderState } from "./renderers/AavegotchiAvatarPreviewAdapter";
import { createAavegotchiContractsProvider } from "./renderers/aavegotchiContractClient";
import { hydrateAavegotchiWearableAssets } from "./renderers/AavegotchiWearableAssetAdapter";

export type GhostProviderBundleComposition =
  | "mock"
  | "source-backed"
  | "live-ready"
  | "fallback-composed";

export interface GhostProviderBundle {
  mode: GhostSourceMode;
  label: string;
  composition: GhostProviderBundleComposition;
  providers: GhostLayerProviders;
  notes: string[];
  capabilities: {
    sourceBackedAssets: boolean;
    liveDomainData: boolean;
    authoritativeQuestMetadata: boolean;
  };
}

function hasWallet(context: GhostProviderContext) {
  return Boolean(context.walletAddress);
}

function buildEmptyAvatarState(mode: GhostSourceMode, sourceLabel: string): GhostAvatarRenderState {
  return {
    renderer: "mock-card",
    status: "empty",
    mode,
    label: "No ghost identity yet",
    sourceLabel,
    assets: [],
    notes: "Bind a wallet or enable live Aavegotchi providers in a later phase."
  };
}

function buildIdentity(context: GhostProviderContext): GhostIdentity | null {
  if (!hasWallet(context)) {
    return null;
  }

  return buildMockGhostIdentity(context.walletAddress, context.nickname);
}

function createMockAvatarRenderer(): GhostAvatarRendererAdapter {
  return {
    async getRenderState({ identity }) {
      if (!identity) {
        return buildEmptyAvatarState("mock", "Mock provider");
      }

      const renderState = buildMockAvatarRenderState();
      return {
        ...renderState,
        mode: "mock",
        sourceLabel: "Mock provider"
      };
    }
  };
}

function createSourceBackedAvatarRenderer(
  flags: GhostFeatureFlags
): GhostAvatarRendererAdapter {
  const contractsProvider = createAavegotchiContractsProvider();

  return {
    async getRenderState({ identity }) {
      if (!identity) {
        return buildEmptyAvatarState("source-backed", "Source-backed provider");
      }

      return buildAavegotchiAvatarPreviewRenderState({
        identity,
        contracts: contractsProvider,
        canUseOfficialSvg: flags.enableGhostSvgRendering && flags.enableGhostContractReads
      });
    }
  };
}

function createDomainProviders(
  flags: GhostFeatureFlags,
  options: { mode: GhostSourceMode; sourceBackedAssets: boolean }
): GhostLayerProviders {
  const contractsProvider = createAavegotchiContractsProvider();
  const progressionProvider = {
    async getBondState(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockBondState() : null;
    },
    async getRank(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockRank() : null;
    },
    async listQuestMetadata(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockQuestMetadata() : [];
    },
    async listRitualNodes(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockRitualNodes() : [];
    },
    async listGhostZones(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockGhostZones() : [];
    },
    async getOverlayPreferences(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockOverlayPreferences() : null;
    },
    async listEvents(context: GhostProviderContext) {
      return hasWallet(context) ? buildMockEvents() : [];
    }
  };

  return {
    identity: {
      async getIdentity(context) {
        return buildIdentity(context);
      }
    },
    inventory: {
      async getLoadout(context) {
        return hasWallet(context) ? buildMockLoadout() : null;
      },
      async listItems(context) {
        if (!hasWallet(context)) {
          return [];
        }

        const items = buildMockItems();
        if (!options.sourceBackedAssets) {
          return items;
        }

        return hydrateAavegotchiWearableAssets(items, contractsProvider, flags);
      }
    },
    traits: {
      async getTraitSet(context) {
        return hasWallet(context) ? buildMockTraitSet() : null;
      }
    },
    progression: progressionProvider,
    seasons: {
      async getSeasonProgress(context) {
        return hasWallet(context) ? buildMockSeasonProgress() : null;
      },
      async listLoreFragments(context) {
        return hasWallet(context) ? buildMockLoreFragments() : [];
      }
    },
    questMetadataRepository: createFallbackGhostQuestMetadataRepository(
      progressionProvider
    ),
    avatarRenderer: options.sourceBackedAssets
      ? createSourceBackedAvatarRenderer(flags)
      : createMockAvatarRenderer(),
    contracts: contractsProvider,
    subgraph: {
      async listSourceReferences() {
        return MOCK_AAVEGOTCHI_SOURCE_REFERENCES;
      },
      async findIdentityByOwner(walletAddress: string) {
        return buildMockGhostIdentity(walletAddress, null);
      }
    },
    assets: {
      async listAssets(context) {
        return hasWallet(context) ? buildMockAssetDescriptors() : [];
      }
    }
  };
}

export function createMockGhostProviderBundle(
  flags: GhostFeatureFlags
): GhostProviderBundle {
  return {
    mode: "mock",
    label: "Mock provider bundle",
    composition: "mock",
    providers: createDomainProviders(flags, {
      mode: "mock",
      sourceBackedAssets: false
    }),
    notes: ["All ghost identity, progression, and asset data is scaffolded locally."],
    capabilities: {
      sourceBackedAssets: false,
      liveDomainData: false,
      authoritativeQuestMetadata: false
    }
  };
}

export function createSourceBackedGhostProviderBundle(
  flags: GhostFeatureFlags
): GhostProviderBundle {
  return {
    mode: "source-backed",
    label: "Mock data + official asset renderers",
    composition: "fallback-composed",
    providers: createDomainProviders(flags, {
      mode: "source-backed",
      sourceBackedAssets: true
    }),
    notes: [
      "Identity, progression, and metadata still come from scaffolded mock providers.",
      "Avatar and wearable rendering are source-backed through official contract adapters.",
      "Ghost quest metadata is exposed through a repository boundary but still falls back to heuristics."
    ],
    capabilities: {
      sourceBackedAssets: true,
      liveDomainData: false,
      authoritativeQuestMetadata: false
    }
  };
}

export function createLiveGhostProviderBundle(
  flags: GhostFeatureFlags
): GhostProviderBundle {
  const sourceBackedFallback = createSourceBackedGhostProviderBundle(flags);

  return {
    mode: "live-ready",
    label: "Live-ready provider bundle",
    composition: "fallback-composed",
    providers: sourceBackedFallback.providers,
    notes: [
      "Live provider slots are reserved, but live domain providers are not wired yet.",
      "Until backend/subgraph providers land, this bundle falls back to the source-backed scaffold."
    ],
    capabilities: {
      sourceBackedAssets: true,
      liveDomainData: false,
      authoritativeQuestMetadata: false
    }
  };
}

export function resolveGhostProviderBundle(
  flags: GhostFeatureFlags
): GhostProviderBundle {
  if (flags.enableGhostLiveAavegotchiProviders) {
    return createLiveGhostProviderBundle(flags);
  }

  if (flags.enableGhostMockData && (flags.enableGhostSvgRendering || flags.enableGhostContractReads)) {
    return createSourceBackedGhostProviderBundle(flags);
  }

  if (flags.enableGhostMockData) {
    return createMockGhostProviderBundle(flags);
  }

  return createSourceBackedGhostProviderBundle(flags);
}
