// ---------------------------------------------------------------------------
// useWorldEvaluationStore – orchestrates bootstrap + evaluate calls, holds
// the latest v2 response data, and manages the client-side sequence counter.
//
// This store is designed to coexist with the existing QuestLayerPage world
// loading.  It does NOT replace QuestLayerPage state – it augments it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import type {
  CellEvaluateResponseDTO,
  GridCellSummaryDTO,
  LayerBootstrapResponseDTO,
  VisibilitySliceDTO,
} from "../../../shared/dto";
import { fetchBootstrap, fetchCellEvaluate } from "./v2Api";

export interface WorldEvaluationState {
  bootstrapData: LayerBootstrapResponseDTO | null;
  lastEvaluation: CellEvaluateResponseDTO | null;
  nearbyCells: GridCellSummaryDTO[];
  visibility: VisibilitySliceDTO | null;
  isBootstrapping: boolean;
  isEvaluating: boolean;
  error: string | null;

  /** Trigger initial bootstrap for a layer. */
  bootstrap: (layerId: string, walletAddress?: string, lat?: number, lng?: number) => void;
  /** Evaluate a cell transition. Returns the response or null on error. */
  evaluate: (
    layerId: string,
    cellCode: string,
    opts?: {
      prevCellCode?: string;
      lat?: number;
      lng?: number;
      walletAddress?: string;
    },
  ) => Promise<CellEvaluateResponseDTO | null>;
  /** Reset store (layer switch). */
  reset: () => void;
}

export function useWorldEvaluationStore(): WorldEvaluationState {
  const [bootstrapData, setBootstrapData] = useState<LayerBootstrapResponseDTO | null>(null);
  const [lastEvaluation, setLastEvaluation] = useState<CellEvaluateResponseDTO | null>(null);
  const [nearbyCells, setNearbyCells] = useState<GridCellSummaryDTO[]>([]);
  const [visibility, setVisibility] = useState<VisibilitySliceDTO | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBootstrapData(null);
    setLastEvaluation(null);
    setNearbyCells([]);
    setVisibility(null);
    setIsBootstrapping(false);
    setIsEvaluating(false);
    setError(null);
    clientSeqRef.current = 0;
  }, []);

  // Abort on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const bootstrap = useCallback(
    (layerId: string, walletAddress?: string, lat?: number, lng?: number) => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setIsBootstrapping(true);
      setError(null);

      fetchBootstrap(layerId, { walletAddress, lat, lng, signal: ac.signal })
        .then((data) => {
          if (ac.signal.aborted) return;
          setBootstrapData(data);
          setNearbyCells(data.nearbyCells);
          setVisibility(data.visibility);
          setIsBootstrapping(false);
        })
        .catch((err: unknown) => {
          if (ac.signal.aborted) return;
          setError(err instanceof Error ? err.message : "Bootstrap failed");
          setIsBootstrapping(false);
        });
    },
    [],
  );

  const evaluate = useCallback(
    async (
      layerId: string,
      cellCode: string,
      opts?: {
        prevCellCode?: string;
        lat?: number;
        lng?: number;
        walletAddress?: string;
      },
    ): Promise<CellEvaluateResponseDTO | null> => {
      const seq = ++clientSeqRef.current;
      setIsEvaluating(true);
      setError(null);

      try {
        const result = await fetchCellEvaluate(layerId, cellCode, {
          ...opts,
          clientSeq: seq,
        });
        setLastEvaluation(result);
        if (result.visibility.zones.length > 0 || result.visibility.quests.length > 0) {
          setVisibility(result.visibility);
        }
        setIsEvaluating(false);
        return result;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Evaluate failed");
        setIsEvaluating(false);
        return null;
      }
    },
    [],
  );

  return {
    bootstrapData,
    lastEvaluation,
    nearbyCells,
    visibility,
    isBootstrapping,
    isEvaluating,
    error,
    bootstrap,
    evaluate,
    reset,
  };
}
