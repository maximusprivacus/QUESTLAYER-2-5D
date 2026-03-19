"use client";

import type { GhostBondState, GhostEvent, GhostResource, RitualNode } from "../models";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostRitualScreenProps {
  bond: GhostResource<GhostBondState>;
  ritualNodes: GhostResource<RitualNode[]>;
  events: GhostResource<GhostEvent[]>;
}

export function GhostRitualScreen({
  bond,
  ritualNodes,
  events
}: GhostRitualScreenProps) {
  const status = bond.status === "ready" ? ritualNodes.status : bond.status;

  return (
    <GhostScreenScaffold
      title="Ritual / Check-in"
      subtitle="Check-in, streak, and ritual-node scaffolding for future location rituals."
      routeKey="ghost/rituals"
      status={status}
      mode={bond.mode}
      disabledMessage="Ritual flows are disabled by feature flag."
      emptyMessage="No ritual nodes or bond state are available yet."
      errorMessage={bond.message ?? ritualNodes.message}
    >
      {bond.data && ritualNodes.data ? (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Bond</p>
              <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{bond.data.label}</p>
            </div>
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Streak</p>
              <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{bond.data.streakDays} days</p>
            </div>
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Trust</p>
              <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{bond.data.trustScore}/100</p>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Next check-in</p>
              <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">
                {bond.data.nextCheckInAt ? new Date(bond.data.nextCheckInAt).toLocaleString() : "ready"}
              </p>
            </div>
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Charges</p>
              <p className="mt-2 text-sm font-semibold text-[color:var(--quest-text)]">{bond.data.ritualChargeCount ?? 0}</p>
            </div>
          </div>

          <div className="space-y-2">
            {ritualNodes.data.map((node) => (
              <div
                key={node.nodeId}
                className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 px-3 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-[color:var(--quest-text)]">{node.label}</p>
                  <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                    {node.state}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6 text-[color:var(--quest-muted)]">{node.description}</p>
                {node.rewardLabel ? (
                  <p className="mt-2 text-[11px] text-[color:var(--quest-text)]/85">{node.rewardLabel}</p>
                ) : null}
                {node.cooldownEndsAt ? (
                  <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">
                    Cooldown until {new Date(node.cooldownEndsAt).toLocaleTimeString()}
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          {events.data?.length ? (
            <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Related events</p>
              <ul className="mt-3 space-y-2">
                {events.data.slice(0, 2).map((event) => (
                  <li key={event.eventId} className="text-sm text-[color:var(--quest-text)]">
                    {event.label} <span className="text-[color:var(--quest-muted)]">({event.state})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
