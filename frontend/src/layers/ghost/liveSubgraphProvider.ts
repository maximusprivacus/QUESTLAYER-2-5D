/**
 * Live Aavegotchi subgraph provider.
 * Fetches gotchi identity and wearables from Goldsky Core Base subgraph.
 */

import type { AavegotchiSubgraphProvider } from "./providers";
import type { GhostIdentity, GhostItem } from "./models";
import { MOCK_AAVEGOTCHI_SOURCE_REFERENCES } from "./mockData";
import {
  fetchGotchisByOwner,
  fetchWearablesByOwner,
  subgraphGotchiToGhostIdentity,
  subgraphWearablesToGhostItems
} from "./subgraphClient";

/** Test wallet with Aavegotchi wearables for development. */
export const GHOST_TEST_WALLET = "0xf5Fe364D18F4a5A53BADCe9a046ba74cfC97f6Fb";

export function createLiveAavegotchiSubgraphProvider(): AavegotchiSubgraphProvider {
  return {
    async listSourceReferences() {
      return MOCK_AAVEGOTCHI_SOURCE_REFERENCES;
    },

    async findIdentityByOwner(walletAddress: string): Promise<GhostIdentity | null> {
      const addr = walletAddress?.trim();
      if (!addr) return null;

      try {
        const gotchis = await fetchGotchisByOwner(addr);
        if (!gotchis.length) return null;

        const first = gotchis[0];
        return subgraphGotchiToGhostIdentity(first, addr, null, {
          label: `Gotchi #${first.gotchiId}`,
          sourceLabel: "Aavegotchi Subgraph (Base)"
        });
      } catch (err) {
        console.warn("[Ghostlayer] Subgraph findIdentityByOwner failed:", err);
        return null;
      }
    },

    async listWearablesByOwner(
      walletAddress: string,
      equippedWearableIds: number[]
    ): Promise<GhostItem[]> {
      const addr = walletAddress?.trim();
      if (!addr) return [];

      try {
        const ownerships = await fetchWearablesByOwner(addr);
        const equippedSet = new Set(equippedWearableIds);
        return subgraphWearablesToGhostItems(ownerships, equippedSet);
      } catch (err) {
        console.warn("[Ghostlayer] Subgraph listWearablesByOwner failed:", err);
        return [];
      }
    }
  };
}
