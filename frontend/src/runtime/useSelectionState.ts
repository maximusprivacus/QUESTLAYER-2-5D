// ---------------------------------------------------------------------------
// useSelectionState – tracks which entity the player has selected/focused.
//
// This is a lightweight state holder that will eventually drive panel/drawer
// ownership.  For Milestone 1 it simply records the selected entity ref and
// allows clearing it.
// ---------------------------------------------------------------------------

import { useCallback, useState } from "react";
import type { EntityRefDTO } from "../../../shared/dto";

export interface SelectionState {
  /** Currently tapped/clicked entity on the map or list. */
  selectedRef: EntityRefDTO | null;
  /** Entity the UI has expanded into a detail view. */
  focusedRef: EntityRefDTO | null;
  select: (ref: EntityRefDTO | null) => void;
  focus: (ref: EntityRefDTO | null) => void;
  clearAll: () => void;
}

export function useSelectionState(): SelectionState {
  const [selectedRef, setSelectedRef] = useState<EntityRefDTO | null>(null);
  const [focusedRef, setFocusedRef] = useState<EntityRefDTO | null>(null);

  const select = useCallback((ref: EntityRefDTO | null) => {
    setSelectedRef(ref);
  }, []);

  const focus = useCallback((ref: EntityRefDTO | null) => {
    setFocusedRef(ref);
  }, []);

  const clearAll = useCallback(() => {
    setSelectedRef(null);
    setFocusedRef(null);
  }, []);

  return { selectedRef, focusedRef, select, focus, clearAll };
}
