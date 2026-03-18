"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";
import type { QuestSummary, ZoneSummary } from "../game/types";

function formatMeters(value?: number) {
  if (value === undefined) return "—";
  return value > 1000 ? `${(value / 1000).toFixed(1)} km` : `${Math.round(value)} m`;
}

function formatUsd(value: number) {
  return `$${value.toFixed(2)}`;
}

export type QuestFeedFilterCategory = "all" | "standard" | "money";
export type QuestFeedSort = "distance" | "xp" | "newest";

interface QuestWithZone {
  quest: QuestSummary;
  zone: ZoneSummary | undefined;
  distanceMeters: number | undefined;
}

interface QuestFeedProps {
  quests: QuestSummary[];
  zones: ZoneSummary[];
  onSelectQuest: (quest: QuestSummary) => void;
  className?: string;
}

export function QuestFeed({ quests, zones, onSelectQuest, className }: QuestFeedProps) {
  const [category, setCategory] = useState<QuestFeedFilterCategory>("all");
  const [sort, setSort] = useState<QuestFeedSort>("distance");

  const zoneById = useMemo(() => new Map(zones.map((z) => [z.zoneId, z])), [zones]);

  const withZone: QuestWithZone[] = useMemo(
    () =>
      quests.map((quest) => {
        const zone = zoneById.get(quest.zoneId);
        return {
          quest,
          zone,
          distanceMeters: zone?.distanceMeters
        };
      }),
    [quests, zoneById]
  );

  const filtered = useMemo(() => {
    if (category === "all") return withZone;
    return withZone.filter(({ quest }) => quest.questCategory === category);
  }, [withZone, category]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    if (sort === "distance") {
      list.sort((a, b) => (a.distanceMeters ?? 1e9) - (b.distanceMeters ?? 1e9));
    } else if (sort === "xp") {
      list.sort((a, b) => b.quest.xpReward - a.quest.xpReward);
    } else {
      list.sort(
        (a, b) => new Date(b.quest.createdAt).getTime() - new Date(a.quest.createdAt).getTime()
      );
    }
    return list;
  }, [filtered, sort]);

  return (
    <div className={clsx("flex flex-col", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b border-[color:var(--quest-border)] pb-3">
        <span className="text-[10px] font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
          Category
        </span>
        {(["all", "standard", "money"] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={clsx(
              "rounded-xl px-3 py-1.5 text-xs font-medium transition",
              category === c
                ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
            )}
          >
            {c === "all" ? "All" : c === "standard" ? "Standard" : "Money"}
          </button>
        ))}
        <span className="ml-2 text-[10px] font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
          Sort
        </span>
        {(["distance", "xp", "newest"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSort(s)}
            className={clsx(
              "rounded-xl px-3 py-1.5 text-xs font-medium transition",
              sort === s
                ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
            )}
          >
            {s === "distance" ? "Distance" : s === "xp" ? "XP" : "Newest"}
          </button>
        ))}
      </div>
      <div className="quest-scroll max-h-[min(50vh,400px)] space-y-2 overflow-y-auto pt-2">
        {sorted.length === 0 ? (
          <p className="py-6 text-center text-sm text-[color:var(--quest-muted)]">
            No quests in this layer.
          </p>
        ) : (
          sorted.map(({ quest, zone, distanceMeters }) => (
            <button
              key={quest.questId}
              type="button"
              onClick={() => onSelectQuest(quest)}
              className="flex w-full gap-3 rounded-2xl border border-[color:var(--quest-border)] bg-[color:var(--quest-panel-muted)] px-3.5 py-3 text-left transition hover:border-[color:var(--quest-accent)]/30"
            >
              {quest.imageUrl ? (
                <img
                  src={quest.imageUrl}
                  alt=""
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[color:var(--quest-surface)] text-[color:var(--quest-muted)]">
                  <span className="text-lg font-semibold">Q</span>
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[color:var(--quest-text)]">
                  {quest.title}
                </p>
                <p className="mt-0.5 line-clamp-1 text-[10px] text-[color:var(--quest-muted)]">
                  {zone?.name ?? "—"} · {formatMeters(distanceMeters)}
                </p>
                <p className="mt-1 text-[10px] text-[color:var(--quest-muted)]">
                  {quest.xpReward} XP
                  {quest.questCategory === "money"
                    ? ` · ${formatUsd(quest.resolvedRewardUsd)}`
                    : ""}
                  {" · "}
                  {quest.requiredConfirmation}
                </p>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
