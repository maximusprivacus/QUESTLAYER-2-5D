"use client";

import clsx from "clsx";

import type {
  GhostAvatarRenderState,
  GhostQuestCompatibility
} from "../models";
import { AavegotchiSvgRenderer } from "../renderers/AavegotchiSvgRenderer";

interface GhostQuestInlineSummaryProps {
  compatibility?: GhostQuestCompatibility | null;
  avatar?: GhostAvatarRenderState | null;
  rarityScore?: number;
  compact?: boolean;
  className?: string;
}

function gateTone(status: GhostQuestCompatibility["gateStatus"]) {
  switch (status) {
    case "open":
      return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
    case "trait-blocked":
      return "border-amber-400/30 bg-amber-400/10 text-amber-100";
    case "loadout-blocked":
      return "border-violet-400/30 bg-violet-400/10 text-violet-100";
    case "bond-blocked":
      return "border-sky-400/30 bg-sky-400/10 text-sky-100";
    default:
      return "border-[color:var(--ghost-border)] bg-white/5 text-[color:var(--quest-muted)]";
  }
}

function kindLabel(kind: GhostQuestCompatibility["questKind"]) {
  switch (kind) {
    case "spectral-survey":
      return "Spectral survey";
    case "shrine-discovery":
      return "Shrine discovery";
    case "ritual-activation":
      return "Ritual activation";
    case "revisit-bond":
      return "Bond revisit";
    case "seasonal":
      return "Seasonal";
    case "lore-fragment":
      return "Lore fragment";
    default:
      return "Ghost route";
  }
}

export function GhostQuestInlineSummary({
  compatibility,
  avatar,
  rarityScore,
  compact = false,
  className
}: GhostQuestInlineSummaryProps) {
  if (!compatibility) {
    return null;
  }

  if (compact) {
    return (
      <div className={clsx("mt-2 flex flex-wrap items-center gap-1.5", className)}>
        {avatar ? (
          <AavegotchiSvgRenderer
            alt={compatibility.title}
            renderState={avatar}
            size="mini"
            rarityScore={rarityScore}
            className="mr-1"
          />
        ) : null}
        <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ghost-accent)]">
          {kindLabel(compatibility.questKind)}
        </span>
        <span
          className={clsx(
            "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em]",
            gateTone(compatibility.gateStatus)
          )}
        >
          {compatibility.gateStatus === "open" ? "ready" : "gated"}
        </span>
        <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[9px] text-[color:var(--quest-muted)]">
          {compatibility.recommendationLabel}
        </span>
      </div>
    );
  }

  return (
    <div
      className={clsx(
        "rounded-2xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/70 p-3",
        className
      )}
    >
      <div className="flex items-start gap-3">
        {avatar ? (
          <AavegotchiSvgRenderer
            alt={compatibility.title}
            renderState={avatar}
            size="card"
            rarityScore={rarityScore}
            className="shrink-0"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
              {kindLabel(compatibility.questKind)}
            </span>
            <span
              className={clsx(
                "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em]",
                gateTone(compatibility.gateStatus)
              )}
            >
              {compatibility.gateStatus === "open" ? "Open" : compatibility.gateStatus.replace("-", " ")}
            </span>
            {compatibility.seasonTag ? (
              <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] text-[color:var(--quest-muted)]">
                {compatibility.seasonTag}
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">
            {compatibility.recommendationLabel} · {compatibility.recommendationScore}%
          </p>
          {compatibility.gateReason ? (
            <p className="mt-1 text-sm text-[color:var(--quest-muted)]">{compatibility.gateReason}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {compatibility.traitHighlights.slice(0, 2).map((label) => (
              <span
                key={label}
                className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] text-[color:var(--quest-muted)]"
              >
                {label}
              </span>
            ))}
            {compatibility.matchedLoadoutTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2 py-0.5 text-[10px] text-[color:var(--ghost-accent)]"
              >
                {tag}
              </span>
            ))}
          </div>
          {compatibility.modifierHighlights.length ? (
            <p className="mt-2 text-[11px] text-[color:var(--quest-muted)]">
              {compatibility.modifierHighlights.slice(0, 2).join(" · ")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
