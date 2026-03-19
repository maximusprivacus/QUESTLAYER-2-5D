"use client";

import clsx from "clsx";

import type {
  GhostIdentity,
  GhostMapPoi,
  GhostQuestCompatibility,
  GhostRitualInteractionState
} from "../models";
import { AavegotchiSvgRenderer } from "../renderers/AavegotchiSvgRenderer";

interface GhostPoiSheetProps {
  poi: GhostMapPoi;
  identity: GhostIdentity | null;
  ritualInteraction?: GhostRitualInteractionState | null;
  questCompatibilities: GhostQuestCompatibility[];
  onClose: () => void;
  onCheckIn?: () => void;
}

function kindLabel(kind: GhostMapPoi["kind"]) {
  switch (kind) {
    case "ghost":
      return "Ghost marker";
    case "ritual":
      return "Ritual node";
    case "seasonal":
      return "Season signal";
    case "hidden":
      return "Hidden signal";
    case "lore":
      return "Lore ping";
    default:
      return "Ghost POI";
  }
}

export function GhostPoiSheet({
  poi,
  identity,
  ritualInteraction,
  questCompatibilities,
  onClose,
  onCheckIn
}: GhostPoiSheetProps) {
  const relatedQuests = questCompatibilities.filter((entry) =>
    poi.questIds.includes(entry.questId)
  );

  return (
    <div className="pointer-events-auto fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-[58] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2">
      <section className="rounded-3xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/95 p-4 shadow-2xl backdrop-blur-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ghost-accent)]">
              {kindLabel(poi.kind)}
            </p>
            <h3 className="mt-1 text-base font-semibold text-[color:var(--quest-text)]">{poi.label}</h3>
            <p className="mt-1 text-sm text-[color:var(--quest-muted)]">{poi.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)]"
            aria-label="Close ghost point"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex items-start gap-3">
          {poi.imageUrl && identity ? (
            <AavegotchiSvgRenderer
              alt={identity.displayName}
              renderState={identity.avatar}
              size="card"
              rarityScore={identity.traits.modifiedRarityScore}
              className="shrink-0"
            />
          ) : (
            <div
              className="h-20 w-20 shrink-0 rounded-2xl border border-[color:var(--ghost-border)]"
              style={{ background: `radial-gradient(circle at top, ${poi.accentHex}, rgba(10,10,10,0.25))` }}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                {poi.stateLabel}
              </span>
              <span
                className={clsx(
                  "rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]",
                  poi.hidden
                    ? "border-slate-400/30 bg-slate-400/10 text-slate-200"
                    : "border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 text-[color:var(--ghost-accent)]"
                )}
              >
                {poi.hidden ? "Hidden" : "Discovered"}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-[color:var(--quest-muted)]">{poi.sourceLabel}</p>
            {ritualInteraction ? (
              <p className="mt-2 text-sm text-[color:var(--quest-text)]/90">{ritualInteraction.message}</p>
            ) : null}
          </div>
        </div>

        {relatedQuests.length ? (
          <div className="mt-4 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
              Related ghost quests
            </p>
            {relatedQuests.slice(0, 2).map((quest) => (
              <div
                key={quest.questId}
                className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 px-3 py-2.5"
              >
                <p className="text-sm font-semibold text-[color:var(--quest-text)]">{quest.title}</p>
                <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">
                  {quest.recommendationLabel}
                  {quest.gateReason ? ` · ${quest.gateReason}` : ""}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {poi.kind === "ritual" && onCheckIn ? (
          <button
            type="button"
            onClick={onCheckIn}
            disabled={!ritualInteraction?.canCheckIn}
            className="mt-4 w-full rounded-2xl border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/12 px-4 py-3 text-sm font-semibold text-[color:var(--ghost-accent)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {ritualInteraction?.canCheckIn ? "Check in at ritual" : ritualInteraction?.label ?? "Ritual locked"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
