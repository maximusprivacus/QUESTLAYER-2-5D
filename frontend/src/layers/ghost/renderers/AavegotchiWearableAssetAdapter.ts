import type { GhostFeatureFlags } from "../featureFlags";
import { LOCAL_FALLBACK_GOTCHI_SVG } from "../mockData";
import type { GhostItem } from "../models";
import type { AavegotchiContractsProvider } from "../providers";
import { svgToDataUri } from "./aavegotchiSvgUtils";

interface AavegotchiWearableAssetAdapterInput {
  item: GhostItem;
  contracts: AavegotchiContractsProvider;
  flags: GhostFeatureFlags;
}

export async function hydrateAavegotchiWearableAsset({
  item,
  contracts,
  flags
}: AavegotchiWearableAssetAdapterInput): Promise<GhostItem> {
  if (
    item.category !== "wearable" ||
    item.aavegotchiWearableId == null ||
    !flags.enableGhostSvgRendering ||
    !flags.enableGhostContractReads
  ) {
    return item;
  }

  const svg = await contracts.readWearableSvg(item.aavegotchiWearableId);
  if (!svg) {
    return {
      ...item,
      assets: item.assets.map((asset, index) =>
        index === 0 && !asset.uri
          ? {
              ...asset,
              uri: LOCAL_FALLBACK_GOTCHI_SVG,
              canonical: false,
              historical: false
            }
          : asset
      )
    };
  }

  const dataUri = svgToDataUri(svg);

  return {
    ...item,
    assets: item.assets.map((asset, index) =>
      index === 0
        ? {
            ...asset,
            uri: dataUri,
            canonical: true,
            historical: false
          }
        : asset
    )
  };
}

export async function hydrateAavegotchiWearableAssets(
  items: GhostItem[],
  contracts: AavegotchiContractsProvider,
  flags: GhostFeatureFlags
) {
  return Promise.all(
    items.map((item) =>
      hydrateAavegotchiWearableAsset({
        item,
        contracts,
        flags
      })
    )
  );
}
