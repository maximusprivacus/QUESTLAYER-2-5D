import { useCallback, useMemo, useState } from "react";

interface SelectZoneOptions {
  fromExplore?: boolean;
  placeId?: string | null;
}

interface SelectQuestOptions {
  zoneId?: string | null;
  placeId?: string | null;
}

interface SelectEncounterOptions {
  zoneId?: string | null;
  placeId?: string | null;
}

export interface SelectionState {
  selectedZoneId: string | null;
  selectedQuestId: string | null;
  selectedEncounterId: string | null;
  selectedPlaceId: string | null;
  zoneOpenedFromExplore: boolean;
  selectZone: (zoneId: string | null, options?: SelectZoneOptions) => void;
  selectQuest: (questId: string | null, options?: SelectQuestOptions) => void;
  selectEncounter: (encounterId: string | null, options?: SelectEncounterOptions) => void;
  selectPlace: (placeId: string | null) => void;
  clearQuestSelection: () => void;
  clearEncounterSelection: () => void;
  clearZoneSelection: () => void;
  clearAllSelections: () => void;
  backFromExploreZoneDetail: () => void;
}

export function useSelectionState(): SelectionState {
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(null);
  const [selectedEncounterId, setSelectedEncounterId] = useState<string | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [zoneOpenedFromExplore, setZoneOpenedFromExplore] = useState(false);

  const selectZone = useCallback((zoneId: string | null, options?: SelectZoneOptions) => {
    setSelectedZoneId(zoneId);
    setSelectedQuestId(null);
    setSelectedEncounterId(null);
    setSelectedPlaceId(options?.placeId ?? null);
    setZoneOpenedFromExplore(options?.fromExplore ?? false);
  }, []);

  const selectQuest = useCallback((questId: string | null, options?: SelectQuestOptions) => {
    if (options?.zoneId !== undefined) {
      setSelectedZoneId(options.zoneId);
    }
    setSelectedQuestId(questId);
    setSelectedEncounterId(null);
    if (options?.placeId !== undefined) {
      setSelectedPlaceId(options.placeId);
    }
  }, []);

  const selectEncounter = useCallback((encounterId: string | null, options?: SelectEncounterOptions) => {
    if (options?.zoneId !== undefined) {
      setSelectedZoneId(options.zoneId);
    }
    setSelectedEncounterId(encounterId);
    setSelectedQuestId(null);
    if (options?.placeId !== undefined) {
      setSelectedPlaceId(options.placeId);
    }
  }, []);

  const selectPlace = useCallback((placeId: string | null) => {
    setSelectedPlaceId(placeId);
  }, []);

  const clearQuestSelection = useCallback(() => {
    setSelectedQuestId(null);
  }, []);

  const clearEncounterSelection = useCallback(() => {
    setSelectedEncounterId(null);
  }, []);

  const clearZoneSelection = useCallback(() => {
    setSelectedZoneId(null);
    setZoneOpenedFromExplore(false);
  }, []);

  const clearAllSelections = useCallback(() => {
    setSelectedZoneId(null);
    setSelectedQuestId(null);
    setSelectedEncounterId(null);
    setSelectedPlaceId(null);
    setZoneOpenedFromExplore(false);
  }, []);

  const backFromExploreZoneDetail = useCallback(() => {
    setSelectedZoneId(null);
    setSelectedEncounterId(null);
    setSelectedPlaceId(null);
    setZoneOpenedFromExplore(false);
  }, []);

  return useMemo(
    () => ({
      selectedZoneId,
      selectedQuestId,
      selectedEncounterId,
      selectedPlaceId,
      zoneOpenedFromExplore,
      selectZone,
      selectQuest,
      selectEncounter,
      selectPlace,
      clearQuestSelection,
      clearEncounterSelection,
      clearZoneSelection,
      clearAllSelections,
      backFromExploreZoneDetail
    }),
    [
      selectedZoneId,
      selectedQuestId,
      selectedEncounterId,
      selectedPlaceId,
      zoneOpenedFromExplore,
      selectZone,
      selectQuest,
      selectEncounter,
      selectPlace,
      clearQuestSelection,
      clearEncounterSelection,
      clearZoneSelection,
      clearAllSelections,
      backFromExploreZoneDetail
    ]
  );
}
