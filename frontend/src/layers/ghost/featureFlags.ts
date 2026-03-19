export interface GhostFeatureFlags {
  enableGhostLayer: boolean;
  enableGhostLayerTheme: boolean;
  enableGhostMapOverlays: boolean;
  enableGhostQuests: boolean;
  enableGhostWardrobe: boolean;
  enableGhostSeasons: boolean;
  enableGhostRituals: boolean;
  enableGhostLore: boolean;
  enableGhostMockData: boolean;
  enableGhostLiveAavegotchiProviders: boolean;
  enableGhostSvgRendering: boolean;
  enableGhostContractReads: boolean;
  enableGhostSubgraphReads: boolean;
}

export type GhostFeatureFlagName = keyof GhostFeatureFlags;

export const GHOST_FEATURE_FLAGS: GhostFeatureFlags = {
  enableGhostLayer: true,
  enableGhostLayerTheme: true,
  enableGhostMapOverlays: true,
  enableGhostQuests: true,
  enableGhostWardrobe: true,
  enableGhostSeasons: true,
  enableGhostRituals: true,
  enableGhostLore: true,
  enableGhostMockData: true,
  enableGhostLiveAavegotchiProviders: false,
  enableGhostSvgRendering: true,
  enableGhostContractReads: true,
  enableGhostSubgraphReads: false
};

export function isGhostFeatureEnabled(
  flagName: GhostFeatureFlagName,
  flags: GhostFeatureFlags = GHOST_FEATURE_FLAGS
) {
  return flags[flagName];
}
