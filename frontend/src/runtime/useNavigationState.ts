// ---------------------------------------------------------------------------
// useNavigationState – tracks active navigation target and route.
//
// Milestone 1: placeholder store.  Full route/encounter navigation will be
// added when the canonical Route and Encounter entities are implemented.
// ---------------------------------------------------------------------------

import { useCallback, useState } from "react";
import type { EntityRefDTO, NavigationHintsDTO } from "../../../shared/dto";

export interface NavigationState {
  navigationTarget: EntityRefDTO | null;
  activeRouteId: string | null;
  hints: NavigationHintsDTO | null;
  setTarget: (ref: EntityRefDTO | null) => void;
  setActiveRoute: (routeId: string | null) => void;
  updateHints: (hints: NavigationHintsDTO) => void;
  clearNavigation: () => void;
}

export function useNavigationState(): NavigationState {
  const [navigationTarget, setNavigationTarget] = useState<EntityRefDTO | null>(null);
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null);
  const [hints, setHints] = useState<NavigationHintsDTO | null>(null);

  const setTarget = useCallback((ref: EntityRefDTO | null) => {
    setNavigationTarget(ref);
  }, []);

  const setActiveRoute = useCallback((routeId: string | null) => {
    setActiveRouteId(routeId);
  }, []);

  const updateHints = useCallback((h: NavigationHintsDTO) => {
    setHints(h);
  }, []);

  const clearNavigation = useCallback(() => {
    setNavigationTarget(null);
    setActiveRouteId(null);
    setHints(null);
  }, []);

  return {
    navigationTarget,
    activeRouteId,
    hints,
    setTarget,
    setActiveRoute,
    updateHints,
    clearNavigation,
  };
}
