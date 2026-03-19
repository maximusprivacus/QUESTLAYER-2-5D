"use client";

import { useMemo, useState } from "react";

import type { GhostItem, GhostLoadout, GhostResource } from "../models";
import { AavegotchiSvgRenderer } from "../renderers/AavegotchiSvgRenderer";
import { GhostScreenScaffold } from "./GhostScreenScaffold";

interface GhostWardrobeScreenProps {
  loadout: GhostResource<GhostLoadout>;
  items: GhostResource<GhostItem[]>;
}

export function GhostWardrobeScreen({
  loadout,
  items
}: GhostWardrobeScreenProps) {
  const status = loadout.status === "ready" ? items.status : loadout.status;
  const mode = loadout.mode;
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const selectedItem = useMemo(
    () => items.data?.find((item) => item.itemId === selectedItemId) ?? items.data?.[0] ?? null,
    [items.data, selectedItemId]
  );

  return (
    <GhostScreenScaffold
      title="Wardrobe / Loadout"
      subtitle="Slot, item, and asset descriptor shell for future wearable sync."
      routeKey="ghost/wardrobe"
      status={status}
      mode={mode}
      disabledMessage="Wardrobe scaffolding is disabled by feature flag."
      emptyMessage="No wearable data is available yet."
      errorMessage={loadout.message ?? items.message}
    >
      {loadout.data && items.data ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[color:var(--ghost-border)] bg-white/5 p-3">
            <p className="text-sm font-semibold text-[color:var(--quest-text)]">{loadout.data.label}</p>
            <p className="mt-1 text-sm leading-6 text-[color:var(--quest-muted)]">
              {loadout.data.setBonusLabel ?? "Set bonus not configured yet."}
            </p>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Slots</p>
              {loadout.data.slots.map((slot) => (
                <div
                  key={slot.slotId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--ghost-border)] bg-white/5 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[color:var(--quest-text)]">{slot.label}</p>
                    <p className="mt-0.5 text-[11px] text-[color:var(--quest-muted)]">
                      {slot.equippedItemName ?? (slot.locked ? "Locked until later phase" : "Empty")}
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                    {slot.locked ? "locked" : slot.equippedItemId ? "equipped" : "open"}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">Inventory</p>
              {items.data.map((item) => (
                <button
                  key={item.itemId}
                  type="button"
                  onClick={() => setSelectedItemId(item.itemId)}
                  className={`w-full rounded-xl border bg-white/5 px-3 py-3 text-left ${
                    selectedItem?.itemId === item.itemId
                      ? "border-[color:var(--ghost-accent)]/40"
                      : "border-[color:var(--ghost-border)]"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <AavegotchiSvgRenderer
                      alt={item.name}
                      asset={item.assets[0] ?? null}
                      size="mini"
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[color:var(--quest-text)]">{item.name}</p>
                        <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-[color:var(--quest-muted)]">
                          {item.rarity}
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-6 text-[color:var(--quest-muted)]">{item.description}</p>
                      <p className="mt-2 text-[11px] text-[color:var(--ghost-accent)]">
                        {item.assets.length} asset descriptor{item.assets.length === 1 ? "" : "s"} registered
                      </p>
                    </div>
                  </div>
                </button>
              ))}

              {selectedItem ? (
                <div className="rounded-xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
                    Wearable detail view
                  </p>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                    <AavegotchiSvgRenderer
                      alt={selectedItem.name}
                      asset={selectedItem.assets[0] ?? null}
                      size="card"
                      showMeta
                      label={selectedItem.name}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-6 text-[color:var(--quest-muted)]">{selectedItem.description}</p>
                      <p className="mt-2 text-[11px] text-[color:var(--quest-muted)]">
                        Official wearable id: {selectedItem.aavegotchiWearableId ?? "n/a"}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {selectedItem.sources.map((source) => (
                          <span
                            key={source.sourceId}
                            className="rounded-full border border-[color:var(--ghost-border)] px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-[color:var(--quest-muted)]"
                          >
                            {source.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </GhostScreenScaffold>
  );
}
