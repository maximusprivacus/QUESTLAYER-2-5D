// ---------------------------------------------------------------------------
// useV2RuntimeBridge – glue hook that connects the v2 runtime evaluation loop
// to QuestLayerPage's existing state without requiring a rewrite.
//
// Usage in QuestLayerPage:
//   const v2 = useV2RuntimeBridge({
//     layerId: activeLayerId,
//     playerPosition,
//     walletAddress,
//     enabled: true,    // feature-flag toggle
//   });
//   // pass v2.cellOverlay to QuestMap extensions
//   // v2.authoritativeCellCode for debug display
//
// The bridge:
//   1. Bootstraps on layer change
//   2. Feeds render position changes to the candidate resolver
//   3. Gates transitions and fires evaluate calls
//   4. Feeds cell data into the MapCellOverlay extension
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { Coordinates } from "../game/types";
import { useRenderPosition } from "./useRenderPosition";
import { useCellTransitionGate } from "./useCellTransitionGate";
import { useWorldEvaluationStore } from "./useWorldEvaluationStore";
import { MapCellOverlayExtension } from "../map/MapCellOverlay";

interface V2BridgeOptions {
  layerId: string;
  playerPosition: Coordinates;
  walletAddress?: string;
  enabled: boolean;
}

export interface V2RuntimeBridgeState {
  candidateCellCode: string | null;
  authoritativeCellCode: string | null;
  isTransitioning: boolean;
  isBootstrapping: boolean;
  isEvaluating: boolean;
  error: string | null;
  lastEvaluation: ReturnType<typeof useWorldEvaluationStore>["lastEvaluation"];
  cellOverlay: MapCellOverlayExtension;
}

export function useV2RuntimeBridge(opts: V2BridgeOptions): V2RuntimeBridgeState {
  const { layerId, playerPosition, walletAddress, enabled } = opts;

  const store = useWorldEvaluationStore();
  const renderPos = useRenderPosition(playerPosition);
  const gate = useCellTransitionGate();
  const overlayRef = useRef(new MapCellOverlayExtension());

  // Bootstrap on layer change
  useEffect(() => {
    if (!enabled) return;
    gate.reset();
    store.reset();
    store.bootstrap(layerId, walletAddress, playerPosition.latitude, playerPosition.longitude);
  }, [layerId, enabled]);

  // Feed nearby cells into render position resolver + overlay
  useEffect(() => {
    if (!enabled) return;
    const cells = store.nearbyCells;
    renderPos.setCellIndex(cells);
    overlayRef.current.updateCells(cells);
  }, [store.nearbyCells, enabled]);

  // Feed player position changes into render position hook
  useEffect(() => {
    if (!enabled) return;
    renderPos.updatePosition(playerPosition);
  }, [playerPosition, enabled]);

  // Feed candidate cell into transition gate
  useEffect(() => {
    if (!enabled) return;
    gate.checkTransition(renderPos.candidateCellCode);
  }, [renderPos.candidateCellCode, enabled]);

  // Fire evaluate when gate opens (candidate != authoritative and dwell passed)
  const evaluatingRef = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    if (!gate.isTransitioning) return;
    if (evaluatingRef.current) return;

    const candidate = renderPos.candidateCellCode;
    if (!candidate) return;

    evaluatingRef.current = true;
    store
      .evaluate(layerId, candidate, {
        prevCellCode: gate.authoritativeCellCode ?? undefined,
        lat: playerPosition.latitude,
        lng: playerPosition.longitude,
        walletAddress,
      })
      .then((result) => {
        if (result) {
          gate.commitTransition(result.position.currentCellCode);
          overlayRef.current.updateAuthoritative(
            result.position.currentCellCode,
            result.position.traversedCellCodes,
          );
        }
      })
      .finally(() => {
        evaluatingRef.current = false;
      });
  }, [gate.isTransitioning, enabled]);

  return {
    candidateCellCode: renderPos.candidateCellCode,
    authoritativeCellCode: gate.authoritativeCellCode,
    isTransitioning: gate.isTransitioning,
    isBootstrapping: store.isBootstrapping,
    isEvaluating: store.isEvaluating,
    error: store.error,
    lastEvaluation: store.lastEvaluation,
    cellOverlay: overlayRef.current,
  };
}
