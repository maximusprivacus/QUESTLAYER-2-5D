import assert from "node:assert/strict";
import test from "node:test";

import {
  GHOST_OVERLAY_LAYER_IDS,
  createGhostMapExtension
} from "../src/layers/ghost/mapExtension";
import type { GhostMapOverlayState } from "../src/layers/ghost/models";

class FakeGeoJsonSource {
  data: unknown;

  constructor(data: unknown) {
    this.data = data;
  }

  setData(data: unknown) {
    this.data = data;
  }
}

class FakeMap {
  sources = new Map<string, FakeGeoJsonSource>();
  layers = new Map<string, { id: string }>();
  layoutUpdates: Array<{ layerId: string; name: string; value: unknown }> = [];
  renderedFeatures: Array<{ layer?: { id?: string }; properties?: Record<string, unknown> }> = [];

  getSource(id: string) {
    return this.sources.get(id);
  }

  addSource(id: string, config: { data: unknown }) {
    this.sources.set(id, new FakeGeoJsonSource(config.data));
  }

  getLayer(id: string) {
    return this.layers.get(id);
  }

  addLayer(layer: { id: string }) {
    this.layers.set(layer.id, layer);
  }

  setLayoutProperty(layerId: string, name: string, value: unknown) {
    this.layoutUpdates.push({ layerId, name, value });
  }

  queryRenderedFeatures() {
    return this.renderedFeatures;
  }
}

function buildOverlay(): GhostMapOverlayState {
  return {
    zones: [
      {
        zoneId: "zone-1",
        label: "Echo Quarter",
        position: { latitude: 49.7487, longitude: 13.3772 },
        radiusMeters: 160,
        resonanceScore: 74,
        discovered: true,
        active: true,
        accentHex: "#c084fc",
        questIds: ["quest-1"]
      }
    ],
    pois: [
      {
        poiId: "poi-1",
        label: "Mirror Well",
        subtitle: "Ritual node",
        kind: "ritual",
        position: { latitude: 49.7487, longitude: 13.3772 },
        zoneId: "zone-1",
        discovered: true,
        hidden: false,
        stateLabel: "available",
        accentHex: "#a78bfa",
        sourceLabel: "Ritual node",
        questIds: ["quest-1"],
        ritualNodeId: "ritual-1"
      }
    ],
    selectedPoiId: "poi-1",
    selectedPoi: null
  };
}

test("ghost map extension registers overlay layers through the extension boundary", () => {
  const map = new FakeMap();
  let selectedPoiId: string | null = null;
  const extension = createGhostMapExtension({
    enabled: true,
    overlay: buildOverlay(),
    onSelectPoi: (poiId) => {
      selectedPoiId = poiId;
    }
  });

  extension.ensureLayers({ map: map as never, theme: "dark" });
  extension.sync({ map: map as never, theme: "dark" });
  map.renderedFeatures = [{ layer: { id: "ghost-poi-dot" }, properties: { poiId: "poi-1" } }];

  assert.deepEqual(extension.getInteractiveLayerIds(), [
    "ghost-poi-glow",
    "ghost-poi-dot"
  ]);
  assert.ok(map.sources.has("ghost-zones"));
  assert.ok(map.sources.has("ghost-pois"));
  assert.ok(map.layers.has("ghost-zones-fill"));
  assert.ok(map.layers.has("ghost-poi-dot"));
  assert.equal(
    extension.handleClick?.({ map: map as never, theme: "dark", event: { point: { x: 0, y: 0 } } as never }),
    true
  );
  assert.equal(selectedPoiId, "poi-1");
});

test("disabled ghost map extension removes interactive hot-path behavior", () => {
  const map = new FakeMap();
  const enabledExtension = createGhostMapExtension({
    enabled: true,
    overlay: buildOverlay(),
    onSelectPoi: () => {}
  });
  enabledExtension.ensureLayers({ map: map as never, theme: "light" });

  const disabledExtension = createGhostMapExtension({
    enabled: false,
    overlay: buildOverlay(),
    onSelectPoi: () => {
      throw new Error("disabled extension should not receive clicks");
    }
  });

  map.renderedFeatures = [{ layer: { id: "ghost-poi-dot" }, properties: { poiId: "poi-1" } }];
  disabledExtension.sync({ map: map as never, theme: "light" });

  assert.deepEqual(disabledExtension.getInteractiveLayerIds(), []);
  assert.equal(
    disabledExtension.handleClick?.({
      map: map as never,
      theme: "light",
      event: { point: { x: 0, y: 0 } } as never
    }),
    false
  );
  GHOST_OVERLAY_LAYER_IDS.forEach((layerId) => {
    assert.ok(
      map.layoutUpdates.some(
        (entry) =>
          entry.layerId === layerId &&
          entry.name === "visibility" &&
          entry.value === "none"
      )
    );
  });
});
