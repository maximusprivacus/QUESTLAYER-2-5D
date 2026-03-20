"use client";

import clsx from "clsx";
import { useState } from "react";
import type { ConfirmationType } from "../game/types";
import type { QuestSummary, ReviewRecord, ZoneSummary } from "../game/types";
import { GhostQuestInlineSummary } from "../layers/ghost/components/GhostQuestInlineSummary";
import type { GhostAvatarRenderState, GhostQuestCompatibility } from "../layers/ghost/models";
import { StatChip } from "./StatChip";

const confirmationStyleCopy: Record<ConfirmationType, string> = {
  AUTO: "Quest resolves automatically once you are inside the live zone boundary.",
  QUESTION: "Answer a local prompt to prove you reached the right place.",
  SCAN_QR: "Enter the token printed on-site or in the demo overlay.",
  PHOTO: "Attach a quick proof shot while standing in the zone."
};

function formatUsd(value: number) {
  return `$${value.toFixed(2)}`;
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

type QuestDetailTab = "about" | "ratings" | "validation";

interface QuestDetailViewProps {
  quest: QuestSummary;
  zone: ZoneSummary;
  /** Traveler staked USD (when known); used for staker-gate zones */
  userStakedUsd?: number;
  reviews?: ReviewRecord[];
  onComplete?: () => void;
  isCompleting?: boolean;
  canComplete?: boolean;
  questionAnswer?: string;
  onQuestionAnswerChange?: (value: string) => void;
  scanToken?: string;
  onScanTokenChange?: (value: string) => void;
  photoReference?: string;
  onPhotoReferenceChange?: (value: string) => void;
  ghostCompatibility?: GhostQuestCompatibility | null;
  ghostAvatar?: GhostAvatarRenderState | null;
  ghostRarityScore?: number;
  className?: string;
}

export function QuestDetailView({
  quest,
  zone,
  userStakedUsd,
  reviews = [],
  onComplete,
  isCompleting = false,
  canComplete = true,
  questionAnswer = "",
  onQuestionAnswerChange,
  scanToken = "",
  onScanTokenChange,
  photoReference = "",
  onPhotoReferenceChange,
  ghostCompatibility = null,
  ghostAvatar = null,
  ghostRarityScore,
  className
}: QuestDetailViewProps) {
  const [activeTab, setActiveTab] = useState<QuestDetailTab>("about");

  const questReviews = reviews.filter((r) => r.questId === quest.questId);
  const minStake = zone.minStakeUsd ?? 0;
  const staked = userStakedUsd ?? 0;
  const stakeBlocked = minStake > 0 && staked < minStake;
  const rating =
    questReviews.length > 0
      ? questReviews.reduce((a, r) => a + r.rating, 0) / questReviews.length
      : null;

  const tabs: { id: QuestDetailTab; label: string }[] = [
    { id: "about", label: "About" },
    { id: "ratings", label: "Ratings" },
    { id: "validation", label: "Complete" }
  ];

  return (
    <article className={clsx("flex flex-col", className)}>
      <div className="relative h-32 w-full shrink-0 overflow-hidden bg-[color:var(--quest-panel-muted)] sm:h-36">
        {quest.imageUrl ? (
          <img
            src={quest.imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[color:var(--quest-muted)]">
            <span className="text-4xl font-semibold">Q</span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4">
          <h1 className="text-lg font-bold text-white sm:text-xl">{quest.title}</h1>
          <p className="mt-0.5 text-xs text-white/90">{zone.name}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-4 pt-2 sm:px-5">
        <div className="flex flex-wrap gap-1.5">
          {quest.runtimeAvailabilityState === "gated" ? (
            <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-medium text-rose-200">
              Gated
            </span>
          ) : null}
          {quest.runtimeProgressState === "cooldown_active" ? (
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
              Cooldown
            </span>
          ) : null}
          {quest.isRepeatable ? (
            <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-0.5 text-[10px] font-medium text-violet-200">
              Repeatable
            </span>
          ) : null}
          {quest.autoCompletableNow ? (
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
              Auto-ready
            </span>
          ) : null}
          {zone.sizeTier ? (
            <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--quest-text)]">
              Tier {zone.sizeTier}
            </span>
          ) : null}
          {zone.dropRatePct != null ? (
            <span className="rounded-full border border-teal-400/25 bg-teal-400/10 px-2 py-0.5 text-[10px] font-medium text-teal-200">
              Drop {zone.dropRatePct}%
            </span>
          ) : null}
          {zone.zoneKind === "event" ? (
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
              Event
            </span>
          ) : null}
          {zone.zoneKind === "staker_gate" ? (
            <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-0.5 text-[10px] font-medium text-violet-200">
              Staker
            </span>
          ) : null}
        </div>
        {stakeBlocked ? (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 px-3 py-2.5 text-sm text-amber-100">
            This zone requires at least {formatUsd(minStake)} staked to complete quests. You have{" "}
            {formatUsd(staked)} staked — open <strong>Stake</strong> in the dock to top up.
          </div>
        ) : null}
        <div className="flex gap-1 border-b border-[color:var(--quest-border)]/50">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition",
                activeTab === tab.id
                  ? "border-[color:var(--quest-accent)] text-[color:var(--quest-accent)]"
                  : "border-transparent text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "about" && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[color:var(--quest-muted)]">{quest.description}</p>
            <p className="text-xs text-[color:var(--quest-text)]">
              <span className="text-[color:var(--quest-muted)]">Creator · </span>
              {quest.creatorNickname ?? "Unknown"} · {formatTimestamp(quest.createdAt)}
            </p>
            {quest.placeSummary ? (
              <p className="text-xs text-[color:var(--quest-muted)]">
                Place · {quest.placeSummary.name}
                {quest.placeSummary.localityLabel ? ` · ${quest.placeSummary.localityLabel}` : ""}
              </p>
            ) : null}
            <div className="grid grid-cols-3 gap-3">
              <StatChip label="XP" value={quest.xpReward} accent="cyan" />
              <StatChip label="Confirm" value={quest.requiredConfirmation} accent="amber" />
              <StatChip
                label="Reward"
                value={
                  quest.questCategory === "money"
                    ? formatUsd(quest.resolvedRewardUsd)
                    : "—"
                }
                accent="teal"
              />
            </div>
            {ghostCompatibility ? (
              <GhostQuestInlineSummary
                compatibility={ghostCompatibility}
                avatar={ghostAvatar}
                rarityScore={ghostRarityScore}
              />
            ) : null}
            {quest.questCategory === "money" && (
              <p className="text-xs text-[color:var(--quest-muted)]">
                Money tiers: {formatUsd(quest.rewardUsdTier0)} / {formatUsd(quest.rewardUsdTier10)} /{" "}
                {formatUsd(quest.rewardUsdTier100)}
              </p>
            )}
          </div>
        )}

        {activeTab === "ratings" && (
          <div className="space-y-4">
            {rating != null && (
              <p className="text-sm font-semibold text-[color:var(--quest-text)]">
                {rating.toFixed(1)} ★ ({questReviews.length} review{questReviews.length !== 1 ? "s" : ""})
              </p>
            )}
            <div className="space-y-2">
              {questReviews.length === 0 ? (
                <p className="text-sm text-[color:var(--quest-muted)]">No reviews yet.</p>
              ) : (
                questReviews.slice(0, 10).map((review) => (
                  <div
                    key={review.reviewId}
                    className="border-b border-[color:var(--quest-border)]/40 py-2 last:border-0"
                  >
                    <span className="text-xs font-medium text-[color:var(--quest-text)]">
                      {review.rating} ★
                    </span>
                    {review.comment && (
                      <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                        {review.comment}
                      </p>
                    )}
                    {review.nickname && (
                      <p className="mt-0.5 text-[10px] text-[color:var(--quest-muted)]">
                        — {review.nickname}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "validation" && (
          <div className="space-y-4">
            <p className="text-sm text-[color:var(--quest-muted)]">
              {confirmationStyleCopy[quest.requiredConfirmation]}
            </p>
            {ghostCompatibility?.gateReason ? (
              <div className="rounded-2xl border border-[color:var(--quest-border)]/60 bg-[color:var(--quest-panel-muted)] px-3 py-2.5 text-sm text-[color:var(--quest-text)]">
                Ghost advisory: {ghostCompatibility.gateReason}
              </div>
            ) : null}
            {quest.gating?.isGated ? (
              <div className="rounded-2xl border border-amber-300/25 bg-amber-300/10 p-4 text-sm text-amber-100">
                {quest.gating.unlockHint ?? "This quest is currently gated for the active traveler context."}
              </div>
            ) : null}
            {!zone.isLive && (
              <div className="rounded-2xl border border-rose-300/35 bg-rose-300/10 p-4 text-sm text-rose-200">
                {zone.lifecycle === "scheduled"
                  ? "This quest is not yet active."
                  : "This zone has expired."}
              </div>
            )}
            {quest.runtimeProgressState === "cooldown_active" && quest.cooldownUntilAt ? (
              <div className="rounded-2xl border border-violet-300/25 bg-violet-300/10 p-4 text-sm text-violet-100">
                This repeatable quest is cooling down until {formatTimestamp(quest.cooldownUntilAt)}.
              </div>
            ) : null}
            {quest.requiredConfirmation === "QUESTION" && onQuestionAnswerChange && (
              <div className="space-y-2">
                <p className="text-sm text-[color:var(--quest-text)]">
                  {String(quest.validationPayload.prompt ?? "Answer the location prompt.")}
                </p>
                <input
                  value={questionAnswer}
                  onChange={(e) => onQuestionAnswerChange(e.target.value)}
                  placeholder="Your answer"
                  className="quest-input mt-2 w-full rounded-2xl px-3.5 py-3 text-sm"
                />
              </div>
            )}
            {quest.requiredConfirmation === "SCAN_QR" && onScanTokenChange && (
              <div className="space-y-2">
                <p className="text-sm text-[color:var(--quest-text)]">
                  Token: {String(quest.validationPayload.token ?? "—")}
                </p>
                <input
                  value={scanToken}
                  onChange={(e) => onScanTokenChange(e.target.value)}
                  placeholder="Paste token"
                  className="quest-input mt-2 w-full rounded-2xl px-3.5 py-3 text-sm"
                />
              </div>
            )}
            {quest.requiredConfirmation === "PHOTO" && onPhotoReferenceChange && (
              <label className="quest-input flex cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-3 text-sm text-[color:var(--quest-text)]">
                <span>{photoReference || "Choose photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => onPhotoReferenceChange(e.target.files?.[0]?.name ?? "")}
                  className="hidden"
                />
              </label>
            )}
            {onComplete && (
              <button
                type="button"
                onClick={onComplete}
                disabled={
                  isCompleting || !canComplete || !zone.isLive || quest.completedByUser || stakeBlocked
                }
                className="quest-primary w-full rounded-2xl py-3"
              >
                {quest.completedByUser
                  ? "Completed"
                  : isCompleting
                    ? "Completing…"
                    : "Complete quest"}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
