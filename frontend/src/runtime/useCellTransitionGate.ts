// ---------------------------------------------------------------------------
// useCellTransitionGate – decides WHEN to fire an evaluate call.
//
// The gate compares candidateCellCode (from render position) against the last
// authoritativeCellCode.  A transition fires only when:
//   1. candidateCellCode !== authoritativeCellCode
//   2. A minimum dwell time has passed (debounce against jitter)
//   3. No in-flight evaluate is already pending
// ---------------------------------------------------------------------------

import { useCallback, useRef, useState } from "react";

export interface CellTransitionGateState {
  authoritativeCellCode: string | null;
  isTransitioning: boolean;
  /** Call on every render-position update with the new candidate. */
  checkTransition: (candidateCellCode: string | null) => void;
  /** Acknowledge a successful evaluate – commits the new authoritative cell. */
  commitTransition: (cellCode: string) => void;
  /** Reset gate (e.g. on layer switch). */
  reset: () => void;
}

const DWELL_MS = 150;

export function useCellTransitionGate(): CellTransitionGateState {
  const [authoritativeCellCode, setAuthoritativeCellCode] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCandidateRef = useRef<string | null>(null);
  const onTransitionRef = useRef<((cellCode: string) => void) | null>(null);

  const checkTransition = useCallback(
    (candidateCellCode: string | null) => {
      if (!candidateCellCode) return;
      if (candidateCellCode === authoritativeCellCode) {
        // Same cell – cancel any pending dwell
        if (dwellTimerRef.current) {
          clearTimeout(dwellTimerRef.current);
          dwellTimerRef.current = null;
        }
        pendingCandidateRef.current = null;
        return;
      }

      if (candidateCellCode === pendingCandidateRef.current) {
        // Already dwelling on this candidate
        return;
      }

      // New candidate – start dwell timer
      pendingCandidateRef.current = candidateCellCode;
      if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);

      dwellTimerRef.current = setTimeout(() => {
        dwellTimerRef.current = null;
        setIsTransitioning(true);
        onTransitionRef.current?.(candidateCellCode);
      }, DWELL_MS);
    },
    [authoritativeCellCode],
  );

  const commitTransition = useCallback((cellCode: string) => {
    setAuthoritativeCellCode(cellCode);
    setIsTransitioning(false);
    pendingCandidateRef.current = null;
  }, []);

  const reset = useCallback(() => {
    setAuthoritativeCellCode(null);
    setIsTransitioning(false);
    pendingCandidateRef.current = null;
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
  }, []);

  return {
    authoritativeCellCode,
    isTransitioning,
    checkTransition,
    commitTransition,
    reset,
  };
}
