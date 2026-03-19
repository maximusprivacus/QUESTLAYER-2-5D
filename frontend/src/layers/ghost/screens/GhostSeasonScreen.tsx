"use client";

import type { GhostEvent, GhostResource, GhostSeasonProgress } from "../models";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostSeasonScreenProps {
  season: GhostResource<GhostSeasonProgress>;
  events: GhostResource<GhostEvent[]>;
}

export function GhostSeasonScreen({ season, events }: GhostSeasonScreenProps) {
  return (
    <GhostScreenScaffold
      title="Season / Progress"
      subtitle="Season milestone scaffold with room for future AGC and Aavegotchi progression sync."
      routeKey="ghost/season"
      status={season.status}
      mode={season.mode}
      disabledMessage="Ghost seasons are disabled by feature flag."
      emptyMessage="No season progress has been registered yet."
      errorMessage={season.message}
    >
      {season.data ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[color:var(--quest-text)]">{season.data.label}</p>
                <p className="mt-1 text-sm text-[color:var(--quest-muted)]">
                  {season.data.chapter} · {season.data.completedMilestones}/{season.data.totalMilestones} milestones
                </p>
              </div>
              <span className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2.5 py-1 text-[11px] font-semibold text-[color:var(--ghost-accent)]">
                {season.data.progressPercent}%
              </span>
            </div>
            <div className="mt-3 h-2 rounded-full bg-black/20">
              <div
                className="h-2 rounded-full bg-[color:var(--ghost-accent)]"
                style={{ width: `${season.data.progressPercent}%` }}
              />
            </div>
            <p className="mt-3 text-sm text-[color:var(--quest-muted)]">
              Next milestone: {season.data.nextMilestoneLabel}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                  {season.data.xpLabel ?? "Season XP"}
                </p>
                <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">
                  {season.data.xpValue ?? 0}
                  {season.data.xpGoal ? ` / ${season.data.xpGoal}` : ""}
                </p>
              </div>
              <div className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Bond progress</p>
                <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">
                  {season.data.bondProgressPercent ?? 0}%
                </p>
              </div>
              <div className="rounded-xl border border-[color:var(--ghost-border)] bg-black/10 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Leaderboard</p>
                <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">
                  {season.data.leaderboardScore ?? 0}
                </p>
              </div>
            </div>
            {(season.data.badges ?? []).length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(season.data.badges ?? []).map((badge) => (
                  <span
                    key={badge}
                    className="rounded-full border border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 px-2 py-0.5 text-[10px] text-[color:var(--ghost-accent)]"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            {(events.data ?? []).map((event) => (
              <div
                key={event.eventId}
                className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 px-3 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-[color:var(--quest-text)]">{event.label}</p>
                  <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                    {event.state}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6 text-[color:var(--quest-muted)]">{event.description}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
