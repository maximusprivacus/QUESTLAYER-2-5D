import type { LayerDefinition, QuestSummary, ZoneSummary } from "../game/types";
import { createGhostMapExtension } from "../layers/ghost/mapExtension";
import type { GhostMapOverlayState } from "../layers/ghost/models";
import { isGhostLayer } from "../layers/registry";

export function sanitizeSelectableLayerId(
  layerId: string | null | undefined,
  ghostLayerEnabled: boolean
) {
  if (!layerId) {
    return "core";
  }

  if (!ghostLayerEnabled && isGhostLayer(layerId)) {
    return "core";
  }

  return layerId;
}

export function filterSelectableLayers(
  layers: LayerDefinition[],
  ghostLayerEnabled: boolean
) {
  return ghostLayerEnabled ? layers : layers.filter((layer) => !isGhostLayer(layer.layerId));
}

export function buildGhostQuestInputSignature(quests: QuestSummary[]) {
  return quests
    .map((quest) =>
      [
        quest.questId,
        quest.zoneId,
        quest.title,
        quest.questCategory,
        quest.requiredConfirmation,
        quest.xpReward
      ].join(":")
    )
    .sort()
    .join("|");
}

export function buildGhostZoneInputSignature(zones: ZoneSummary[]) {
  return zones
    .map((zone) => [zone.zoneId, zone.layerId].join(":"))
    .sort()
    .join("|");
}

export function buildQuestMapExtensions({
  ghostLayerActive,
  ghostMapOverlaysEnabled,
  overlay,
  onSelectPoi
}: {
  ghostLayerActive: boolean;
  ghostMapOverlaysEnabled: boolean;
  overlay: GhostMapOverlayState | null;
  onSelectPoi: (poiId: string) => void;
}) {
  const enabled = ghostLayerActive && ghostMapOverlaysEnabled;

  return [
    createGhostMapExtension({
      enabled,
      overlay: enabled ? overlay : null,
      onSelectPoi
    })
  ];
}
