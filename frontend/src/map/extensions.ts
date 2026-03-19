import type maplibregl from "maplibre-gl";

import type { QuestLayerTheme } from "./mapStyle";

export interface QuestMapExtensionRenderArgs {
  map: maplibregl.Map;
  theme: QuestLayerTheme;
}

export interface QuestMapExtensionClickArgs extends QuestMapExtensionRenderArgs {
  event: maplibregl.MapMouseEvent;
}

export interface QuestMapExtension {
  extensionId: string;
  isEnabled: boolean;
  ensureLayers(args: QuestMapExtensionRenderArgs): void;
  sync(args: QuestMapExtensionRenderArgs): void;
  getInteractiveLayerIds(): string[];
  handleClick?(args: QuestMapExtensionClickArgs): boolean;
}
