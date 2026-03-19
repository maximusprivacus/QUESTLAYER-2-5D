"use client";

import clsx from "clsx";

import type {
  AavegotchiAssetDescriptor,
  GhostAvatarRenderState
} from "../models";
import { getGhostRarityFrameClass, resolveAavegotchiImageSource } from "./aavegotchiSvgUtils";

interface AavegotchiSvgRendererProps {
  alt: string;
  label?: string;
  renderState?: GhostAvatarRenderState | null;
  asset?: AavegotchiAssetDescriptor | null;
  size?: "mini" | "card" | "detail";
  rarityScore?: number;
  showMeta?: boolean;
  className?: string;
}

function sizeClass(size: NonNullable<AavegotchiSvgRendererProps["size"]>) {
  switch (size) {
    case "mini":
      return "h-10 w-10 rounded-xl";
    case "detail":
      return "h-28 w-28 rounded-2xl";
    case "card":
    default:
      return "h-20 w-20 rounded-2xl";
  }
}

export function AavegotchiSvgRenderer({
  alt,
  label,
  renderState,
  asset,
  size = "card",
  rarityScore,
  showMeta = false,
  className
}: AavegotchiSvgRendererProps) {
  const source = resolveAavegotchiImageSource(renderState, asset);
  const frameClassName = rarityScore != null ? getGhostRarityFrameClass(rarityScore) : "ring-1 ring-white/10";
  const sourceLabel = renderState?.sourceLabel ?? asset?.source.label ?? "Unknown source";
  const canonical = asset?.canonical ?? asset?.source.canonical ?? false;
  const historical = asset?.historical ?? false;

  return (
    <div className={clsx("inline-flex flex-col gap-2", className)}>
      <div
        className={clsx(
          "inline-flex items-center justify-center overflow-hidden border border-white/10 bg-black/20",
          sizeClass(size),
          frameClassName
        )}
      >
        {source ? (
          <img src={source} alt={alt} className="h-full w-full object-cover" />
        ) : (
          <span className="px-2 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--quest-muted)]">
            no svg
          </span>
        )}
      </div>

      {showMeta ? (
        <div className="min-w-0">
          {label ? (
            <p className="truncate text-sm font-semibold text-[color:var(--quest-text)]">{label}</p>
          ) : null}
          <p className="truncate text-[11px] text-[color:var(--quest-muted)]">{sourceLabel}</p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
            {canonical ? "canonical render" : "fallback render"}
            {historical ? " · historical item" : ""}
          </p>
        </div>
      ) : null}
    </div>
  );
}
