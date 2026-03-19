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
  GhostOverlayPreferences,
  GhostQuestMetadata,
  GhostRank,
  GhostResource,
  GhostSeasonProgress,
  GhostSourceMode,
  GhostTraitSet,
  GhostZone,
  RitualNode
} from "./models";
import type { GhostQuestMetadataMap } from "./metadataRepository";

export interface GhostLayerResourceState {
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

export function makeResource<T>(
  status: GhostResource<T>["status"],
  mode: GhostSourceMode,
  data: T | null,
  message?: string
): GhostResource<T> {
  return {
    status,
    mode,
    data,
    message,
    updatedAt: new Date().toISOString()
  };
}

export function makeNullResource<T>(
  status: GhostResource<T>["status"],
  mode: GhostSourceMode,
  message?: string
): GhostResource<T> {
  return makeResource<T>(status, mode, null, message);
}

export function makeResolvedResource<T>(
  data: T | null,
  mode: GhostSourceMode,
  emptyMessage: string
): GhostResource<T> {
  if (data === null) {
    return makeNullResource<T>("empty", mode, emptyMessage);
  }

  if (Array.isArray(data) && data.length === 0) {
    return makeResource("empty", mode, data as T, emptyMessage);
  }

  return makeResource("ready", mode, data, undefined);
}

export function makeDisabledResources(
  message: string,
  mode: GhostSourceMode
): GhostLayerResourceState {
  return {
    identity: makeNullResource("disabled", mode, message),
    traits: makeNullResource("disabled", mode, message),
    loadout: makeNullResource("disabled", mode, message),
    items: makeNullResource("disabled", mode, message),
    bond: makeNullResource("disabled", mode, message),
    rank: makeNullResource("disabled", mode, message),
    questMetadataMap: makeNullResource("disabled", mode, message),
    quests: makeNullResource("disabled", mode, message),
    ritualNodes: makeNullResource("disabled", mode, message),
    ghostZones: makeNullResource("disabled", mode, message),
    overlayPreferences: makeNullResource("disabled", mode, message),
    season: makeNullResource("disabled", mode, message),
    lore: makeNullResource("disabled", mode, message),
    events: makeNullResource("disabled", mode, message),
    contracts: makeNullResource("disabled", mode, message),
    sources: makeNullResource("disabled", mode, message),
    assets: makeNullResource("disabled", mode, message)
  };
}

export function makeLoadingResources(mode: GhostSourceMode): GhostLayerResourceState {
  return {
    identity: makeNullResource("loading", mode, "Loading ghost identity scaffold…"),
    traits: makeNullResource("loading", mode, "Loading ghost traits…"),
    loadout: makeNullResource("loading", mode, "Loading ghost loadout…"),
    items: makeNullResource("loading", mode, "Loading ghost wardrobe…"),
    bond: makeNullResource("loading", mode, "Loading ghost bond state…"),
    rank: makeNullResource("loading", mode, "Loading ghost rank…"),
    questMetadataMap: makeNullResource("loading", mode, "Loading ghost quest authority map…"),
    quests: makeNullResource("loading", mode, "Loading ghost quest metadata…"),
    ritualNodes: makeNullResource("loading", mode, "Loading ritual nodes…"),
    ghostZones: makeNullResource("loading", mode, "Loading overlay zones…"),
    overlayPreferences: makeNullResource("loading", mode, "Loading overlay preferences…"),
    season: makeNullResource("loading", mode, "Loading season progress…"),
    lore: makeNullResource("loading", mode, "Loading codex fragments…"),
    events: makeNullResource("loading", mode, "Loading ghost events…"),
    contracts: makeNullResource("loading", mode, "Loading contract registry…"),
    sources: makeNullResource("loading", mode, "Loading canonical sources…"),
    assets: makeNullResource("loading", mode, "Loading asset descriptors…")
  };
}

export function makeErrorResources(
  message: string,
  mode: GhostSourceMode
): GhostLayerResourceState {
  return {
    identity: makeNullResource("error", mode, message),
    traits: makeNullResource("error", mode, message),
    loadout: makeNullResource("error", mode, message),
    items: makeNullResource("error", mode, message),
    bond: makeNullResource("error", mode, message),
    rank: makeNullResource("error", mode, message),
    questMetadataMap: makeNullResource("error", mode, message),
    quests: makeNullResource("error", mode, message),
    ritualNodes: makeNullResource("error", mode, message),
    ghostZones: makeNullResource("error", mode, message),
    overlayPreferences: makeNullResource("error", mode, message),
    season: makeNullResource("error", mode, message),
    lore: makeNullResource("error", mode, message),
    events: makeNullResource("error", mode, message),
    contracts: makeNullResource("error", mode, message),
    sources: makeNullResource("error", mode, message),
    assets: makeNullResource("error", mode, message)
  };
}
