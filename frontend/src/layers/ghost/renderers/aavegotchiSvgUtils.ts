import type {
  AavegotchiAssetDescriptor,
  GhostAvatarRenderState,
  GhostRarityTier
} from "../models";

export function svgToDataUri(svg: string) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function resolveAavegotchiImageSource(
  renderState?: Pick<GhostAvatarRenderState, "imageUrl" | "svgDataUri" | "markerPreviewUrl"> | null,
  asset?: Pick<AavegotchiAssetDescriptor, "uri"> | null
) {
  return renderState?.markerPreviewUrl ?? renderState?.imageUrl ?? renderState?.svgDataUri ?? asset?.uri ?? "";
}

export function getGhostRarityTier(score: number): GhostRarityTier {
  if (score >= 700) {
    return "godlike";
  }
  if (score >= 650) {
    return "mythical";
  }
  if (score >= 600) {
    return "legendary";
  }
  if (score >= 550) {
    return "rare";
  }
  if (score >= 500) {
    return "uncommon";
  }
  return "common";
}

export function getGhostRarityFrameClass(score: number) {
  switch (getGhostRarityTier(score)) {
    case "godlike":
      return "ring-2 ring-amber-300 shadow-[0_0_0_4px_rgba(252,211,77,0.18)]";
    case "mythical":
      return "ring-2 ring-fuchsia-300 shadow-[0_0_0_4px_rgba(244,114,182,0.16)]";
    case "legendary":
      return "ring-2 ring-violet-300 shadow-[0_0_0_4px_rgba(192,132,252,0.16)]";
    case "rare":
      return "ring-2 ring-sky-300 shadow-[0_0_0_4px_rgba(125,211,252,0.16)]";
    case "uncommon":
      return "ring-2 ring-emerald-300 shadow-[0_0_0_4px_rgba(110,231,183,0.16)]";
    default:
      return "ring-2 ring-slate-300 shadow-[0_0_0_4px_rgba(203,213,225,0.12)]";
  }
}
