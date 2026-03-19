import { createPublicClient, http } from "viem";
import { base } from "viem/chains";

import {
  AAVEGOTCHI_BASE_RPC_URL,
  AAVEGOTCHI_DIAMOND_ADDRESS
} from "../aavegotchiConfig";
import type { AavegotchiAvatarPreviewInput } from "../models";
import type { AavegotchiContractsProvider } from "../providers";
import { MOCK_AAVEGOTCHI_CONTRACT_REFERENCES } from "../mockData";

const svgFacetAbi = [
  {
    type: "function",
    name: "getAavegotchiSvg",
    stateMutability: "view",
    inputs: [{ name: "_tokenId", type: "uint256" }],
    outputs: [{ name: "ag_", type: "string" }]
  },
  {
    type: "function",
    name: "previewAavegotchi",
    stateMutability: "view",
    inputs: [
      { name: "_hauntId", type: "uint256" },
      { name: "_collateralType", type: "address" },
      { name: "_numericTraits", type: "int16[6]" },
      { name: "equippedWearables", type: "uint16[16]" }
    ],
    outputs: [{ name: "ag_", type: "string" }]
  },
  {
    type: "function",
    name: "getItemSvg",
    stateMutability: "view",
    inputs: [{ name: "_itemId", type: "uint256" }],
    outputs: [{ name: "ag_", type: "string" }]
  }
] as const;

const avatarSvgCache = new Map<string, string | null>();
const wearableSvgCache = new Map<number, string | null>();
const previewSvgCache = new Map<string, string | null>();

const client = createPublicClient({
  chain: base,
  transport: http(AAVEGOTCHI_BASE_RPC_URL, {
    timeout: 12_000
  })
});

function normalizeWearables(values: number[]) {
  const normalized = Array.from({ length: 16 }, (_, index) => values[index] ?? 0);
  return normalized.map((value) => Math.max(0, Math.trunc(value))) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number
  ];
}

function normalizeTraits(values: [number, number, number, number, number, number]) {
  return values.map((value) => Math.trunc(value)) as [
    number,
    number,
    number,
    number,
    number,
    number
  ];
}

function buildPreviewCacheKey(input: AavegotchiAvatarPreviewInput) {
  return JSON.stringify({
    tokenId: input.tokenId ?? null,
    hauntId: input.hauntId ?? null,
    collateralAddress: input.collateralAddress ?? null,
    numericTraits: input.numericTraits,
    equippedWearables: input.equippedWearables
  });
}

async function readAvatarSvg(tokenId: string) {
  if (avatarSvgCache.has(tokenId)) {
    return avatarSvgCache.get(tokenId) ?? null;
  }

  try {
    const svg = await client.readContract({
      address: AAVEGOTCHI_DIAMOND_ADDRESS,
      abi: svgFacetAbi,
      functionName: "getAavegotchiSvg",
      args: [BigInt(tokenId)]
    });
    avatarSvgCache.set(tokenId, svg);
    return svg;
  } catch {
    avatarSvgCache.set(tokenId, null);
    return null;
  }
}

async function previewAvatarSvg(input: AavegotchiAvatarPreviewInput) {
  const cacheKey = buildPreviewCacheKey(input);
  if (previewSvgCache.has(cacheKey)) {
    return previewSvgCache.get(cacheKey) ?? null;
  }

  if (!input.collateralAddress || input.hauntId == null) {
    previewSvgCache.set(cacheKey, null);
    return null;
  }

  try {
    const svg = await client.readContract({
      address: AAVEGOTCHI_DIAMOND_ADDRESS,
      abi: svgFacetAbi,
      functionName: "previewAavegotchi",
      args: [
        BigInt(input.hauntId),
        input.collateralAddress as `0x${string}`,
        normalizeTraits(input.numericTraits),
        normalizeWearables(input.equippedWearables)
      ]
    });
    previewSvgCache.set(cacheKey, svg);
    return svg;
  } catch {
    previewSvgCache.set(cacheKey, null);
    return null;
  }
}

async function readWearableSvg(itemId: number) {
  if (wearableSvgCache.has(itemId)) {
    return wearableSvgCache.get(itemId) ?? null;
  }

  try {
    const svg = await client.readContract({
      address: AAVEGOTCHI_DIAMOND_ADDRESS,
      abi: svgFacetAbi,
      functionName: "getItemSvg",
      args: [BigInt(itemId)]
    });
    wearableSvgCache.set(itemId, svg);
    return svg;
  } catch {
    wearableSvgCache.set(itemId, null);
    return null;
  }
}

export function createAavegotchiContractsProvider(): AavegotchiContractsProvider {
  return {
    async listContracts() {
      return MOCK_AAVEGOTCHI_CONTRACT_REFERENCES;
    },
    readAvatarSvg,
    previewAvatarSvg,
    readWearableSvg
  };
}
