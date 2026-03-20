import type { GhostFeatureFlags } from "./featureFlags";
import type { GhostQuestMetadataRepository } from "./metadataRepository";
import type {
  AavegotchiAvatarPreviewInput,
  AavegotchiAssetDescriptor,
  AavegotchiContractReference,
  AavegotchiSourceReference,
  GhostAvatarRenderState,
  GhostBondState,
  GhostEvent,
  GhostIdentity,
  GhostItem,
  GhostLoadout,
  GhostLoreFragment,
  GhostOverlayPreferences,
  GhostQuestMetadata,
  GhostRank,
  GhostSeasonProgress,
  GhostTraitSet,
  GhostZone,
  RitualNode
} from "./models";

export interface GhostProviderContext {
  layerId: string;
  walletAddress?: string | null;
  nickname?: string | null;
}

export interface GhostIdentityProvider {
  getIdentity(context: GhostProviderContext): Promise<GhostIdentity | null>;
}

export interface GhostInventoryProvider {
  getLoadout(context: GhostProviderContext): Promise<GhostLoadout | null>;
  listItems(context: GhostProviderContext): Promise<GhostItem[]>;
}

export interface GhostTraitProvider {
  getTraitSet(context: GhostProviderContext): Promise<GhostTraitSet | null>;
}

export interface GhostProgressionProvider {
  getBondState(context: GhostProviderContext): Promise<GhostBondState | null>;
  getRank(context: GhostProviderContext): Promise<GhostRank | null>;
  listQuestMetadata(context: GhostProviderContext): Promise<GhostQuestMetadata[]>;
  listRitualNodes(context: GhostProviderContext): Promise<RitualNode[]>;
  listGhostZones(context: GhostProviderContext): Promise<GhostZone[]>;
  getOverlayPreferences(context: GhostProviderContext): Promise<GhostOverlayPreferences | null>;
  listEvents(context: GhostProviderContext): Promise<GhostEvent[]>;
}

export interface GhostSeasonProvider {
  getSeasonProgress(context: GhostProviderContext): Promise<GhostSeasonProgress | null>;
  listLoreFragments(context: GhostProviderContext): Promise<GhostLoreFragment[]>;
}

export interface GhostAvatarRendererAdapter {
  getRenderState(input: {
    context: GhostProviderContext;
    identity: GhostIdentity | null;
    loadout: GhostLoadout | null;
    flags: GhostFeatureFlags;
  }): Promise<GhostAvatarRenderState>;
}

export interface AavegotchiContractsProvider {
  listContracts(): Promise<AavegotchiContractReference[]>;
  readAvatarSvg(tokenId: string): Promise<string | null>;
  previewAvatarSvg(input: AavegotchiAvatarPreviewInput): Promise<string | null>;
  readWearableSvg(itemId: number): Promise<string | null>;
}

export interface AavegotchiSubgraphProvider {
  listSourceReferences(): Promise<AavegotchiSourceReference[]>;
  findIdentityByOwner(walletAddress: string): Promise<GhostIdentity | null>;
  listWearablesByOwner(walletAddress: string, equippedWearableIds: number[]): Promise<GhostItem[]>;
}

export interface AavegotchiAssetProvider {
  listAssets(context: GhostProviderContext): Promise<AavegotchiAssetDescriptor[]>;
}

export interface GhostLayerProviders {
  identity: GhostIdentityProvider;
  inventory: GhostInventoryProvider;
  traits: GhostTraitProvider;
  progression: GhostProgressionProvider;
  seasons: GhostSeasonProvider;
  questMetadataRepository: GhostQuestMetadataRepository;
  avatarRenderer: GhostAvatarRendererAdapter;
  contracts: AavegotchiContractsProvider;
  subgraph: AavegotchiSubgraphProvider;
  assets: AavegotchiAssetProvider;
}
