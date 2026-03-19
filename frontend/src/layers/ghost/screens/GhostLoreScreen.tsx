"use client";

import type { GhostLoreFragment, GhostResource } from "../models";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostLoreScreenProps {
  lore: GhostResource<GhostLoreFragment[]>;
}

export function GhostLoreScreen({ lore }: GhostLoreScreenProps) {
  return (
    <GhostScreenScaffold
      title="Lore / Codex"
      subtitle="Codex shell for official lore, migration notes, and future unlock rules."
      routeKey="ghost/lore"
      status={lore.status}
      mode={lore.mode}
      disabledMessage="Ghost lore is disabled by feature flag."
      emptyMessage="No lore fragments are available yet."
      errorMessage={lore.message}
    >
      {lore.data ? (
        <div className="space-y-3">
          {lore.data.map((fragment) => (
            <article
              key={fragment.fragmentId}
              className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 px-3 py-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-[color:var(--quest-text)]">{fragment.title}</h4>
                <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                  {fragment.chapter}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] ${
                    fragment.unlocked
                      ? "bg-[color:var(--ghost-accent)]/10 text-[color:var(--ghost-accent)]"
                      : "bg-white/5 text-[color:var(--quest-muted)]"
                  }`}
                >
                  {fragment.unlocked ? "unlocked" : "locked"}
                </span>
              </div>
              <p className="mt-2 text-sm leading-6 text-[color:var(--quest-muted)]">{fragment.excerpt}</p>
            </article>
          ))}
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
