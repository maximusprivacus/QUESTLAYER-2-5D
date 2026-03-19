"use client";

import type { GhostFeatureFlags } from "../featureFlags";
import type { GhostResource } from "../models";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostHomeScreenProps {
  providerLabel: string;
  flags: GhostFeatureFlags;
  sources: GhostResource<unknown[]>;
  contracts: GhostResource<unknown[]>;
  quests: GhostResource<unknown[]>;
  events: GhostResource<unknown[]>;
}

export function GhostHomeScreen({
  providerLabel,
  flags,
  sources,
  contracts,
  quests,
  events
}: GhostHomeScreenProps) {
  return (
    <GhostScreenScaffold
      title="Ghost Home"
      subtitle="Safe overview of the registered ghostlayer surface before live Aavegotchi wiring."
      routeKey="ghost/home"
      status={sources.status}
      mode={sources.mode}
      disabledMessage="Ghostlayer is currently disabled. Enable the ghost layer and select it from World Layer to activate this shell."
      emptyMessage="No canonical sources have been registered yet."
    >
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Provider</p>
            <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{providerLabel}</p>
          </div>
          <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Sources</p>
            <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{sources.data?.length ?? 0} registered</p>
          </div>
          <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Contracts</p>
            <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{contracts.data?.length ?? 0} mapped</p>
          </div>
          <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Mock Content</p>
            <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">
              {quests.data?.length ?? 0} quests / {events.data?.length ?? 0} events
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Feature flags</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(flags).map(([key, enabled]) => (
              <span
                key={key}
                className={`rounded-full border px-2.5 py-1 text-[11px] ${
                  enabled
                    ? "border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 text-[color:var(--ghost-accent)]"
                    : "border-[color:var(--ghost-border)] text-[color:var(--quest-muted)]"
                }`}
              >
                {key}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-[color:var(--ghost-border)] p-3 text-sm leading-6 text-[color:var(--quest-muted)]">
          Ghost state is still mock-backed, but avatar and wearable rendering now prefer official Base Diamond SVG reads.
          Subgraph-backed ownership, wallet verification, and map overlays remain delayed until the screen-level path proves
          stable.
        </div>
      </div>
    </GhostScreenScaffold>
  );
}
