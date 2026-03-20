"use client";

import clsx from "clsx";

import type { EncounterDetails } from "../game/types";

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function formatMeters(value: number | null) {
  if (value == null || !Number.isFinite(value)) {
    return "Distance n/a";
  }
  return value >= 1000 ? `${(value / 1000).toFixed(1)} km` : `${Math.round(value)} m`;
}

interface EncounterDetailViewProps {
  encounter: EncounterDetails;
  answer: string;
  onAnswerChange: (value: string) => void;
  onEngage?: () => void;
  onResolve?: () => void;
  isBusy?: boolean;
  canEngage?: boolean;
  canResolve?: boolean;
}

export function EncounterDetailView({
  encounter,
  answer,
  onAnswerChange,
  onEngage,
  onResolve,
  isBusy = false,
  canEngage = false,
  canResolve = false
}: EncounterDetailViewProps) {
  return (
    <article className="flex flex-col gap-3 px-4 pb-6 pt-3 sm:px-5">
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--quest-text)]">
          {encounter.encounterKind}
        </span>
        {encounter.difficultyLabel ? (
          <span className="rounded-full border border-cyan/25 bg-cyan/10 px-2 py-0.5 text-[10px] font-medium text-cyan">
            {encounter.difficultyLabel}
          </span>
        ) : null}
        {encounter.engageable ? (
          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
            Engageable
          </span>
        ) : null}
        {encounter.availabilityState === "gated" ? (
          <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-medium text-rose-200">
            Gated
          </span>
        ) : null}
        {encounter.cooldownUntilAt ? (
          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
            Cooldown
          </span>
        ) : null}
      </div>

      <div>
        <h2 className="text-lg font-semibold text-[color:var(--quest-text)]">Encounter</h2>
        <p className="mt-1 text-sm text-[color:var(--quest-muted)]">
          {encounter.visibilityState} · {formatMeters(encounter.distanceMeters)}
          {encounter.expiresAt ? ` · Expires ${formatTimestamp(encounter.expiresAt)}` : ""}
        </p>
      </div>

      {encounter.gating.isGated ? (
        <div className="rounded-2xl border border-amber-300/25 bg-amber-300/10 p-4 text-sm text-amber-100">
          {encounter.gating.unlockHint ?? "This encounter is currently gated for the active traveler context."}
        </div>
      ) : null}

      {encounter.latestOutcome ? (
        <div
          className={clsx(
            "rounded-2xl border p-4 text-sm",
            encounter.latestOutcome.outcome === "success"
              ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-100"
              : "border-rose-300/25 bg-rose-300/10 text-rose-100"
          )}
        >
          Outcome: {encounter.latestOutcome.outcome} · {formatTimestamp(encounter.latestOutcome.resolvedAt)}
          {encounter.latestOutcome.cooldownUntilAt
            ? ` · Cooldown until ${formatTimestamp(encounter.latestOutcome.cooldownUntilAt)}`
            : ""}
        </div>
      ) : null}

      {encounter.activePrompt ? (
        <div className="space-y-2 rounded-2xl border border-[color:var(--quest-border)]/60 bg-[color:var(--quest-panel-muted)] px-3 py-3">
          <p className="text-sm text-[color:var(--quest-text)]">{encounter.activePrompt.promptText}</p>
          {encounter.activePrompt.hintText ? (
            <p className="text-xs text-[color:var(--quest-muted)]">Hint: {encounter.activePrompt.hintText}</p>
          ) : null}
          <input
            value={answer}
            onChange={(event) => onAnswerChange(event.target.value)}
            placeholder="Your answer"
            className="quest-input mt-1 w-full rounded-2xl px-3.5 py-3 text-sm"
          />
        </div>
      ) : null}

      {encounter.cooldownUntilAt && !encounter.activePrompt ? (
        <div className="rounded-2xl border border-violet-300/25 bg-violet-300/10 p-4 text-sm text-violet-100">
          This encounter is cooling down until {formatTimestamp(encounter.cooldownUntilAt)}.
        </div>
      ) : null}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onEngage}
          disabled={!onEngage || !canEngage || isBusy}
          className="quest-secondary flex-1 rounded-2xl py-3 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy && canEngage ? "Engaging…" : "Engage"}
        </button>
        <button
          type="button"
          onClick={onResolve}
          disabled={!onResolve || !canResolve || isBusy}
          className="quest-primary flex-1 rounded-2xl py-3 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy && canResolve ? "Resolving…" : "Resolve"}
        </button>
      </div>
    </article>
  );
}
