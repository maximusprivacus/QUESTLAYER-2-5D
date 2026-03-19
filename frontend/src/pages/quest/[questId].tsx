"use client";

import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { QuestDetailView } from "../../components/QuestDetailView";
import { sanitizeSelectableLayerId } from "../../components/questLayerGuards";
import { ScreenLayout } from "../../components/ScreenLayout";
import type { QuestDetailsResponse, ZoneDetails } from "../../game/types";
import { GHOST_FEATURE_FLAGS } from "../../layers/ghost/featureFlags";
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
    const query = buildQuery({
      wallet_address: wallet ?? undefined,
      layer_id: layerId
    });
    apiRequest<QuestDetailsResponse>(`/zones/quest/${questId}${query}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load quest.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [questId, wallet, layerId]);

  useEffect(() => {
    if (!data?.zone?.zoneId) return;
    let cancelled = false;
    apiRequest<ZoneDetails>(
      `/zones/${data.zone.zoneId}${buildQuery({
        wallet_address: wallet ?? undefined,
        layer_id: layerId
      })}`
    )
      .then((zd) => {
        if (!cancelled) setZoneDetails(zd);
      })
      .catch(() => {});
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
