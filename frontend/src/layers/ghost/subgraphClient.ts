/**
 * Aavegotchi Core Base subgraph client.
 * Fetches gotchi identity and wearables by wallet address.
 */

import { SUBGRAPH_SOURCE } from "./mockData";
import type {
  GhostBondState,
  GhostIdentity,
  GhostItem,
  GhostLoadout,
  GhostTraitSet,
  GhostWearableSlot
} from "./models";

const SUBGRAPH_URL =
  process.env.NEXT_PUBLIC_AAVEGOTCHI_SUBGRAPH_URL?.trim() ||
  SUBGRAPH_SOURCE.url;

/** Aavegotchi equippedWearables[16] index to slotId (body=0, face=1, eyes=2, head=3, handLeft=4, handRight=5, pet=6, bg=7) */
const SLOT_INDEX_TO_ID: Record<number, string> = {
  0: "body",
  1: "face",
  2: "eyes",
  3: "head",
  4: "handLeft",
  5: "handRight",
  6: "pet",
  7: "bg"
};

const SLOT_LABELS: Record<string, string> = {
  body: "Body",
  face: "Face",
  eyes: "Eyes",
  head: "Head",
  handLeft: "Hand L",
  handRight: "Hand R",
  pet: "Pet",
  bg: "Background"
};

export interface SubgraphGotchi {
  id: string;
  gotchiId: string;
  name: string;
  hauntId: string;
  kinship: string;
  experience: string;
  level: string;
  baseRarityScore: string;
  modifiedRarityScore: string;
  numericTraits: number[];
  equippedWearables: number[];
  collateral: string;
}

export interface SubgraphItemTypeOwnership {
  id: string;
  owner: string;
  balance: string;
  itemType: {
    id: string;
    name: string;
    slotPositions: boolean[];
  };
}

export interface SubgraphUserResult {
  user: {
    id: string;
    gotchisOwned: SubgraphGotchi[];
  } | null;
}

export interface SubgraphItemTypeOwnershipsResult {
  itemTypeOwnerships: SubgraphItemTypeOwnership[];
}

function normalizeAddress(addr: string): string {
  return addr.toLowerCase().trim();
}

async function graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(SUBGRAPH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables })
  });

  if (!res.ok) {
    throw new Error(`Subgraph request failed: ${res.status} ${res.statusText}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`Subgraph errors: ${JSON.stringify(json.errors)}`);
  }

  return json.data as T;
}

const GOTCHIS_BY_OWNER_QUERY = `
  query GotchisByOwner($owner: ID!) {
    user(id: $owner) {
      id
      gotchisOwned(first: 10, orderBy: modifiedRarityScore, orderDirection: desc) {
        id
        gotchiId
        name
        hauntId
        kinship
        experience
        level
        baseRarityScore
        modifiedRarityScore
        numericTraits
        equippedWearables
        collateral
      }
    }
  }
`;

const WEARABLES_BY_OWNER_QUERY = `
  query WearablesByOwner($owner: String!) {
    itemTypeOwnerships(
      first: 100
      where: { owner: $owner, balance_gt: 0 }
    ) {
      id
      owner
      balance
      itemType {
        id
        name
        slotPositions
      }
    }
  }
`;

export async function fetchGotchisByOwner(
  walletAddress: string
): Promise<SubgraphGotchi[]> {
  const owner = normalizeAddress(walletAddress);
  const data = await graphql<SubgraphUserResult>(GOTCHIS_BY_OWNER_QUERY, {
    owner
  });

  if (!data.user?.gotchisOwned?.length) {
    return [];
  }

  return data.user.gotchisOwned;
}

export async function fetchWearablesByOwner(
  walletAddress: string
): Promise<SubgraphItemTypeOwnership[]> {
  const owner = normalizeAddress(walletAddress);
  const data = await graphql<SubgraphItemTypeOwnershipsResult>(
    WEARABLES_BY_OWNER_QUERY,
    { owner }
  );

  return data.itemTypeOwnerships ?? [];
}

function slotPositionsToSlotId(slotPositions: boolean[]): string | null {
  const idx = slotPositions.findIndex(Boolean);
  if (idx < 0) return null;
  return SLOT_INDEX_TO_ID[idx] ?? null;
}

export function subgraphGotchiToGhostIdentity(
  gotchi: SubgraphGotchi,
  walletAddress: string,
  nickname: string | null,
  avatarPlaceholder: { label: string; sourceLabel: string }
): GhostIdentity {
  const numericTraits = gotchi.numericTraits ?? [50, 50, 50, 50, 50, 50];
  const brs = Number(gotchi.baseRarityScore ?? 0);
  const mrs = Number(gotchi.modifiedRarityScore ?? 0);
  const kinship = Number(gotchi.kinship ?? 50);
  const level = Number(gotchi.level ?? 1);
  const experience = Number(gotchi.experience ?? 0);

  const traits: GhostTraitSet = {
    energy: numericTraits[0] ?? 50,
    aggression: numericTraits[1] ?? 50,
    spookiness: numericTraits[2] ?? 50,
    brainSize: numericTraits[3] ?? 50,
    eyeShape: numericTraits[4] ?? 50,
    eyeColor: numericTraits[5] ?? 50,
    baseRarityScore: brs,
    modifiedRarityScore: mrs,
    level,
    experience,
    kinship
  };

  const bond: GhostBondState = {
    bondId: `bond-${gotchi.gotchiId}`,
    label: "Kinship",
    bondLevel: Math.min(10, Math.floor(kinship / 100)),
    kinship,
    streakDays: 0,
    lastCheckInAt: null,
    trustScore: kinship,
    ritualChargeCount: 0
  };

  const equippedWearables = gotchi.equippedWearables ?? [];
  const equippedIds: string[] = [];
  const slots: GhostWearableSlot[] = [];

  for (let idx = 0; idx < 8; idx++) {
    const slotId = SLOT_INDEX_TO_ID[idx] ?? `slot${idx}`;
    const wearableId = equippedWearables[idx] ?? 0;
    const itemId = wearableId > 0 ? `wearable-${wearableId}` : null;

    slots.push({
      slotId,
      label: SLOT_LABELS[slotId] ?? slotId,
      equippedItemId: itemId,
      equippedItemName: wearableId > 0 ? `Wearable #${wearableId}` : null,
      locked: slotId === "pet"
    });

    if (wearableId > 0) {
      equippedIds.push(String(wearableId));
    }
  }

  const loadout: GhostLoadout = {
    loadoutId: `loadout-${gotchi.gotchiId}`,
    label: "Equipped",
    setBonusLabel: null,
    slots,
    equippedItemIds: equippedIds,
    setTags: [],
    activeModifierIds: []
  };

  return {
    ghostId: gotchi.gotchiId,
    walletAddress,
    displayName: nickname ?? gotchi.name ?? `Gotchi #${gotchi.gotchiId}`,
    sourceLabel: "Aavegotchi Subgraph (Base)",
    chainId: 8453,
    tokenId: gotchi.gotchiId,
    hauntId: Number(gotchi.hauntId ?? 1),
    collateralAddress: gotchi.collateral ?? null,
    traits,
    rank: {
      rankId: "explorer",
      label: "Explorer",
      ordinal: 1,
      description: "Ghostlayer explorer",
      accentHex: "#a78bfa",
      thresholdXp: 0,
      badgeLabel: null
    },
    bond,
    loadout,
    avatar: {
      renderer: "contract-svg",
      status: "loading",
      mode: "source-backed",
      label: avatarPlaceholder.label,
      sourceLabel: avatarPlaceholder.sourceLabel,
      assets: [],
      notes: "Avatar will load from contract."
    },
    sources: [SUBGRAPH_SOURCE],
    title: null,
    badges: []
  };
}

export function subgraphWearablesToGhostItems(
  ownerships: SubgraphItemTypeOwnership[],
  equippedWearableIds: Set<number>
): GhostItem[] {
  return ownerships.flatMap((o) => {
    const itemTypeId = Number(o.itemType.id);
    const balance = Number(o.balance ?? 1);
    const slotId = slotPositionsToSlotId(o.itemType.slotPositions ?? []);
    const isEquippedOnGotchi = equippedWearableIds.has(itemTypeId);

    return Array.from({ length: Math.min(balance, 10) }, (_, i) => ({
      itemId: `wearable-${o.itemType.id}-${i}`,
      name: o.itemType.name,
      description: `Aavegotchi wearable (ID ${o.itemType.id})`,
      category: "wearable" as const,
      rarity: "common" as const,
      slotId: slotId ?? undefined,
      aavegotchiWearableId: itemTypeId,
      equipped: i === 0 && isEquippedOnGotchi,
      modifiers: [],
      assets: [],
      sources: [SUBGRAPH_SOURCE],
      tags: [],
      questKinds: []
    }));
  });
}
