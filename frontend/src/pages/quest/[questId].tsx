"use client";

import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { QuestDetailView } from "../../components/QuestDetailView";
import { sanitizeSelectableLayerId } from "../../components/questLayerGuards";
import { ScreenLayout } from "../../components/ScreenLayout";
import {
  adaptV2QuestDetailToLegacyQuest,
  adaptV2ZoneDetailToLegacyZoneDetails
} from "../../game/v2ContentAdapters";
import type { QuestDetailsResponse, ZoneDetails } from "../../game/types";
import { GHOST_FEATURE_FLAGS } from "../../layers/ghost/featureFlags";
import { fetchV2QuestDetail, fetchV2ZoneDetail } from "../../runtime/v2ContentApi";
import { apiRequest } from "../../utils/api";

function buildQuery(params: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value != null && value !== "") search.set(key, value);
  });
  const q = search.toString();
  return q ? `?${q}` : "";
}

export default function QuestDetailPage() {
  const router = useRouter();
  const questId = typeof router.query.questId === "string" ? router.query.questId : null;
  const [data, setData] = useState<QuestDetailsResponse | null>(null);
  const [zoneDetails, setZoneDetails] = useState<ZoneDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [questionAnswer, setQuestionAnswer] = useState("");
  const [scanToken, setScanToken] = useState("");
  const [photoReference, setPhotoReference] = useState("");
  const [isCompleting, setIsCompleting] = useState(false);

  const wallet =
    typeof window !== "undefined" ? window.localStorage.getItem("questlayer.wallet") ?? undefined : undefined;
  const layerId =
    typeof window !== "undefined"
      ? sanitizeSelectableLayerId(
          window.localStorage.getItem("questlayer.layerId"),
          GHOST_FEATURE_FLAGS.enableGhostLayer
        )
      : "core";

  useEffect(() => {
    if (!questId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const resolvedQuestId = questId;
    const query = buildQuery({
      wallet_address: wallet ?? undefined,
      layer_id: layerId
    });
    const legacyQuestRequest = apiRequest<QuestDetailsResponse>(`/zones/quest/${resolvedQuestId}${query}`).catch(
      (error) => {
        if (cancelled) {
          throw error;
        }
        return null;
      }
    );

    async function run() {
      try {
        const v2Quest = await fetchV2QuestDetail(resolvedQuestId, {
          walletAddress: wallet ?? undefined,
          layerId
        });
        const legacyQuest = await legacyQuestRequest;
        const zoneId = v2Quest.quest.zoneRef?.entityId ?? legacyQuest?.zone.zoneId ?? null;
        if (!zoneId) {
          throw new Error("Quest zone not found.");
        }

        let adaptedZone = legacyQuest?.zone ?? null;
        try {
          const v2Zone = await fetchV2ZoneDetail(zoneId, {
            walletAddress: wallet ?? undefined,
            layerId
          });
          adaptedZone = adaptV2ZoneDetailToLegacyZoneDetails({
            zone: v2Zone.zone,
            fallback: adaptedZone,
            reviews: [],
            reviewStats: adaptedZone
              ? {
                  averageRating: 0,
                  reviewCount: 0
                }
              : undefined
          });
        } catch {
          // zone fallback stays legacy-only when v2 zone detail is unavailable
        }

        if (!adaptedZone) {
          throw new Error("Quest zone could not be loaded.");
        }

        setData({
          quest: adaptV2QuestDetailToLegacyQuest(v2Quest.quest, legacyQuest?.quest ?? null),
          zone: adaptedZone
        });
      } catch (err) {
        const legacyQuest = await legacyQuestRequest;
        if (!cancelled && legacyQuest) {
          setData(legacyQuest);
          setError(null);
        } else if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load quest.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [questId, wallet, layerId]);

  useEffect(() => {
    if (!data?.zone?.zoneId) return;
    let cancelled = false;
    const zoneId = data.zone.zoneId;
    const fallbackZone = data.zone;
    const legacyZoneRequest = apiRequest<ZoneDetails>(
      `/zones/${zoneId}${buildQuery({
        wallet_address: wallet ?? undefined,
        layer_id: layerId
      })}`
    ).catch(() => null);

    async function run() {
      const legacyZone = await legacyZoneRequest;
      try {
        const v2Zone = await fetchV2ZoneDetail(zoneId, {
          walletAddress: wallet ?? undefined,
          layerId
        });
        if (!cancelled) {
          setZoneDetails(
            adaptV2ZoneDetailToLegacyZoneDetails({
              zone: v2Zone.zone,
              fallback: fallbackZone,
              reviews: legacyZone?.reviews,
              reviewStats: legacyZone?.reviewStats
            })
          );
        }
      } catch {
        if (!cancelled && legacyZone) {
          setZoneDetails(legacyZone);
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [data?.zone?.zoneId, layerId, wallet]);

  const handleComplete = useCallback(async () => {
    if (!data?.quest || !wallet) return;
    setIsCompleting(true);
    try {
      const position = { latitude: data.zone.latitude, longitude: data.zone.longitude };
      await apiRequest<{ moneyRewardUsd?: number }>("/quests/complete", {
        method: "POST",
        body: JSON.stringify({
          quest_id: data.quest.questId,
          wallet_address: wallet,
          player_position: position,
          answer: questionAnswer || undefined,
          qr_token: scanToken || undefined,
          photo_reference: photoReference || undefined
        })
      });
      setData((prev) =>
        prev?.quest
          ? { ...prev, quest: { ...prev.quest, completedByUser: true } }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Completion failed.");
    } finally {
      setIsCompleting(false);
    }
  }, [data, wallet, questionAnswer, scanToken, photoReference]);

  if (router.isFallback || !questId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[color:var(--quest-bg)] p-4">
        <p className="text-sm text-[color:var(--quest-muted)]" role="status">Loading…</p>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[color:var(--quest-bg)] p-4">
        <p className="text-sm text-[color:var(--quest-muted)]" role="status">Loading…</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[color:var(--quest-bg)] p-4">
        <p className="text-sm text-rose-400">{error}</p>
        <button
          type="button"
          onClick={() => router.back()}
          className="quest-secondary rounded-2xl px-4 py-2 text-sm"
        >
          Back
        </button>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const { quest, zone } = data;
  const reviews = zoneDetails?.reviews ?? [];

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length <= 1) {
      router.push("/");
    } else {
      router.back();
    }
  };

  return (
    <ScreenLayout title="Quest" onBack={handleBack}>
      <div className="pb-[max(env(safe-area-inset-bottom),0)]">
        <QuestDetailView
          quest={quest}
          zone={zone}
          reviews={reviews}
          onComplete={wallet ? handleComplete : undefined}
          isCompleting={isCompleting}
          canComplete={Boolean(wallet)}
          questionAnswer={questionAnswer}
          onQuestionAnswerChange={setQuestionAnswer}
          scanToken={scanToken}
          onScanTokenChange={setScanToken}
          photoReference={photoReference}
          onPhotoReferenceChange={setPhotoReference}
        />
      </div>
    </ScreenLayout>
  );
}
