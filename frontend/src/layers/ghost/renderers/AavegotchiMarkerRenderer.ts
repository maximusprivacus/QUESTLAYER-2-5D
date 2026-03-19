import type { GhostAvatarRenderState } from "../models";
import { getGhostRarityFrameClass, getGhostRarityTier, resolveAavegotchiImageSource } from "./aavegotchiSvgUtils";

interface MarkerRendererInput {
  avatar: GhostAvatarRenderState | null | undefined;
  label: string;
  rarityScore: number;
}

export interface AavegotchiMarkerRenderModel {
  imageUrl: string;
  label: string;
  sourceLabel: string;
  rarityTier: ReturnType<typeof getGhostRarityTier>;
  frameClassName: string;
  readyForMap: boolean;
}

export function buildAavegotchiMarkerRenderModel({
  avatar,
  label,
  rarityScore
}: MarkerRendererInput): AavegotchiMarkerRenderModel {
  const rarityTier = getGhostRarityTier(rarityScore);

  return {
    imageUrl: resolveAavegotchiImageSource(avatar, avatar?.assets?.[0]) || "",
    label,
    sourceLabel: avatar?.sourceLabel ?? "No renderer source",
    rarityTier,
    frameClassName: getGhostRarityFrameClass(rarityScore),
    readyForMap: Boolean(avatar?.markerPreviewUrl ?? avatar?.imageUrl ?? avatar?.svgDataUri)
  };
}
