import type { QuestSummary, ZoneSummary } from "../../game/types";
import { buildHeuristicGhostQuestMetadata } from "./integration";
import type {
  GhostBondState,
  GhostEvent,
  GhostIdentity,
  GhostItem,
  GhostLoadout,
  GhostLoreFragment,
  GhostQuestMetadata,
  GhostSeasonProgress,
  RitualNode
} from "./models";
import type { GhostProviderContext, GhostProgressionProvider } from "./providers";

export interface GhostQuestMetadataRecord {
  coreQuestId: string;
  metadata: GhostQuestMetadata;
  authority: "repository" | "heuristic-fallback";
  sourceLabel: string;
  temporaryFallback?: boolean;
}

export type GhostQuestMetadataMap = Record<string, GhostQuestMetadataRecord>;

export interface GhostQuestMetadataRepositoryInput {
  context: GhostProviderContext;
  coreQuests: QuestSummary[];
  coreZones: ZoneSummary[];
  identity: GhostIdentity | null;
  items: GhostItem[];
  loadout: GhostLoadout | null;
  bond: GhostBondState | null;
  season: GhostSeasonProgress | null;
  ritualNodes: RitualNode[];
  lore: GhostLoreFragment[];
  events: GhostEvent[];
}

export interface GhostQuestMetadataRepository {
  getMetadataByCoreQuestId(
    input: GhostQuestMetadataRepositoryInput
  ): Promise<GhostQuestMetadataMap>;
}

function toMetadataMap(
  metadata: GhostQuestMetadata[],
  authority: GhostQuestMetadataRecord["authority"],
  sourceLabel: string,
  temporaryFallback?: boolean
): GhostQuestMetadataMap {
  return metadata.reduce<GhostQuestMetadataMap>((record, entry) => {
    const coreQuestId = entry.coreQuestId ?? entry.questId;
    record[coreQuestId] = {
      coreQuestId,
      metadata: {
        ...entry,
        coreQuestId
      },
      authority,
      sourceLabel,
      temporaryFallback
    };
    return record;
  }, {});
}

export function createFallbackGhostQuestMetadataRepository(
  progressionProvider: GhostProgressionProvider
): GhostQuestMetadataRepository {
  return {
    async getMetadataByCoreQuestId(input) {
      const metadataTemplates = await progressionProvider.listQuestMetadata(input.context);
      const metadata = buildHeuristicGhostQuestMetadata({
        coreQuests: input.coreQuests,
        coreZones: input.coreZones,
        metadataTemplates,
        identity: input.identity,
        items: input.items,
        loadout: input.loadout,
        bond: input.bond,
        season: input.season,
        ritualNodes: input.ritualNodes,
        lore: input.lore,
        events: input.events
      });

      return toMetadataMap(
        metadata,
        "heuristic-fallback",
        "Heuristic metadata fallback",
        true
      );
    }
  };
}
