import type { QuestSummary, ZoneSummary } from "../../game/types";
import type { GhostFeatureFlags } from "./featureFlags";
import type { GhostProviderBundle } from "./providerBundles";
import type { GhostProviderContext } from "./providers";
import type { GhostLayerResourceState } from "./resourceState";
import { makeResolvedResource } from "./resourceState";

export interface LoadGhostLayerResourcesInput {
  bundle: GhostProviderBundle;
  context: GhostProviderContext;
  coreQuests: QuestSummary[];
  coreZones: ZoneSummary[];
  walletAddress?: string | null;
  flags: GhostFeatureFlags;
}

export async function loadGhostLayerResources({
  bundle,
  context,
  coreQuests,
  coreZones,
  walletAddress,
  flags
}: LoadGhostLayerResourcesInput): Promise<GhostLayerResourceState> {
  const { providers } = bundle;
  const [
    identity,
    loadout,
    items,
    traits,
    bond,
    rank,
    ritualNodes,
    ghostZones,
    overlayPreferences,
    events,
    season,
    lore,
    contracts,
    sources,
    assets
  ] = await Promise.all([
    providers.identity.getIdentity(context),
    providers.inventory.getLoadout(context),
    providers.inventory.listItems(context),
    providers.traits.getTraitSet(context),
    providers.progression.getBondState(context),
    providers.progression.getRank(context),
    providers.progression.listRitualNodes(context),
    providers.progression.listGhostZones(context),
    providers.progression.getOverlayPreferences(context),
    providers.progression.listEvents(context),
    providers.seasons.getSeasonProgress(context),
    providers.seasons.listLoreFragments(context),
    providers.contracts.listContracts(),
    providers.subgraph.listSourceReferences(),
    providers.assets.listAssets(context)
  ]);

  const avatar = await providers.avatarRenderer.getRenderState({
    context,
    identity,
    loadout,
    flags
  });

  const identityData =
    identity === null
      ? null
      : {
          ...identity,
          avatar,
          traits: traits ?? identity.traits,
          bond: bond ?? identity.bond,
          rank: rank ?? identity.rank,
          loadout: loadout ?? identity.loadout
        };

  const questMetadataMap = await providers.questMetadataRepository.getMetadataByCoreQuestId({
    context,
    coreQuests,
    coreZones,
    identity: identityData,
    items,
    loadout,
    bond,
    season,
    ritualNodes,
    lore,
    events
  });
  const questMetadata = coreQuests
    .map((quest) => questMetadataMap[quest.questId]?.metadata)
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  return {
    identity: makeResolvedResource(
      identityData,
      bundle.mode,
      walletAddress
        ? "No ghost identity was returned for this wallet."
        : "Connect or create a traveler wallet to bind a ghost identity."
    ),
    traits: makeResolvedResource(
      traits,
      bundle.mode,
      "No trait data has been attached yet."
    ),
    loadout: makeResolvedResource(
      loadout,
      bundle.mode,
      "No loadout has been configured yet."
    ),
    items: makeResolvedResource(
      items,
      bundle.mode,
      "Wardrobe inventory is empty in this scaffold."
    ),
    bond: makeResolvedResource(
      bond,
      bundle.mode,
      "Bond state is not available yet."
    ),
    rank: makeResolvedResource(
      rank,
      bundle.mode,
      "Rank progression is not available yet."
    ),
    questMetadataMap: makeResolvedResource(
      questMetadataMap,
      bundle.mode,
      "No ghost quest authority records have been loaded yet."
    ),
    quests: makeResolvedResource(
      questMetadata,
      bundle.mode,
      "No ghost quest metadata has been loaded yet."
    ),
    ritualNodes: makeResolvedResource(
      ritualNodes,
      bundle.mode,
      "No ritual nodes are available yet."
    ),
    ghostZones: makeResolvedResource(
      ghostZones,
      bundle.mode,
      "No ghost overlay zones are registered yet."
    ),
    overlayPreferences: makeResolvedResource(
      overlayPreferences,
      bundle.mode,
      "Overlay preferences are not configured yet."
    ),
    season: makeResolvedResource(
      season,
      bundle.mode,
      "Season progress is not configured yet."
    ),
    lore: makeResolvedResource(
      lore,
      bundle.mode,
      "No lore fragments are available yet."
    ),
    events: makeResolvedResource(
      events,
      bundle.mode,
      "No ghost events are currently scheduled."
    ),
    contracts: makeResolvedResource(
      contracts,
      bundle.mode,
      "No Base contract references are configured yet."
    ),
    sources: makeResolvedResource(
      sources,
      bundle.mode,
      "No canonical source references are configured yet."
    ),
    assets: makeResolvedResource(
      assets,
      bundle.mode,
      "No asset descriptors have been registered yet."
    )
  };
}
