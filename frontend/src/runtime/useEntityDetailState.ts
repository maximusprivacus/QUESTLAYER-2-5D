import { useEffect, useMemo, useState } from "react";

import type {
  PlaceReadDetailDTO,
  PlaceReadSummaryDTO,
  QuestReadSummaryDTO,
  ZoneReadSummaryDTO
} from "../../../shared/dto";
import {
  adaptV2EncounterDetail,
  adaptV2EncounterSummary,
  adaptV2QuestDetailToLegacyQuest,
  adaptV2QuestSummaryToLegacyQuest,
  adaptV2ZoneDetailToLegacyZoneDetails,
  mergeLegacyZoneWithV2Summary
} from "../game/v2ContentAdapters";
import type {
  Coordinates,
  EncounterDetails,
  EncounterSummary,
  QuestDetailsResponse,
  QuestSummary,
  ZoneDetails,
  ZoneSummary
} from "../game/types";
import { apiRequest } from "../utils/api";
import {
  fetchV2EncounterDetail,
  fetchV2EncounterList,
  fetchV2PlaceDetail,
  fetchV2QuestDetail,
  fetchV2ZoneDetail
} from "./v2ContentApi";
import type { SelectionState } from "./useSelectionState";

function buildQuery(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === "") {
      return;
    }
    search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function toEncounterDetailsFallback(summary: EncounterSummary): EncounterDetails {
  return {
    ...summary,
    activeEngagement: null,
    activePrompt: null,
    latestOutcome: null,
    spawnedAt: null
  };
}

function toZoneStatus(
  presenceState: ZoneReadSummaryDTO["runtime"]["presenceState"]
): ZoneSummary["status"] {
  switch (presenceState) {
    case "inside":
      return "inside";
    case "nearby":
      return "nearby";
    case "completed":
      return "completed";
    default:
      return "available";
  }
}

function buildFallbackZoneFromV2(
  zone: ZoneReadSummaryDTO,
  legacyZone: ZoneSummary | null,
  placeSummary: PlaceReadSummaryDTO | null
): ZoneSummary {
  return mergeLegacyZoneWithV2Summary(
    legacyZone ?? {
      zoneId: zone.zoneId,
      layerId: zone.layerId,
      name: zone.name,
      slug: zone.slug,
      latitude: zone.location.lat,
      longitude: zone.location.lng,
      radius: zone.radius,
      lootScore: 0,
      lootTier: zone.lootPreview.lootTier,
      lootTable: zone.lootPreview.lootTable,
      shapeSeed: 0,
      isTemporary: Boolean(zone.timing.startsAt || zone.timing.endsAt),
      activeFrom: zone.timing.startsAt,
      activeUntil: zone.timing.endsAt,
      lifecycle: zone.timing.lifecycle,
      startsInSeconds: null,
      endsInSeconds: zone.timing.timeRemainingSec,
      isLive: zone.runtime.availabilityState !== "inactive",
      eventTag: null,
      district: null,
      createdAt: zone.createdAt,
      sizeTier: zone.sizeTier,
      dropRatePct: zone.lootPreview.dropRatePct,
      zoneKind: zone.zoneKind,
      distanceMeters: zone.runtime.distanceMeters ?? undefined,
      status: toZoneStatus(zone.runtime.presenceState),
      quests: []
    },
    zone,
    placeSummary
  );
}

interface UseEntityDetailStateOptions {
  selection: SelectionState;
  activeLayerId: string;
  walletAddress: string;
  hasActiveProfile: boolean;
  playerPosition: Coordinates;
  refreshIndex: number;
  zones: ZoneSummary[];
  standaloneQuests: QuestSummary[];
  v2ZoneSummaries: ZoneReadSummaryDTO[];
  v2QuestSummaries: QuestReadSummaryDTO[];
  placeSummaries: PlaceReadSummaryDTO[];
  onError?: (message: string) => void;
}

export interface EntityDetailState {
  zoneDetails: ZoneDetails | null;
  selectedPlaceDetail: PlaceReadDetailDTO | null;
  questDetails: QuestDetailsResponse | null;
  zoneEncounterSummaries: EncounterSummary[];
  encounterDetails: EncounterDetails | null;
  setEncounterDetails: (encounter: EncounterDetails | null) => void;
}

export function useEntityDetailState(options: UseEntityDetailStateOptions): EntityDetailState {
  const {
    selection,
    activeLayerId,
    walletAddress,
    hasActiveProfile,
    playerPosition,
    refreshIndex,
    zones,
    standaloneQuests,
    v2ZoneSummaries,
    v2QuestSummaries,
    placeSummaries,
    onError
  } = options;
  const [zoneDetails, setZoneDetails] = useState<ZoneDetails | null>(null);
  const [selectedPlaceDetail, setSelectedPlaceDetail] = useState<PlaceReadDetailDTO | null>(null);
  const [questDetails, setQuestDetails] = useState<QuestDetailsResponse | null>(null);
  const [zoneEncounterSummaries, setZoneEncounterSummaries] = useState<EncounterSummary[]>([]);
  const [encounterDetails, setEncounterDetails] = useState<EncounterDetails | null>(null);

  const placeSummaryById = useMemo(
    () => new Map(placeSummaries.map((place) => [place.placeId, place])),
    [placeSummaries]
  );

  useEffect(() => {
    const selectedZonePreview = zones.find((zone) => zone.zoneId === selection.selectedZoneId);
    if (
      !selection.selectedZoneId ||
      !selectedZonePreview ||
      selectedZonePreview.layerId !== activeLayerId
    ) {
      setZoneDetails(null);
      return;
    }

    const controller = new AbortController();
    const zoneId = selection.selectedZoneId;

    async function run() {
      const legacyDetailRequest = apiRequest<ZoneDetails>(
        `/zones/${zoneId}${buildQuery({
          wallet_address: hasActiveProfile ? walletAddress : undefined,
          layer_id: activeLayerId,
          latitude: playerPosition.latitude,
          longitude: playerPosition.longitude
        })}`,
        { signal: controller.signal }
      ).catch((error) => {
        if (isAbortError(error)) {
          throw error;
        }
        return null;
      });

      try {
        const v2Details = await fetchV2ZoneDetail(zoneId, {
          walletAddress: hasActiveProfile ? walletAddress : undefined,
          layerId: activeLayerId,
          lat: playerPosition.latitude,
          lng: playerPosition.longitude,
          signal: controller.signal
        });
        const legacyDetails = await legacyDetailRequest;
        const placeSummary =
          (v2Details.zone.placeRef
            ? placeSummaryById.get(v2Details.zone.placeRef.entityId) ?? null
            : null) ?? null;

        setZoneDetails(
          adaptV2ZoneDetailToLegacyZoneDetails({
            zone: v2Details.zone,
            fallback: selectedZonePreview,
            placeSummary,
            reviews: legacyDetails?.reviews,
            reviewStats: legacyDetails?.reviewStats
          })
        );
        selection.selectPlace(v2Details.zone.placeRef?.entityId ?? null);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        try {
          const legacyDetails = await legacyDetailRequest;
          if (legacyDetails) {
            setZoneDetails(legacyDetails);
            selection.selectPlace(legacyDetails.placeRef?.entityId ?? null);
            return;
          }
        } catch (legacyError) {
          if (isAbortError(legacyError)) {
            return;
          }
        }
        onError?.(error instanceof Error ? error.message : "Failed to load zone details.");
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    selection,
    selection.selectedZoneId,
    hasActiveProfile,
    activeLayerId,
    walletAddress,
    playerPosition.latitude,
    playerPosition.longitude,
    zones,
    placeSummaryById,
    refreshIndex,
    onError
  ]);

  useEffect(() => {
    const placeId = selection.selectedPlaceId;

    if (!placeId) {
      setSelectedPlaceDetail(null);
      return;
    }

    const controller = new AbortController();
    const selectedPlaceId = placeId;

    async function run() {
      try {
        const place = await fetchV2PlaceDetail(selectedPlaceId, {
          signal: controller.signal
        });
        setSelectedPlaceDetail(place);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setSelectedPlaceDetail(null);
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [selection.selectedPlaceId]);

  useEffect(() => {
    if (!selection.selectedZoneId) {
      setZoneEncounterSummaries([]);
      return;
    }

    const controller = new AbortController();
    const zoneId = selection.selectedZoneId;

    async function run() {
      try {
        const response = await fetchV2EncounterList({
          walletAddress: hasActiveProfile ? walletAddress : undefined,
          layerId: activeLayerId,
          zoneId,
          lat: playerPosition.latitude,
          lng: playerPosition.longitude,
          signal: controller.signal
        });
        setZoneEncounterSummaries((response.encounters ?? []).map((encounter) => adaptV2EncounterSummary(encounter)));
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        const fallbackEncounters =
          zoneDetails?.zoneId === zoneId
            ? (zoneDetails.linkedEncounters ?? []).map((encounter) => adaptV2EncounterSummary(encounter))
            : [];
        setZoneEncounterSummaries(fallbackEncounters);
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    selection.selectedZoneId,
    hasActiveProfile,
    walletAddress,
    activeLayerId,
    playerPosition.latitude,
    playerPosition.longitude,
    zoneDetails,
    refreshIndex
  ]);

  useEffect(() => {
    const selectedQuestId = selection.selectedQuestId;
    const selectedQuestPreview = (() => {
      if (!selectedQuestId) {
        return null;
      }

      const legacyQuest =
        standaloneQuests.find((quest) => quest.questId === selectedQuestId) ??
        zones.flatMap((zone) => zone.quests).find((quest) => quest.questId === selectedQuestId) ??
        null;
      const v2Quest = v2QuestSummaries.find((quest) => quest.questId === selectedQuestId) ?? null;

      if (!v2Quest) {
        return legacyQuest;
      }

      return adaptV2QuestSummaryToLegacyQuest(
        v2Quest,
        legacyQuest,
        v2Quest.placeRef ? placeSummaryById.get(v2Quest.placeRef.entityId) ?? null : null
      );
    })();

    if (
      !selectedQuestId ||
      !selectedQuestPreview ||
      selectedQuestPreview.layerId !== activeLayerId
    ) {
      setQuestDetails(null);
      return;
    }

    const controller = new AbortController();
    const questId = selectedQuestId;
    const previewZone = (() => {
      if (zoneDetails?.zoneId === selectedQuestPreview.zoneId) {
        return zoneDetails;
      }

      const legacyZone = zones.find((zone) => zone.zoneId === selectedQuestPreview.zoneId) ?? null;
      const v2Zone = v2ZoneSummaries.find((zone) => zone.zoneId === selectedQuestPreview.zoneId) ?? null;
      if (!v2Zone) {
        return legacyZone;
      }

      return buildFallbackZoneFromV2(
        v2Zone,
        legacyZone,
        v2Zone.placeRef ? placeSummaryById.get(v2Zone.placeRef.entityId) ?? null : null
      );
    })();

    async function run() {
      const legacyQuestRequest = apiRequest<QuestDetailsResponse>(
        `/zones/quest/${questId}${buildQuery({
          wallet_address: hasActiveProfile ? walletAddress : undefined,
          layer_id: activeLayerId
        })}`,
        { signal: controller.signal }
      ).catch((error) => {
        if (isAbortError(error)) {
          throw error;
        }
        return null;
      });

      try {
        const v2Details = await fetchV2QuestDetail(questId, {
          walletAddress: hasActiveProfile ? walletAddress : undefined,
          layerId: activeLayerId,
          lat: playerPosition.latitude,
          lng: playerPosition.longitude,
          signal: controller.signal
        });
        const legacyDetails = await legacyQuestRequest;
        const adaptedQuest = adaptV2QuestDetailToLegacyQuest(
          v2Details.quest,
          selectedQuestPreview,
          v2Details.quest.placeRef ? placeSummaryById.get(v2Details.quest.placeRef.entityId) ?? null : null
        );
        const adaptedZone =
          previewZone ??
          legacyDetails?.zone ??
          (selection.selectedZoneId && zoneDetails?.zoneId === selection.selectedZoneId ? zoneDetails : null) ??
          null;

        if (!adaptedZone) {
          throw new Error("Quest zone context is unavailable.");
        }

        setQuestDetails({
          quest: adaptedQuest,
          zone: adaptedZone
        });
        selection.selectPlace(v2Details.quest.placeRef?.entityId ?? adaptedZone.placeRef?.entityId ?? null);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        try {
          const legacyDetails = await legacyQuestRequest;
          if (legacyDetails) {
            setQuestDetails(legacyDetails);
            selection.selectPlace(legacyDetails.quest.placeRef?.entityId ?? legacyDetails.zone.placeRef?.entityId ?? null);
            return;
          }
        } catch (legacyError) {
          if (isAbortError(legacyError)) {
            return;
          }
        }

        onError?.(error instanceof Error ? error.message : "Failed to load quest.");
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    selection,
    selection.selectedQuestId,
    selection.selectedZoneId,
    hasActiveProfile,
    activeLayerId,
    walletAddress,
    playerPosition.latitude,
    playerPosition.longitude,
    standaloneQuests,
    zones,
    v2QuestSummaries,
    v2ZoneSummaries,
    zoneDetails,
    placeSummaryById,
    refreshIndex,
    onError
  ]);

  useEffect(() => {
    if (!selection.selectedEncounterId) {
      setEncounterDetails(null);
      return;
    }

    const controller = new AbortController();
    const encounterId = selection.selectedEncounterId;
    const fallbackEncounter =
      zoneEncounterSummaries.find((encounter) => encounter.encounterId === encounterId) ??
      (zoneDetails?.linkedEncounters ?? [])
        .map((encounter) => adaptV2EncounterSummary(encounter))
        .find((encounter) => encounter.encounterId === encounterId) ??
      null;

    async function run() {
      try {
        const response = await fetchV2EncounterDetail(encounterId, {
          walletAddress: hasActiveProfile ? walletAddress : undefined,
          layerId: activeLayerId,
          lat: playerPosition.latitude,
          lng: playerPosition.longitude,
          signal: controller.signal
        });
        setEncounterDetails(adaptV2EncounterDetail(response.encounter, fallbackEncounter));
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        if (fallbackEncounter) {
          setEncounterDetails(toEncounterDetailsFallback(fallbackEncounter));
          return;
        }
        setEncounterDetails(null);
        onError?.(error instanceof Error ? error.message : "Failed to load encounter.");
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    selection.selectedEncounterId,
    hasActiveProfile,
    walletAddress,
    activeLayerId,
    playerPosition.latitude,
    playerPosition.longitude,
    zoneEncounterSummaries,
    zoneDetails,
    onError
  ]);

  return {
    zoneDetails,
    selectedPlaceDetail,
    questDetails,
    zoneEncounterSummaries,
    encounterDetails,
    setEncounterDetails
  };
}
