"use client";

import type { GhostIdentity, GhostResource } from "../models";
import { buildAavegotchiMarkerRenderModel } from "../renderers/AavegotchiMarkerRenderer";
import { getGhostRarityTier } from "../renderers/aavegotchiSvgUtils";
import { AavegotchiSvgRenderer } from "../renderers/AavegotchiSvgRenderer";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostProfileScreenProps {
  identity: GhostResource<GhostIdentity>;
}

export function GhostProfileScreen({ identity }: GhostProfileScreenProps) {
  const ghost = identity.data;
  const markerModel =
    ghost != null
      ? buildAavegotchiMarkerRenderModel({
          avatar: ghost.avatar,
          label: ghost.displayName,
          rarityScore: ghost.traits.modifiedRarityScore
        })
      : null;
  const rarityTier =
    ghost != null ? getGhostRarityTier(ghost.traits.modifiedRarityScore) : null;

  return (
    <GhostScreenScaffold
      title="Ghost Profile"
      subtitle="Source-aware identity, rarity, bond, and avatar render scaffold."
      routeKey="ghost/profile"
      status={identity.status}
      mode={identity.mode}
      disabledMessage="Ghost profile only activates when the ghost layer is selected."
      emptyMessage="No ghost identity has been bound to this traveler yet."
      errorMessage={identity.message}
    >
      {ghost ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="flex shrink-0 items-center justify-center rounded-2xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
              <AavegotchiSvgRenderer
                alt={ghost.displayName}
                label={ghost.displayName}
                renderState={ghost.avatar}
                size="detail"
                rarityScore={ghost.traits.modifiedRarityScore}
                showMeta
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg font-semibold text-[color:var(--quest-text)]">{ghost.displayName}</h4>
                <span className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                  token {ghost.tokenId ?? "preview"}
                </span>
              </div>
              <p className="mt-1 text-sm text-[color:var(--quest-muted)]">
                {ghost.rank.label} · Haunt {ghost.hauntId ?? "?"} · {ghost.sourceLabel}
              </p>
              {ghost.title ? (
                <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                  {ghost.title}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="rounded-full border border-[color:var(--ghost-border)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                  {rarityTier} rarity frame
                </span>
                <span className="rounded-full border border-[color:var(--ghost-border)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-text)]/80">
                  {markerModel?.readyForMap ? "marker hook ready" : "marker hook pending"}
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-[color:var(--quest-text)]/90">
                Bond: {ghost.bond.label} · Kinship {ghost.bond.kinship} · Trust {ghost.bond.trustScore}
              </p>
              <p className="mt-1 text-sm text-[color:var(--quest-muted)]">
                Next check-in: {ghost.bond.nextCheckInAt ? new Date(ghost.bond.nextCheckInAt).toLocaleTimeString() : "ready"}
              </p>
              <p className="mt-2 font-mono text-[11px] text-[color:var(--quest-muted)]">
                {ghost.walletAddress.slice(0, 10)}…{ghost.walletAddress.slice(-6)}
              </p>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">BRS</p>
              <p className="mt-2 text-lg font-bold text-[color:var(--quest-text)]">{ghost.traits.modifiedRarityScore}</p>
            </div>
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Level</p>
              <p className="mt-2 text-lg font-bold text-[color:var(--quest-text)]">{ghost.traits.level}</p>
            </div>
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">XP</p>
              <p className="mt-2 text-lg font-bold text-[color:var(--quest-text)]">{ghost.traits.experience}</p>
            </div>
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Renderer</p>
              <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{ghost.avatar.renderer}</p>
              <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">{ghost.avatar.sourceLabel}</p>
            </div>
          </div>

          {(ghost.badges?.length || ghost.activeModifierSummary?.length || ghost.loadout.setTags?.length) ? (
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Badges</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(ghost.badges ?? []).map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2 py-0.5 text-[10px] text-[color:var(--ghost-accent)]"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Loadout tags</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(ghost.loadout.setTags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] text-[color:var(--quest-muted)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Modifiers</p>
                <ul className="mt-2 space-y-1">
                  {(ghost.activeModifierSummary ?? []).slice(0, 3).map((modifier) => (
                    <li key={modifier} className="text-[11px] text-[color:var(--quest-muted)]">
                      {modifier}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
