import { useCallback, useEffect, useState } from "react";

import { adaptV2EncounterDetail } from "../game/v2ContentAdapters";
import type { Coordinates, EncounterDetails } from "../game/types";
import { engageV2Encounter, resolveV2Encounter } from "./v2ContentApi";

function createClientRequestId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface NoticePayload {
  tone: "success" | "error" | "info";
  message: string;
}

interface UseEncounterInteractionStateOptions {
  encounter: EncounterDetails | null;
  walletAddress: string;
  activeLayerId: string;
  playerPosition: Coordinates;
  requireActiveProfile: (message: string) => boolean;
  onEncounterUpdate: (encounter: EncounterDetails) => void;
  onNotice: (notice: NoticePayload) => void;
  onRefresh: () => void;
}

export interface EncounterInteractionState {
  answer: string;
  setAnswer: (value: string) => void;
  isBusy: boolean;
  canEngage: boolean;
  canResolve: boolean;
  engage: () => Promise<void>;
  resolve: () => Promise<void>;
  reset: () => void;
}

export function useEncounterInteractionState(
  options: UseEncounterInteractionStateOptions
): EncounterInteractionState {
  const {
    encounter,
    walletAddress,
    activeLayerId,
    playerPosition,
    requireActiveProfile,
    onEncounterUpdate,
    onNotice,
    onRefresh
  } = options;
  const [answer, setAnswer] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setAnswer("");
  }, [encounter?.encounterId]);

  const engage = useCallback(async () => {
    if (!encounter) {
      return;
    }

    if (!requireActiveProfile("Create a traveler profile before engaging encounters.")) {
      return;
    }

    setIsBusy(true);
    try {
      const response = await engageV2Encounter(encounter.encounterId, {
        walletAddress,
        layerId: activeLayerId,
        lat: playerPosition.latitude,
        lng: playerPosition.longitude,
        clientRequestId: createClientRequestId("encounter-engage")
      });
      onEncounterUpdate(adaptV2EncounterDetail(response.encounter, encounter));
      setAnswer("");
      onNotice({
        tone: "info",
        message: response.prompt.hintText
          ? `Encounter engaged. Hint: ${response.prompt.hintText}`
          : "Encounter engaged. Answer the prompt to resolve it."
      });
      onRefresh();
    } catch (error) {
      onNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Encounter engage failed."
      });
    } finally {
      setIsBusy(false);
    }
  }, [
    encounter,
    walletAddress,
    activeLayerId,
    playerPosition.latitude,
    playerPosition.longitude,
    requireActiveProfile,
    onEncounterUpdate,
    onNotice,
    onRefresh
  ]);

  const resolve = useCallback(async () => {
    if (!encounter?.activeEngagement) {
      return;
    }

    if (!requireActiveProfile("Create a traveler profile before resolving encounters.")) {
      return;
    }

    if (!answer.trim()) {
      onNotice({
        tone: "info",
        message: "Enter an answer before resolving the encounter."
      });
      return;
    }

    setIsBusy(true);
    try {
      const response = await resolveV2Encounter(encounter.encounterId, {
        walletAddress,
        layerId: activeLayerId,
        engagementId: encounter.activeEngagement.engagementId,
        engagementRevision: encounter.activeEngagement.engagementRevision,
        answer: answer.trim(),
        lat: playerPosition.latitude,
        lng: playerPosition.longitude,
        clientRequestId: createClientRequestId("encounter-resolve")
      });
      onEncounterUpdate(adaptV2EncounterDetail(response.encounter, encounter));
      setAnswer("");
      onNotice({
        tone: response.outcome === "success" ? "success" : "info",
        message:
          response.outcome === "success"
            ? `Encounter resolved. ${response.profileOverlayDelta?.xpDelta ?? 0} XP secured.`
            : "Encounter failed. Check the cooldown before trying again."
      });
      onRefresh();
    } catch (error) {
      onNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Encounter resolve failed."
      });
    } finally {
      setIsBusy(false);
    }
  }, [
    encounter,
    answer,
    walletAddress,
    activeLayerId,
    playerPosition.latitude,
    playerPosition.longitude,
    requireActiveProfile,
    onEncounterUpdate,
    onNotice,
    onRefresh
  ]);

  const reset = useCallback(() => {
    setAnswer("");
  }, []);

  return {
    answer,
    setAnswer,
    isBusy,
    canEngage: Boolean(encounter?.engageable && !encounter.activePrompt),
    canResolve: Boolean(
      encounter?.activeEngagement &&
        encounter.activeEngagement.outcomeStatus === "pending" &&
        encounter.activePrompt
    ),
    engage,
    resolve,
    reset
  };
}
