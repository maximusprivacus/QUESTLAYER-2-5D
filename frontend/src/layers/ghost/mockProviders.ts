import { GHOST_FEATURE_FLAGS } from "./featureFlags";
import type { GhostLayerProviders } from "./providers";
import { resolveGhostProviderBundle } from "./providerBundles";

export function createGhostMockProviders(): GhostLayerProviders {
  return resolveGhostProviderBundle(GHOST_FEATURE_FLAGS).providers;
}
