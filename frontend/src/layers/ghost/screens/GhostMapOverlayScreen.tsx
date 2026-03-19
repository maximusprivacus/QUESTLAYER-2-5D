"use client";

import type { GhostOverlayPreferences, GhostResource, GhostZone } from "../models";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostMapOverlayScreenProps {
  overlayPreferences: GhostResource<GhostOverlayPreferences>;
  ghostZones: GhostResource<GhostZone[]>;
  onOverlayPreferencesChange: (next: GhostOverlayPreferences) => void;
}

export function GhostMapOverlayScreen({
  overlayPreferences,
  ghostZones,
  onOverlayPreferencesChange
}: GhostMapOverlayScreenProps) {
  const prefs = overlayPreferences.data;

  return (
    <GhostScreenScaffold
      title="Ghost Map Overlay Panel"
      subtitle="Registration-only map shell. No hot-path map rewrites have been applied yet."
      routeKey="ghost/overlay"
      status={overlayPreferences.status}
      mode={overlayPreferences.mode}
      disabledMessage="Ghost map overlays are intentionally disabled until the base scaffolding is stable."
      emptyMessage="No ghost overlay preferences or zones are registered yet."
      errorMessage={overlayPreferences.message ?? ghostZones.message}
    >
      {prefs ? (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ["showGhostMarkers", "Ghost markers"],
              ["showHauntedZones", "Haunted zones"],
              ["showRitualNodes", "Ritual nodes"],
              ["showSeasonSignals", "Season signals"],
              ["showLorePings", "Lore pings"],
              ["showHiddenSignals", "Hidden signals"]
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  onOverlayPreferencesChange({
                    ...prefs,
                    [key]: !prefs[key as keyof GhostOverlayPreferences]
                  } as GhostOverlayPreferences)
                }
                className="flex items-center justify-between rounded-xl border border-[color:var(--ghost-border)] bg-white/5 px-3 py-3 text-left"
              >
                <span className="text-sm text-[color:var(--quest-text)]">{label}</span>
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                  {prefs[key as keyof GhostOverlayPreferences] ? "on" : "off"}
                </span>
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-dashed border-[color:var(--ghost-border)] p-3 text-sm leading-6 text-[color:var(--quest-muted)]">
            Registered ghost zones: {ghostZones.data?.length ?? 0}. These preferences currently only update ghostlayer
            state and additive MapLibre sources. They still avoid `ZoneThreeLayer` and base hot-path rewrites.
          </div>
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
