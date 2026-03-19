import type { AavegotchiAvatarPreviewInput } from "./models";

export const AAVEGOTCHI_BASE_CHAIN_ID = 8453;
export const AAVEGOTCHI_BASE_RPC_URL =
  process.env.NEXT_PUBLIC_BASE_RPC_URL?.trim() || "https://mainnet.base.org";

export const AAVEGOTCHI_DIAMOND_ADDRESS =
  "0xa99c4b08201f2913db8d28e71d020c4298f29dbf" as `0x${string}`;

export const AAVEGOTCHI_SAMPLE_TOKEN_IDS = ["4430", "3", "1"] as const;

export const AAVEGOTCHI_SAMPLE_WEARABLES = [
  { itemId: 60, name: "Common Wizard Hat", slotId: "head" },
  { itemId: 36, name: "ETH Logo Glasses", slotId: "eyes" },
  { itemId: 418, name: "Based Shirt", slotId: "body" },
  { itemId: 64, name: "Common Wizard Staff", slotId: "handRight" }
] as const;

export const AAVEGOTCHI_PREVIEW_FALLBACKS: AavegotchiAvatarPreviewInput[] = [
  // Preview support is implemented in the adapter, but we intentionally leave
  // the default set empty until a canonical Base-era collateral sample is wired.
];
