import { useCallback } from "react";

import type { PanelId, QuestSummary } from "../game/types";
import type { SelectionState } from "./useSelectionState";

interface DetailSurfaceOptions {
  activePanel: PanelId;
  setActivePanel: (panel: PanelId) => void;
  setPanelOpen: (open: boolean) => void;
  setExploreTab: (tab: "zones" | "quests") => void;
  setChatSubView: (view: "list" | "thread") => void;
  setChatRecentExpanded: (expanded: boolean) => void;
  selection: SelectionState;
  clearGhostPoi: () => void;
  startUiTransition: (callback: () => void) => void;
}

export interface DetailSurfaceState {
  detailSurface: "zone" | "quest" | "encounter" | null;
  closePanel: () => void;
  showPanel: (panel: PanelId, options?: { open?: boolean; chatThread?: boolean }) => void;
  openZone: (zoneId: string) => void;
  openZoneFromExplore: (zoneId: string) => void;
  openQuest: (questId: string) => void;
  openQuestFromList: (quest: QuestSummary) => void;
  openEncounter: (encounterId: string) => void;
  closeQuestModal: () => void;
  closeEncounterModal: () => void;
  openExploreLists: () => void;
  backFromExploreZoneDetail: () => void;
}

export function useDetailSurfaceState(options: DetailSurfaceOptions): DetailSurfaceState {
  const {
    activePanel,
    setActivePanel,
    setPanelOpen,
    setExploreTab,
    setChatSubView,
    setChatRecentExpanded,
    selection,
    clearGhostPoi,
    startUiTransition
  } = options;

  const closePanel = useCallback(() => {
    startUiTransition(() => {
      if (activePanel === "zone" || activePanel === "explore") {
        selection.clearZoneSelection();
      }
      setActivePanel("map");
      setPanelOpen(false);
    });
  }, [activePanel, selection, setActivePanel, setPanelOpen, startUiTransition]);

  const showPanel = useCallback(
    (panel: PanelId, panelOptions?: { open?: boolean; chatThread?: boolean }) => {
      startUiTransition(() => {
        if (panel === "messages") {
          setChatSubView(panelOptions?.chatThread ? "thread" : "list");
          if (!panelOptions?.chatThread) {
            setChatRecentExpanded(false);
          }
        }
        setActivePanel(panel);
        setPanelOpen(panelOptions?.open ?? true);
      });
    },
    [setActivePanel, setChatRecentExpanded, setChatSubView, setPanelOpen, startUiTransition]
  );

  const openZone = useCallback(
    (zoneId: string) => {
      startUiTransition(() => {
        selection.selectZone(zoneId, { fromExplore: false, placeId: null });
        clearGhostPoi();
        setActivePanel("zone");
        setPanelOpen(true);
      });
    },
    [clearGhostPoi, selection, setActivePanel, setPanelOpen, startUiTransition]
  );

  const openZoneFromExplore = useCallback(
    (zoneId: string) => {
      startUiTransition(() => {
        selection.selectZone(zoneId, { fromExplore: true, placeId: null });
        clearGhostPoi();
        setExploreTab("zones");
        setActivePanel("explore");
        setPanelOpen(true);
      });
    },
    [clearGhostPoi, selection, setActivePanel, setExploreTab, setPanelOpen, startUiTransition]
  );

  const backFromExploreZoneDetail = useCallback(() => {
    startUiTransition(() => {
      selection.backFromExploreZoneDetail();
    });
  }, [selection, startUiTransition]);

  const openQuest = useCallback(
    (questId: string) => {
      startUiTransition(() => {
        selection.selectQuest(questId);
        clearGhostPoi();
      });
    },
    [clearGhostPoi, selection, startUiTransition]
  );

  const openQuestFromList = useCallback(
    (quest: QuestSummary) => {
      startUiTransition(() => {
        selection.selectQuest(quest.questId, {
          zoneId: quest.zoneId,
          placeId: quest.placeRef?.entityId ?? quest.placeSummary?.placeId ?? null
        });
        clearGhostPoi();
      });
    },
    [clearGhostPoi, selection, startUiTransition]
  );

  const openEncounter = useCallback(
    (encounterId: string) => {
      startUiTransition(() => {
        selection.selectEncounter(encounterId);
        clearGhostPoi();
      });
    },
    [clearGhostPoi, selection, startUiTransition]
  );

  const closeQuestModal = useCallback(() => {
    selection.clearQuestSelection();
  }, [selection]);

  const closeEncounterModal = useCallback(() => {
    selection.clearEncounterSelection();
  }, [selection]);

  const openExploreLists = useCallback(() => {
    startUiTransition(() => {
      selection.clearAllSelections();
      setExploreTab("zones");
      setActivePanel("explore");
      setPanelOpen(true);
    });
  }, [selection, setActivePanel, setExploreTab, setPanelOpen, startUiTransition]);

  const detailSurface = selection.selectedQuestId
    ? "quest"
    : selection.selectedEncounterId
      ? "encounter"
      : selection.selectedZoneId
        ? "zone"
        : null;

  return {
    detailSurface,
    closePanel,
    showPanel,
    openZone,
    openZoneFromExplore,
    openQuest,
    openQuestFromList,
    openEncounter,
    closeQuestModal,
    closeEncounterModal,
    openExploreLists,
    backFromExploreZoneDetail
  };
}
