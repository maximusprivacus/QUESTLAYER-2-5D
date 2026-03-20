// ---------------------------------------------------------------------------
// MapCellOverlay – QuestMapExtension that renders the cell grid on the map.
//
// Visualises:
//   • current authoritative cell (green fill)
//   • nearby/visible cells (subtle outline)
//   • traversed cells (faded fill trail)
//
// Uses MapLibre GeoJSON source + fill/line layers.
// Designed to coexist with existing zone/quest rendering.
// ---------------------------------------------------------------------------

import type maplibregl from "maplibre-gl";
import type { Feature, FeatureCollection, Polygon } from "geojson";

import type { QuestMapExtension, QuestMapExtensionRenderArgs } from "./extensions";
import type { GridCellSummaryDTO } from "../../../shared/dto";

const SOURCE_ID = "ql-cell-overlay";
const FILL_LAYER_ID = "ql-cell-fill";
const LINE_LAYER_ID = "ql-cell-line";

type CellRole = "authoritative" | "traversed" | "nearby";

interface CellOverlayState {
  authoritativeCellCode: string | null;
  traversedCellCodes: string[];
  cells: GridCellSummaryDTO[];
}

function cellToPolygon(
  cell: GridCellSummaryDTO,
  role: CellRole,
): Feature<Polygon> {
  const halfDeg = (cell.sizeMeters / 111_320) * 0.5;
  const latScale = Math.cos((cell.centerLat * Math.PI) / 180);
  const halfLng = halfDeg / (latScale || 1);

  const coordinates: [number, number][] = [
    [cell.centerLng - halfLng, cell.centerLat - halfDeg],
    [cell.centerLng + halfLng, cell.centerLat - halfDeg],
    [cell.centerLng + halfLng, cell.centerLat + halfDeg],
    [cell.centerLng - halfLng, cell.centerLat + halfDeg],
    [cell.centerLng - halfLng, cell.centerLat - halfDeg],
  ];

  return {
    type: "Feature",
    properties: { cellCode: cell.cellCode, role, name: cell.generatedName },
    geometry: { type: "Polygon", coordinates: [coordinates] },
  };
}

function buildFeatureCollection(state: CellOverlayState): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  const authCode = state.authoritativeCellCode;
  const traversedSet = new Set(state.traversedCellCodes);

  for (const cell of state.cells) {
    let role: CellRole;
    if (cell.cellCode === authCode) {
      role = "authoritative";
    } else if (traversedSet.has(cell.cellCode)) {
      role = "traversed";
    } else {
      role = "nearby";
    }
    features.push(cellToPolygon(cell, role));
  }

  return { type: "FeatureCollection", features };
}

export class MapCellOverlayExtension implements QuestMapExtension {
  extensionId = "cell-overlay";
  isEnabled = true;

  private state: CellOverlayState = {
    authoritativeCellCode: null,
    traversedCellCodes: [],
    cells: [],
  };

  updateCells(cells: GridCellSummaryDTO[]): void {
    this.state.cells = cells;
  }

  updateAuthoritative(cellCode: string | null, traversed: string[]): void {
    this.state.authoritativeCellCode = cellCode;
    this.state.traversedCellCodes = traversed;
  }

  ensureLayers({ map }: QuestMapExtensionRenderArgs): void {
    if (map.getSource(SOURCE_ID)) return;

    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });

    map.addLayer({
      id: FILL_LAYER_ID,
      type: "fill",
      source: SOURCE_ID,
      paint: {
        "fill-color": [
          "match",
          ["get", "role"],
          "authoritative", "rgba(46, 204, 113, 0.35)",
          "traversed", "rgba(46, 204, 113, 0.12)",
          "rgba(100, 100, 100, 0.06)",
        ] as unknown as maplibregl.ExpressionSpecification,
        "fill-opacity": 0.8,
      },
    });

    map.addLayer({
      id: LINE_LAYER_ID,
      type: "line",
      source: SOURCE_ID,
      paint: {
        "line-color": [
          "match",
          ["get", "role"],
          "authoritative", "rgba(46, 204, 113, 0.8)",
          "traversed", "rgba(46, 204, 113, 0.3)",
          "rgba(150, 150, 150, 0.15)",
        ] as unknown as maplibregl.ExpressionSpecification,
        "line-width": [
          "match",
          ["get", "role"],
          "authoritative", 2,
          1,
        ] as unknown as maplibregl.ExpressionSpecification,
      },
    });
  }

  sync({ map }: QuestMapExtensionRenderArgs): void {
    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    source.setData(buildFeatureCollection(this.state));
  }

  getInteractiveLayerIds(): string[] {
    return [];
  }
}
