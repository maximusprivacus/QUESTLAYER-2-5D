import { AAVEGOTCHI_PREVIEW_FALLBACKS, AAVEGOTCHI_SAMPLE_TOKEN_IDS } from "../aavegotchiConfig";
import { LOCAL_FALLBACK_GOTCHI_SVG, buildMockAssetDescriptors } from "../mockData";
import type { GhostAvatarRenderState, GhostIdentity } from "../models";
import type { AavegotchiContractsProvider } from "../providers";
import { svgToDataUri } from "./aavegotchiSvgUtils";

interface AavegotchiAvatarPreviewAdapterInput {
  identity: GhostIdentity | null;
  contracts: AavegotchiContractsProvider;
  canUseOfficialSvg: boolean;
}

function buildFallbackRenderState(identity: GhostIdentity | null): GhostAvatarRenderState {
  const fallbackAsset = buildMockAssetDescriptors().find((asset) => asset.assetId === "ghost-avatar-placeholder-fallback");

  return {
    renderer: "mock-card",
    status: identity ? "ready" : "empty",
    mode: "mock",
    label: identity ? "Local fallback avatar" : "No ghost identity yet",
    sourceLabel: "Temporary placeholder fallback",
    svgDataUri: LOCAL_FALLBACK_GOTCHI_SVG,
    imageUrl: LOCAL_FALLBACK_GOTCHI_SVG,
    markerPreviewUrl: LOCAL_FALLBACK_GOTCHI_SVG,
    assets: fallbackAsset ? [fallbackAsset] : [],
    notes: "Official Aavegotchi SVG could not be resolved, so the renderer fell back to the local placeholder."
  };
}

function buildOfficialTokenRenderState(
  tokenId: string,
  svg: string,
  identity: GhostIdentity | null
): GhostAvatarRenderState {
  const dataUri = svgToDataUri(svg);
  const asset = buildMockAssetDescriptors()[0];

  return {
    renderer: "contract-svg",
    status: "ready",
    mode: "source-backed",
    label: `Official onchain avatar #${tokenId}`,
    sourceLabel: "Aavegotchi Base Diamond:getAavegotchiSvg",
    svgDataUri: dataUri,
    imageUrl: dataUri,
    markerPreviewUrl: dataUri,
    assets: [
      {
        ...asset,
        assetId: `ghost-avatar-token-${tokenId}`,
        label: identity?.displayName ? `${identity.displayName} avatar` : `Aavegotchi #${tokenId}`,
        uri: dataUri,
        canonical: true,
        historical: false
      }
    ],
    notes: "Canonical Base-era onchain SVG rendering."
  };
}

export async function buildAavegotchiAvatarPreviewRenderState({
  identity,
  contracts,
  canUseOfficialSvg
}: AavegotchiAvatarPreviewAdapterInput): Promise<GhostAvatarRenderState> {
  if (!canUseOfficialSvg) {
    return buildFallbackRenderState(identity);
  }

  const tokenCandidates = [
    identity?.tokenId ?? null,
    ...AAVEGOTCHI_SAMPLE_TOKEN_IDS
  ].filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index);

  for (const tokenId of tokenCandidates) {
    const svg = await contracts.readAvatarSvg(tokenId);
    if (svg) {
      return buildOfficialTokenRenderState(tokenId, svg, identity);
    }
  }

  for (const previewInput of AAVEGOTCHI_PREVIEW_FALLBACKS) {
    const svg = await contracts.previewAvatarSvg(previewInput);
    if (svg) {
      const dataUri = svgToDataUri(svg);
      const baseAsset = buildMockAssetDescriptors()[0];

      return {
        renderer: "source-svg",
        status: "ready",
        mode: "source-backed",
        label: "Official preview avatar",
        sourceLabel: "Aavegotchi Base Diamond:previewAavegotchi",
        svgDataUri: dataUri,
        imageUrl: dataUri,
        markerPreviewUrl: dataUri,
        assets: [
          {
            ...baseAsset,
            assetId: "ghost-avatar-preview",
            label: "Aavegotchi preview avatar",
            uri: dataUri,
            canonical: true,
            historical: false
          }
        ],
        notes: "Official contract preview rendering used as fallback when a token-specific SVG is unavailable."
      };
    }
  }

  return buildFallbackRenderState(identity);
}
