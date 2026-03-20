import type { GhostFeatureFlags } from "./featureFlags";
import { createFallbackGhostQuestMetadataRepository } from "./metadataRepository";
import {
  createLiveAavegotchiSubgraphProvider,
  GHOST_TEST_WALLET
} from "./liveSubgraphProvider";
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

function getEffectiveWallet(
  context: GhostProviderContext,
  useTestWalletWhenEmpty: boolean
): string | null {
  if (context.walletAddress) return context.walletAddress;
  if (useTestWalletWhenEmpty) return GHOST_TEST_WALLET;
  return null;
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

function buildIdentity(
  context: GhostProviderContext,
  _flags: GhostFeatureFlags
): GhostIdentity | null {
  if (!hasWallet(context)) {
    return null;
  }

  return buildMockGhostIdentity(context.walletAddress!, context.nickname);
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
  options: {
    mode: GhostSourceMode;
    sourceBackedAssets: boolean;
    useLiveSubgraph?: boolean;
  }
): GhostLayerProviders {
  const contractsProvider = createAavegotchiContractsProvider();
  const useLiveSubgraph = options.useLiveSubgraph ?? false;
  const subgraphProvider = useLiveSubgraph ? createLiveAavegotchiSubgraphProvider() : null;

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
        const wallet = getEffectiveWallet(context, useLiveSubgraph);
        if (!wallet) return null;

        if (subgraphProvider) {
          const identity = await subgraphProvider.findIdentityByOwner(wallet);
          if (identity) {
            return { ...identity, displayName: context.nickname ?? identity.displayName };
          }
        }

        return buildIdentity(context, flags);
      }
    },
    inventory: {
      async getLoadout(context) {
        const wallet = getEffectiveWallet(context, useLiveSubgraph);
        if (!wallet) return null;

        if (subgraphProvider) {
          const identity = await subgraphProvider.findIdentityByOwner(wallet);
          if (identity?.loadout) return identity.loadout;
        }

        return hasWallet(context) ? buildMockLoadout() : null;
      },
      async listItems(context) {
        const wallet = getEffectiveWallet(context, useLiveSubgraph);
        if (!wallet) return [];

        if (subgraphProvider) {
          const identity = await subgraphProvider.findIdentityByOwner(wallet);
          const equippedIds = identity?.loadout?.equippedItemIds?.map(Number).filter((n) => n > 0) ?? [];
          const items = await subgraphProvider.listWearablesByOwner(wallet, equippedIds);
          if (items.length > 0 && options.sourceBackedAssets) {
            return hydrateAavegotchiWearableAssets(items, contractsProvider, flags);
          }
          if (items.length > 0) return items;
        }

        if (!hasWallet(context)) return [];

        const items = buildMockItems();
        if (!options.sourceBackedAssets) return items;
        return hydrateAavegotchiWearableAssets(items, contractsProvider, flags);
      }
    },
    traits: {
      async getTraitSet(context) {
        const wallet = getEffectiveWallet(context, useLiveSubgraph);
        if (!wallet) return null;

        if (subgraphProvider) {
          const identity = await subgraphProvider.findIdentityByOwner(wallet);
          if (identity?.traits) return identity.traits;
        }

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
    subgraph: subgraphProvider ?? {
      async listSourceReferences() {
        return MOCK_AAVEGOTCHI_SOURCE_REFERENCES;
      },
      async findIdentityByOwner(walletAddress: string) {
        return buildMockGhostIdentity(walletAddress, null);
      },
      async listWearablesByOwner() {
        return [];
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
      sourceBackedAssets: true,
      useLiveSubgraph: flags.enableGhostSubgraphReads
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
  const useSubgraph = flags.enableGhostSubgraphReads;
  const providers = createDomainProviders(flags, {
    mode: "live-ready",
    sourceBackedAssets: true,
    useLiveSubgraph: useSubgraph
  });

  return {
    mode: "live-ready",
    label: useSubgraph ? "Live Aavegotchi (subgraph + contracts)" : "Live-ready provider bundle",
    composition: useSubgraph ? "source-backed" : "fallback-composed",
    providers,
    notes: useSubgraph
      ? [
          "Identity and wearables from Aavegotchi Core Base subgraph.",
          "Avatar SVGs from Base Diamond contract. Test wallet used when no wallet connected."
        ]
      : [
          "Live provider slots are reserved, but live domain providers are not wired yet.",
          "Enable enableGhostSubgraphReads for live gotchi and wearable data."
        ],
    capabilities: {
      sourceBackedAssets: true,
      liveDomainData: useSubgraph,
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
