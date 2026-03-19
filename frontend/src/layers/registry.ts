import type { LayerExtensionConfig } from "./types";

const CORE_LAYER_EXTENSION: LayerExtensionConfig = {
  layerId: "core",
  displayName: "Core",
  description: "Default QuestLayer presentation and gameplay.",
  rootThemeKey: "core"
};

const GHOST_LAYER_EXTENSION: LayerExtensionConfig = {
  layerId: "ghost",
  displayName: "Ghost",
  description: "Experimental ghostlayer scaffolding for future Aavegotchi-backed features.",
  rootThemeKey: "ghost",
  vignetteClassName: "quest-map-vignette--ghost",
  experimental: true
};

export const LAYER_EXTENSION_REGISTRY: Record<string, LayerExtensionConfig> = {
  core: CORE_LAYER_EXTENSION,
  ghost: GHOST_LAYER_EXTENSION
};

export function getLayerExtension(layerId: string): LayerExtensionConfig | null {
  return LAYER_EXTENSION_REGISTRY[layerId] ?? null;
}

export function isGhostLayer(layerId: string): boolean {
  return layerId === GHOST_LAYER_EXTENSION.layerId;
}
