"use client";

import type { GhostIdentity, GhostQuestMetadata, GhostResource } from "../models";
import { buildAavegotchiMarkerRenderModel } from "../renderers/AavegotchiMarkerRenderer";
import { AavegotchiSvgRenderer } from "../renderers/AavegotchiSvgRenderer";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostQuestIndexScreenProps {
  quests: GhostResource<GhostQuestMetadata[]>;
  identity: GhostResource<GhostIdentity>;
}

export function GhostQuestIndexScreen({ quests, identity }: GhostQuestIndexScreenProps) {
  const marker =
    identity.data != null
      ? buildAavegotchiMarkerRenderModel({
          avatar: identity.data.avatar,
          label: identity.data.displayName,
          rarityScore: identity.data.traits.modifiedRarityScore
        })
      : null;

  return (
    <GhostScreenScaffold
      title="Ghost Quest Index"
      subtitle="Per-quest ghost metadata shell without touching the core quest pipeline."
      routeKey="ghost/quests"
      status={quests.status}
      mode={quests.mode}
      disabledMessage="Ghost quest metadata is disabled by feature flag."
      emptyMessage="No ghost quest metadata has been registered yet."
      errorMessage={quests.message}
    >
      {quests.data ? (
        <div className="space-y-3">
          {quests.data.map((quest) => (
            <article
              key={quest.questId}
              className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 px-3 py-3"
            >
              <div className="flex items-start gap-3">
                {marker ? (
                  <AavegotchiSvgRenderer
                    alt={marker.label}
                    renderState={identity.data?.avatar}
                    size="mini"
                    rarityScore={identity.data?.traits.modifiedRarityScore}
                    className="shrink-0"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-[color:var(--quest-text)]">{quest.label}</h4>
                    {quest.questKind ? (
                      <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                        {quest.questKind.replace(/-/g, " ")}
                      </span>
                    ) : null}
                    {quest.seasonTag ? (
                      <span className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                        {quest.seasonTag}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm text-[color:var(--quest-muted)]">
                    Rank: {quest.ghostRankRequirement ?? "Any"} · Ritual: {quest.ritualAffinity ?? "None"}
                  </p>
                  {quest.recommendationLabel ? (
                    <p className="mt-1 text-sm text-[color:var(--quest-text)]/85">{quest.recommendationLabel}</p>
                  ) : null}
                  <p className="mt-1 text-sm text-[color:var(--quest-text)]/85">
                    {quest.bondImpactLabel ?? "No bond modifier registered yet."}
                  </p>
                  {quest.requiredLoadoutTags?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {quest.requiredLoadoutTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] text-[color:var(--quest-muted)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
              {quest.modifiers.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {quest.modifiers.map((modifier) => (
                    <span
                      key={modifier.modifierId}
                      className="rounded-full border border-[color:var(--ghost-border)] px-2.5 py-1 text-[11px] text-[color:var(--quest-muted)]"
                    >
                      {modifier.label}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
