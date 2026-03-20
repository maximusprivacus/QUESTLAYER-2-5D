// ---------------------------------------------------------------------------
// useRenderPosition – tracks smooth visual position separately from
// authoritative cell.  Thin wrapper over the existing simulation controller's
// playerPosition, exposing a candidateCellCode derived from proximity.
// ---------------------------------------------------------------------------

import { useCallback, useRef, useState } from "react";
import type { Coordinates } from "../game/types";
import type { GridCellSummaryDTO } from "../../../shared/dto";
import { distanceMeters } from "../utils/geo";

interface RenderPositionState {
  /** Continuously-updated lat/lng from simulation or GPS. */
  renderPosition: Coordinates;
  /** Nearest cell to the render position (may be stale). */
  candidateCellCode: string | null;
  /** Update the render position and recompute candidate cell. */
  updatePosition: (pos: Coordinates) => void;
  /** Provide the set of known cells so candidate can be resolved. */
  setCellIndex: (cells: GridCellSummaryDTO[]) => void;
}

export function useRenderPosition(initial: Coordinates): RenderPositionState {
  const [renderPosition, setRenderPosition] = useState(initial);
  const [candidateCellCode, setCandidateCellCode] = useState<string | null>(null);
  const cellsRef = useRef<GridCellSummaryDTO[]>([]);

  const setCellIndex = useCallback((cells: GridCellSummaryDTO[]) => {
    cellsRef.current = cells;
  }, []);

  const updatePosition = useCallback((pos: Coordinates) => {
    setRenderPosition(pos);

    const cells = cellsRef.current;
    if (cells.length === 0) return;

    let best: GridCellSummaryDTO | null = null;
    let bestDist = Infinity;
    for (const cell of cells) {
      const d = distanceMeters(pos, {
        latitude: cell.centerLat,
        longitude: cell.centerLng,
      });
      if (d < bestDist) {
        bestDist = d;
        best = cell;
      }
    }

    // Only consider cells within 1.5x the cell size as candidates
    if (best && bestDist <= best.sizeMeters * 1.5) {
      setCandidateCellCode(best.cellCode);
    }
  }, []);

  return { renderPosition, candidateCellCode, updatePosition, setCellIndex };
}
