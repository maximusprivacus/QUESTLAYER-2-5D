"use client";

import clsx from "clsx";

import { isGhostScreenEnabled } from "./screenRegistry";
import type { GhostLayerState } from "./useGhostLayerState";
import { useGhostLayerState } from "./useGhostLayerState";
import { GhostHomeScreen } from "./screens/GhostHomeScreen";
import { GhostLoreScreen } from "./screens/GhostLoreScreen";
import { GhostMapOverlayScreen } from "./screens/GhostMapOverlayScreen";
import { GhostProfileScreen } from "./screens/GhostProfileScreen";
import { GhostQuestIndexScreen } from "./screens/GhostQuestIndexScreen";
import { GhostRitualScreen } from "./screens/GhostRitualScreen";
import { GhostSeasonScreen } from "./screens/GhostSeasonScreen";
import { GhostWardrobeScreen } from "./screens/GhostWardrobeScreen";

interface GhostLayerHubProps {
  activeLayerId: string;
  walletAddress?: string | null;
  nickname?: string | null;
  state?: GhostLayerState;
}

export function GhostLayerHub({
  activeLayerId,
  walletAddress,
  nickname,
  state: providedState
}: GhostLayerHubProps) {
  const state = providedState ?? useGhostLayerState({
    activeLayerId,
    walletAddress,
    nickname
  });

  function renderActiveScreen() {
    switch (state.activeScreenId) {
      case "profile":
        return <GhostProfileScreen identity={state.identity} />;
      case "wardrobe":
        return <GhostWardrobeScreen loadout={state.loadout} items={state.items} />;
      case "quests":
        return <GhostQuestIndexScreen quests={state.quests} identity={state.identity} />;
      case "rituals":
        return <GhostRitualScreen bond={state.bond} ritualNodes={state.ritualNodes} events={state.events} />;
      case "overlay":
        return (
          <GhostMapOverlayScreen
            overlayPreferences={state.overlayPreferences}
            ghostZones={state.ghostZones}
            onOverlayPreferencesChange={state.setOverlayPreferences}
          />
        );
      case "season":
        return <GhostSeasonScreen season={state.season} events={state.events} />;
      case "lore":
        return <GhostLoreScreen lore={state.lore} />;
      case "home":
      default:
        return (
          <GhostHomeScreen
            providerLabel={state.providerLabel}
            flags={state.flags}
            sources={state.sources}
            contracts={state.contracts}
            quests={state.quests}
            events={state.events}
          />
        );
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)] p-4 shadow-[0_18px_48px_rgba(32,16,56,0.22)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ghost-accent)]">
            Ghostlayer
          </p>
          <h3 className="mt-1 text-base font-semibold text-[color:var(--quest-text)]">
            Safe foundation scaffold
          </h3>
          <p className="mt-1 text-sm leading-6 text-[color:var(--quest-muted)]">
            Registry-driven screen shells with mock state flows and official-source-backed Aavegotchi render adapters.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-[10px] font-semibold uppercase tracking-[0.16em]">
          <span
            className={clsx(
              "rounded-full border px-2.5 py-1",
              state.isGhostLayerActive
                ? "border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 text-[color:var(--ghost-accent)]"
                : "border-[color:var(--ghost-border)] text-[color:var(--quest-muted)]"
            )}
          >
            {state.isGhostLayerActive ? "ghost active" : "standby"}
          </span>
          <span className="rounded-full border border-[color:var(--ghost-border)] bg-white/5 px-2.5 py-1 text-[color:var(--quest-text)]/80">
            {state.providerLabel}
          </span>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {state.screenRegistry.map((screen) => {
          const enabled = isGhostScreenEnabled(screen.screenId, state.flags);
          const selected = screen.screenId === state.activeScreenId;

          return (
            <button
              key={screen.screenId}
              type="button"
              onClick={() => {
                if (!enabled) {
                  return;
                }
                state.setActiveScreenId(screen.screenId);
              }}
              disabled={!enabled}
              className={clsx(
                "min-h-[42px] shrink-0 rounded-full border px-3 py-2 text-left text-sm transition",
                selected
                  ? "border-[color:var(--ghost-accent)] bg-[color:var(--ghost-accent)]/12 text-[color:var(--ghost-accent)]"
                  : enabled
                    ? "border-[color:var(--ghost-border)] bg-white/5 text-[color:var(--quest-text)]"
                    : "cursor-not-allowed border-dashed border-[color:var(--ghost-border)] text-[color:var(--quest-muted)]"
              )}
              title={screen.description}
            >
              {screen.shortLabel}
            </button>
          );
        })}
      </div>

      {renderActiveScreen()}
    </div>
  );
}
