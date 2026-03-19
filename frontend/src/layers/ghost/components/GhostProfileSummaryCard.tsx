"use client";

import type {
  GhostBondState,
  GhostIdentity,
  GhostProfileSummary,
  GhostSeasonProgress
} from "../models";
import { AavegotchiSvgRenderer } from "../renderers/AavegotchiSvgRenderer";

interface GhostProfileSummaryCardProps {
  identity: GhostIdentity | null;
  profileSummary: GhostProfileSummary | null;
  bond: GhostBondState | null;
  season: GhostSeasonProgress | null;
}

export function GhostProfileSummaryCard({
  identity,
  profileSummary,
  bond,
  season
}: GhostProfileSummaryCardProps) {
  if (!identity || !profileSummary) {
    return null;
  }

  return (
    <section className="mt-3 rounded-2xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/85 p-4 shadow-[0_18px_48px_rgba(32,16,56,0.18)]">
      <div className="flex items-start gap-3">
        <AavegotchiSvgRenderer
          alt={identity.displayName}
          renderState={identity.avatar}
          size="card"
          rarityScore={identity.traits.modifiedRarityScore}
          className="shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ghost-accent)]">
            Ghost profile
          </p>
          <h3 className="mt-1 text-base font-semibold text-[color:var(--quest-text)]">
            {profileSummary.title}
          </h3>
          <p className="mt-1 text-sm text-[color:var(--quest-muted)]">
            {profileSummary.bondLabel}
            {profileSummary.seasonLabel ? ` · ${profileSummary.seasonLabel}` : ""}
          </p>
          <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">
            {profileSummary.nextCheckInLabel ?? "Check-in ready"}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Kinship</p>
          <p className="mt-2 text-lg font-bold text-[color:var(--quest-text)]">{bond?.kinship ?? identity.bond.kinship}</p>
        </div>
        <div className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Season XP</p>
          <p className="mt-2 text-lg font-bold text-[color:var(--quest-text)]">{season?.xpValue ?? 0}</p>
        </div>
        <div className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Ready quests</p>
          <p className="mt-2 text-lg font-bold text-[color:var(--quest-text)]">{profileSummary.recommendedQuestIds.length}</p>
        </div>
      </div>

      {profileSummary.badges.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {profileSummary.badges.map((badge) => (
            <span
              key={badge}
              className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]"
            >
              {badge}
            </span>
          ))}
        </div>
      ) : null}

      {profileSummary.topModifiers.length ? (
        <div className="mt-3 rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
            Active modifiers
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {profileSummary.topModifiers.map((modifier) => (
              <span
                key={modifier}
                className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] text-[color:var(--quest-muted)]"
              >
                {modifier}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
