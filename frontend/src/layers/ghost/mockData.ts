import type {
  AavegotchiAssetDescriptor,
  AavegotchiContractReference,
  AavegotchiSourceReference,
  GhostAvatarRenderState,
  GhostBondState,
  GhostEvent,
  GhostIdentity,
  GhostItem,
  GhostLoadout,
  GhostLoreFragment,
  GhostModifier,
  GhostOverlayPreferences,
  GhostQuestMetadata,
  GhostRank,
  GhostSeasonProgress,
  GhostTraitSet,
  GhostZone,
  RitualNode
} from "./models";
import { AAVEGOTCHI_SAMPLE_TOKEN_IDS, AAVEGOTCHI_SAMPLE_WEARABLES } from "./aavegotchiConfig";

function toSvgDataUri(svg: string) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export const DOCS_SOURCE: AavegotchiSourceReference = {
  sourceId: "aavegotchi-docs-onchain-svgs",
  label: "Aavegotchi Docs: Onchain SVGs",
  sourceType: "docs",
  canonical: true,
  url: "https://docs.aavegotchi.com/developers/aavegotchi-contracts/reading-from-aavegotchi-contracts/onchain-svgs",
  notes: "Future source for live SVG rendering and preview calls.",
  chainId: 8453
};

export const WIKI_SOURCE: AavegotchiSourceReference = {
  sourceId: "aavegotchi-wiki-base-contracts",
  label: "Aavegotchi Wiki: Base Contracts",
  sourceType: "wiki",
  canonical: true,
  url: "https://wiki.aavegotchi.com/en/contracts",
  notes: "Canonical address registry after Base migration.",
  chainId: 8453
};

export const WEARABLES_WIKI_SOURCE: AavegotchiSourceReference = {
  sourceId: "aavegotchi-wiki-wearables",
  label: "Aavegotchi Wiki: Wearables",
  sourceType: "wiki",
  canonical: false,
  url: "https://wiki.aavegotchi.com/en/wearables",
  notes:
    "Official wearable index. Base-era sections are current; older raffle and auction sections are historical provenance for legacy item IDs.",
  chainId: 8453
};

export const SUBGRAPH_SOURCE: AavegotchiSourceReference = {
  sourceId: "aavegotchi-core-base-subgraph",
  label: "Aavegotchi Core Base Subgraph",
  sourceType: "subgraph",
  canonical: true,
  url: "https://api.goldsky.com/api/public/project_cmh3flagm0001r4p25foufjtt/subgraphs/aavegotchi-core-base/prod/gn",
  notes: "Primary indexed source for gotchi identity, traits, wearables, and progression.",
  chainId: 8453
};

export const BAAZAAR_SOURCE: AavegotchiSourceReference = {
  sourceId: "aavegotchi-baazaar-base-subgraph",
  label: "Aavegotchi Baazaar Base Subgraph",
  sourceType: "subgraph",
  canonical: true,
  url: "https://api.goldsky.com/api/public/project_cmh3flagm0001r4p25foufjtt/subgraphs/aavegotchi-gbm-baazaar-base/prod/gn",
  notes: "Future marketplace source for wardrobe price and listing overlays.",
  chainId: 8453
};

export const APP_SOURCE: AavegotchiSourceReference = {
  sourceId: "aavegotchi-main-dapp",
  label: "Aavegotchi Main Dapp",
  sourceType: "app",
  canonical: true,
  url: "https://www.aavegotchi.com/",
  notes: "Canonical Base-era user experience entry point.",
  chainId: 8453
};

export const MOCK_AAVEGOTCHI_SOURCE_REFERENCES: AavegotchiSourceReference[] = [
  DOCS_SOURCE,
  WIKI_SOURCE,
  WEARABLES_WIKI_SOURCE,
  SUBGRAPH_SOURCE,
  BAAZAAR_SOURCE,
  APP_SOURCE
];

export const MOCK_AAVEGOTCHI_CONTRACT_REFERENCES: AavegotchiContractReference[] = [
  {
    contractId: "aavegotchi-diamond-base",
    label: "Aavegotchi Diamond",
    chainId: 8453,
    chainName: "Base",
    address: "0xa99c4b08201f2913db8d28e71d020c4298f29dbf",
    contractName: "AavegotchiDiamond",
    facetName: "SvgFacet / AavegotchiFacet",
    explorerUrl: "https://basescan.org/address/0xa99c4b08201f2913db8d28e71d020c4298f29dbf",
    source: WIKI_SOURCE
  },
  {
    contractId: "aavegotchi-wearable-diamond-base",
    label: "Aavegotchi Wearable Diamond",
    chainId: 8453,
    chainName: "Base",
    address: "0x052e6c114a166B0e91C2340370d72D4C33752B4b",
    contractName: "WearableDiamond",
    explorerUrl: "https://basescan.org/address/0x052e6c114a166B0e91C2340370d72D4C33752B4b",
    source: WIKI_SOURCE
  },
  {
    contractId: "aavegotchi-baazaar-base",
    label: "GBM Baazaar",
    chainId: 8453,
    chainName: "Base",
    address: "0x80320A0000C7A6a34086E2ACAD6915Ff57FfDA31",
    contractName: "GBMBaazaar",
    explorerUrl: "https://basescan.org/address/0x80320A0000C7A6a34086E2ACAD6915Ff57FfDA31",
    source: WIKI_SOURCE
  }
];

export const LOCAL_FALLBACK_GOTCHI_SVG = toSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <defs>
    <linearGradient id="ghostFill" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="#d8b4fe" />
      <stop offset="100%" stop-color="#7c3aed" />
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="24" fill="#120b23" />
  <path d="M26 66c0-19 15-34 34-34s34 15 34 34v22l-8-7-9 8-8-8-9 8-8-8-9 8-8-7V66Z" fill="url(#ghostFill)" />
  <circle cx="50" cy="58" r="8" fill="#10131f" />
  <circle cx="70" cy="58" r="8" fill="#10131f" />
  <circle cx="50" cy="58" r="3" fill="#ffffff" />
  <circle cx="70" cy="58" r="3" fill="#ffffff" />
  <text x="60" y="108" text-anchor="middle" font-family="monospace" font-size="12" fill="#f5f3ff">MOCK</text>
</svg>
`);

export function buildMockAssetDescriptors(): AavegotchiAssetDescriptor[] {
  const [diamond] = MOCK_AAVEGOTCHI_CONTRACT_REFERENCES;

  return [
    {
      assetId: `ghost-avatar-sample-${AAVEGOTCHI_SAMPLE_TOKEN_IDS[0]}`,
      label: `Official sample gotchi #${AAVEGOTCHI_SAMPLE_TOKEN_IDS[0]}`,
      assetType: "avatar-svg",
      mimeType: "image/svg+xml",
      uri: undefined,
      contract: diamond,
      source: DOCS_SOURCE,
      canonical: true,
      historical: false
    },
    {
      assetId: `wearable-${AAVEGOTCHI_SAMPLE_WEARABLES[0].itemId}`,
      label: AAVEGOTCHI_SAMPLE_WEARABLES[0].name,
      assetType: "wearable-svg",
      mimeType: "image/svg+xml",
      uri: undefined,
      contract: diamond,
      source: DOCS_SOURCE,
      canonical: true,
      historical: true
    },
    {
      assetId: `wearable-${AAVEGOTCHI_SAMPLE_WEARABLES[1].itemId}`,
      label: AAVEGOTCHI_SAMPLE_WEARABLES[1].name,
      assetType: "wearable-svg",
      mimeType: "image/svg+xml",
      uri: undefined,
      contract: diamond,
      source: DOCS_SOURCE,
      canonical: true,
      historical: true
    },
    {
      assetId: `wearable-${AAVEGOTCHI_SAMPLE_WEARABLES[2].itemId}`,
      label: AAVEGOTCHI_SAMPLE_WEARABLES[2].name,
      assetType: "wearable-svg",
      mimeType: "image/svg+xml",
      uri: undefined,
      contract: diamond,
      source: DOCS_SOURCE,
      canonical: true,
      historical: false
    },
    {
      assetId: "ghost-avatar-placeholder-fallback",
      label: "Local placeholder fallback",
      assetType: "avatar-svg",
      mimeType: "image/svg+xml",
      uri: LOCAL_FALLBACK_GOTCHI_SVG,
      contract: diamond,
      source: DOCS_SOURCE,
      canonical: false,
      historical: false
    }
  ];
}

export function buildMockModifiers(): GhostModifier[] {
  return [
    {
      modifierId: "rarity-bonus",
      label: "Rare profile alignment",
      value: 14,
      unit: "flat",
      appliesTo: "rarity",
      sourceLabel: "Wearable bonus",
      tagId: "seer-kit",
      slotId: "head",
      traitKey: "modifiedRarityScore"
    },
    {
      modifierId: "quest-bond",
      label: "Ritual resonance",
      value: 8,
      unit: "percent",
      appliesTo: "quest",
      sourceLabel: "Season node bonus",
      tagId: "ritual",
      traitKey: "kinship"
    },
    {
      modifierId: "season-pass",
      label: "Seasonal scout bonus",
      value: 12,
      unit: "percent",
      appliesTo: "season",
      sourceLabel: "Base-era body set",
      tagId: "seasonal",
      slotId: "body",
      traitKey: "experience"
    }
  ];
}

export function buildMockItems(): GhostItem[] {
  const assets = buildMockAssetDescriptors();
  const modifiers = buildMockModifiers();

  return [
    {
      itemId: "sample-wizard-hat",
      name: "Common Wizard Hat",
      description: "Official Aavegotchi wearable from the Wizard set, rendered from the Base Diamond item SVG.",
      category: "wearable",
      rarity: "common",
      slotId: "head",
      aavegotchiWearableId: 60,
      equipped: true,
      modifiers: [modifiers[0]],
      assets: [assets[1]],
      sources: [WEARABLES_WIKI_SOURCE, DOCS_SOURCE],
      tags: ["ritual", "survey"],
      questKinds: ["spectral-survey", "ritual-activation"]
    },
    {
      itemId: "sample-eth-logo-glasses",
      name: "ETH Logo Glasses",
      description: "Official Aavegotchi wearable from the Ethereum-themed set, using contract item SVG rendering.",
      category: "wearable",
      rarity: "common",
      slotId: "eyes",
      aavegotchiWearableId: 36,
      equipped: true,
      modifiers: [],
      assets: [assets[2]],
      sources: [WEARABLES_WIKI_SOURCE, DOCS_SOURCE],
      tags: ["insight", "lore"],
      questKinds: ["lore-fragment", "spectral-survey"]
    },
    {
      itemId: "sample-based-shirt",
      name: "Based Shirt",
      description: "Official Base-era wearable used as a canonical body-item preview.",
      category: "wearable",
      rarity: "common",
      slotId: "body",
      aavegotchiWearableId: 418,
      equipped: false,
      modifiers: [modifiers[1], modifiers[2]],
      assets: [assets[3]],
      sources: [WEARABLES_WIKI_SOURCE, DOCS_SOURCE, WIKI_SOURCE],
      tags: ["seasonal", "base-scout"],
      questKinds: ["seasonal", "revisit-bond"]
    }
  ];
}

export function buildMockLoadout(): GhostLoadout {
  const items = buildMockItems();

  return {
    loadoutId: "loadout-mock-haunt-alpha",
    label: "Haunt Alpha",
    setBonusLabel: "Spectral set bonus pending live wearable set validation.",
    slots: [
      { slotId: "head", label: "Head", equippedItemId: items[0].itemId, equippedItemName: items[0].name },
      { slotId: "eyes", label: "Eyes", equippedItemId: items[1].itemId, equippedItemName: items[1].name },
      { slotId: "body", label: "Body", equippedItemId: null, equippedItemName: null },
      { slotId: "handLeft", label: "Hand L", equippedItemId: null, equippedItemName: null },
      { slotId: "handRight", label: "Hand R", equippedItemId: null, equippedItemName: null },
      { slotId: "pet", label: "Pet", equippedItemId: null, equippedItemName: null, locked: true }
    ],
    equippedItemIds: items.filter((item) => item.equipped).map((item) => item.itemId),
    setTags: ["seer-kit", "ritual"],
    activeModifierIds: items.flatMap((item) => item.modifiers.map((modifier) => modifier.modifierId))
  };
}

export function buildMockTraitSet(): GhostTraitSet {
  return {
    energy: 72,
    aggression: 41,
    spookiness: 88,
    brainSize: 64,
    eyeShape: 94,
    eyeColor: 79,
    baseRarityScore: 612,
    modifiedRarityScore: 648,
    level: 19,
    experience: 2840,
    kinship: 137
  };
}

export function buildMockRank(): GhostRank {
  return {
    rankId: "spectral-pathfinder",
    label: "Spectral Pathfinder",
    ordinal: 3,
    description: "Mock rank scaffold for future kinship / XP / rarity semantics.",
    accentHex: "#a855f7",
    thresholdXp: 2500,
    badgeLabel: "Haunt II scout"
  };
}

export function buildMockBondState(): GhostBondState {
  return {
    bondId: "bond-rift-03",
    label: "Riftbound",
    bondLevel: 3,
    kinship: 137,
    streakDays: 5,
    lastCheckInAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    trustScore: 82,
    nextCheckInAt: new Date(Date.now() + 1000 * 60 * 20).toISOString(),
    cooldownMinutes: 45,
    ritualChargeCount: 2,
    revisitWindowHours: 24,
    title: "Shrinewalker",
    badges: ["Kinship streak", "Survey ready"]
  };
}

export function buildMockAvatarRenderState(): GhostAvatarRenderState {
  return {
    renderer: "source-svg",
    status: "ready",
    mode: "source-backed",
    label: "Official sample avatar placeholder",
    sourceLabel: "Aavegotchi Base Diamond sample token",
    svgDataUri: LOCAL_FALLBACK_GOTCHI_SVG,
    imageUrl: LOCAL_FALLBACK_GOTCHI_SVG,
    markerPreviewUrl: LOCAL_FALLBACK_GOTCHI_SVG,
    assets: [buildMockAssetDescriptors()[0]],
    notes: "Falls back to local placeholder only when official contract rendering is unavailable."
  };
}

export function buildMockGhostIdentity(walletAddress?: string | null, nickname?: string | null): GhostIdentity {
  return {
    ghostId: "ghost-mock-aavegotchi-001",
    walletAddress: walletAddress ?? "0x5f9c57c2cb7f1d72b3d0aa23f35f0d5dbf012001",
    displayName: nickname ? `${nickname}'s placeholder gotchi` : "Official sample gotchi",
    sourceLabel: "Source-backed placeholder",
    chainId: 8453,
    tokenId: AAVEGOTCHI_SAMPLE_TOKEN_IDS[0],
    hauntId: 1,
    collateralAddress: null,
    traits: buildMockTraitSet(),
    rank: buildMockRank(),
    bond: buildMockBondState(),
    loadout: buildMockLoadout(),
    avatar: buildMockAvatarRenderState(),
    sources: [SUBGRAPH_SOURCE, DOCS_SOURCE, WIKI_SOURCE],
    title: "Shrinewalker",
    badges: ["Haunt II scout", "Base ritualist"],
    activeModifierSummary: ["Seer kit active", "Ritual resonance +8%", "Seasonal scout bonus +12%"]
  };
}

export function buildMockQuestMetadata(): GhostQuestMetadata[] {
  const modifiers = buildMockModifiers();

  return [
    {
      questId: "ghost-quest-echo-hunt",
      label: "Echo Hunt",
      questKind: "spectral-survey",
      zoneId: "zone-mock-echo",
      seasonTag: "Haunt of Echoes",
      ghostRankRequirement: "Spectral Pathfinder",
      ritualAffinity: "Mirror Wells",
      bondImpactLabel: "+Kinship when completed with check-in streak",
      modifiers: [modifiers[1]],
      sources: [SUBGRAPH_SOURCE, APP_SOURCE],
      recommendationLabel: "Strong trait fit for survey routes",
      traitFocus: ["brainSize", "eyeShape"],
      minimumTraitScore: 66,
      requiredLoadoutTags: ["survey", "insight"],
      recommendedWearableSlots: ["head", "eyes"],
      ritualNodeId: "ritual-mirror-well",
      loreFragmentIds: ["lore-fragment-haunt-note"]
    },
    {
      questId: "ghost-quest-bazaar-scan",
      label: "Baazaar Scan",
      questKind: "ritual-activation",
      zoneId: "zone-mock-thread",
      seasonTag: "Wardrobe Week",
      ghostRankRequirement: "Any",
      ritualAffinity: "Wardrobe Shrines",
      bondImpactLabel: "+Rarity preview only (mock)",
      modifiers: [modifiers[1]],
      sources: [BAAZAAR_SOURCE, APP_SOURCE],
      recommendationLabel: "Needs ritual loadout tags",
      traitFocus: ["kinship", "energy"],
      minimumTraitScore: 62,
      requiredLoadoutTags: ["ritual", "seer-kit"],
      recommendedWearableSlots: ["head", "body"],
      ritualNodeId: "ritual-wardrobe-altar"
    },
    {
      questId: "ghost-quest-shrine-discovery",
      label: "Shrine Discovery",
      questKind: "shrine-discovery",
      zoneId: "zone-mock-echo",
      seasonTag: "Shrine Week",
      ghostRankRequirement: "Spectral Pathfinder",
      ritualAffinity: "Hidden chapels",
      bondImpactLabel: "+3 kinship if completed after a discovery pulse",
      modifiers: [modifiers[1]],
      sources: [SUBGRAPH_SOURCE, WIKI_SOURCE],
      recommendationLabel: "Discovery route",
      traitFocus: ["spookiness", "energy"],
      minimumTraitScore: 64,
      requiredLoadoutTags: ["ritual", "warded"],
      recommendedWearableSlots: ["head", "eyes"],
      ritualNodeId: "ritual-hidden-shrine",
      loreFragmentIds: ["lore-fragment-hidden-shrine"],
      hiddenUntilDiscovered: true
    },
    {
      questId: "ghost-quest-revisit-bond",
      label: "Revisit Bond Walk",
      questKind: "revisit-bond",
      zoneId: "zone-mock-thread",
      seasonTag: "Kinship Loop",
      ghostRankRequirement: "Any",
      ritualAffinity: "Return path",
      bondImpactLabel: "+5 kinship on revisit streak",
      modifiers: [modifiers[1]],
      sources: [APP_SOURCE],
      recommendationLabel: "Best with repeat streak",
      traitFocus: ["kinship", "aggression"],
      minimumTraitScore: 70,
      requiredLoadoutTags: ["kinship", "warded"],
      recommendedWearableSlots: ["body"]
    },
    {
      questId: "ghost-quest-seasonal-signal",
      label: "Seasonal Signal",
      questKind: "seasonal",
      zoneId: "zone-mock-thread",
      seasonTag: "Base Resonance",
      ghostRankRequirement: "Spectral Pathfinder",
      ritualAffinity: "Signal towers",
      bondImpactLabel: "+Season XP and title progress",
      modifiers: [modifiers[2]],
      sources: [APP_SOURCE, BAAZAAR_SOURCE],
      recommendationLabel: "Best for Base scout loadouts",
      traitFocus: ["modifiedRarityScore", "experience"],
      minimumTraitScore: 72,
      requiredLoadoutTags: ["seasonal", "base-scout"],
      recommendedWearableSlots: ["body"],
      seasonalEventId: "ghost-event-season-rollover"
    },
    {
      questId: "ghost-quest-lore-fragment",
      label: "Lore Fragment Sweep",
      questKind: "lore-fragment",
      zoneId: "zone-mock-echo",
      seasonTag: "Codex Drift",
      ghostRankRequirement: "Any",
      ritualAffinity: "Glyph traces",
      bondImpactLabel: "+Unlocks hidden lore fragment",
      modifiers: [],
      sources: [WIKI_SOURCE, APP_SOURCE],
      recommendationLabel: "Requires insight tags",
      traitFocus: ["brainSize", "eyeColor"],
      minimumTraitScore: 60,
      requiredLoadoutTags: ["insight", "lore"],
      recommendedWearableSlots: ["eyes"],
      loreFragmentIds: ["lore-fragment-geist-signal"]
    }
  ];
}

export function buildMockRitualNodes(): RitualNode[] {
  return [
    {
      nodeId: "ritual-mirror-well",
      label: "Mirror Well",
      description: "Check-in ritual node scaffold for future location-bound ghost interactions.",
      zoneId: "zone-mock-echo",
      position: { latitude: 49.7487, longitude: 13.3772 },
      state: "available",
      kind: "check-in",
      discovered: true,
      hiddenUntilDiscovered: false,
      cooldownEndsAt: null,
      actionRadiusMeters: 120,
      rewardLabel: "+2 kinship · +80 season XP",
      questIds: ["ghost-quest-echo-hunt", "ghost-quest-lore-fragment"]
    },
    {
      nodeId: "ritual-wardrobe-altar",
      label: "Wardrobe Altar",
      description: "Deferred ghost equipment sync point.",
      zoneId: "zone-mock-thread",
      position: { latitude: 49.7468, longitude: 13.3801 },
      state: "charging",
      kind: "survey",
      discovered: true,
      hiddenUntilDiscovered: false,
      cooldownEndsAt: null,
      actionRadiusMeters: 110,
      rewardLabel: "+ritual modifier sync",
      questIds: ["ghost-quest-bazaar-scan", "ghost-quest-seasonal-signal"]
    },
    {
      nodeId: "ritual-hidden-shrine",
      label: "Hidden Shrine",
      description: "A locked shrine that reveals lore pings after discovery.",
      zoneId: "zone-mock-echo",
      position: { latitude: 49.7502, longitude: 13.3747 },
      state: "cooldown",
      kind: "shrine",
      discovered: false,
      hiddenUntilDiscovered: true,
      cooldownEndsAt: new Date(Date.now() + 1000 * 60 * 35).toISOString(),
      actionRadiusMeters: 95,
      rewardLabel: "+3 bond · unlock shrine lore",
      questIds: ["ghost-quest-shrine-discovery"]
    }
  ];
}

export function buildMockGhostZones(): GhostZone[] {
  return [
    {
      zoneId: "zone-mock-echo",
      label: "Echo Quarter",
      overlayMode: "ambient",
      resonanceScore: 74,
      position: { latitude: 49.7487, longitude: 13.3772 },
      ritualNodes: [
        buildMockRitualNodes()[0],
        buildMockRitualNodes()[2]
      ],
      radiusMeters: 165,
      discovered: true,
      hiddenMarkerLabel: "Echo anchor",
      questIds: ["ghost-quest-echo-hunt", "ghost-quest-lore-fragment", "ghost-quest-shrine-discovery"],
      seasonalEventIds: ["ghost-event-season-rollover"],
      loreFragmentIds: ["lore-fragment-haunt-note", "lore-fragment-hidden-shrine"]
    },
    {
      zoneId: "zone-mock-thread",
      label: "Thread Market",
      overlayMode: "focused",
      resonanceScore: 58,
      position: { latitude: 49.7468, longitude: 13.3801 },
      ritualNodes: buildMockRitualNodes().slice(1, 2),
      radiusMeters: 150,
      discovered: true,
      hiddenMarkerLabel: "Market resonance",
      questIds: ["ghost-quest-bazaar-scan", "ghost-quest-revisit-bond", "ghost-quest-seasonal-signal"],
      seasonalEventIds: ["ghost-event-wardrobe-drop"],
      loreFragmentIds: ["lore-fragment-geist-signal"]
    }
  ];
}

export function buildMockSeasonProgress(): GhostSeasonProgress {
  return {
    seasonId: "season-haunt-of-echoes",
    label: "Haunt of Echoes",
    chapter: "Chapter II",
    progressPercent: 54,
    nextMilestoneLabel: "Unlock source-backed ritual badges",
    completedMilestones: 4,
    totalMilestones: 7,
    sources: [APP_SOURCE, SUBGRAPH_SOURCE],
    xpLabel: "Season XP",
    xpValue: 540,
    xpGoal: 1000,
    bondProgressPercent: 62,
    title: "Echo Runner",
    badges: ["Season Sigil", "Ritual streak"],
    leaderboardSeasonKey: "haunt-of-echoes-s1",
    leaderboardScore: 540
  };
}

export function buildMockOverlayPreferences(): GhostOverlayPreferences {
  return {
    overlayMode: "ambient",
    showRitualNodes: true,
    showQuestResidue: true,
    showSeasonSignals: true,
    showLorePings: true,
    showGhostMarkers: true,
    showHauntedZones: true,
    showHiddenSignals: true
  };
}

export function buildMockLoreFragments(): GhostLoreFragment[] {
  return [
    {
      fragmentId: "lore-fragment-haunt-note",
      title: "A note from Haunt One",
      excerpt: "Canonical lore and codex hooks will attach here once official fragments are mapped.",
      chapter: "Origins",
      unlocked: true,
      sources: [WIKI_SOURCE],
      questId: "ghost-quest-lore-fragment",
      zoneId: "zone-mock-echo",
      position: { latitude: 49.7494, longitude: 13.3765 },
      hiddenUntilDiscovered: false
    },
    {
      fragmentId: "lore-fragment-geist-signal",
      title: "Geist Signal",
      excerpt: "Scaffold entry for Geist-era ghost progression and onchain member events.",
      chapter: "Migration",
      unlocked: false,
      sources: [APP_SOURCE],
      questId: "ghost-quest-lore-fragment",
      zoneId: "zone-mock-thread",
      position: { latitude: 49.7458, longitude: 13.3812 },
      hiddenUntilDiscovered: true
    },
    {
      fragmentId: "lore-fragment-hidden-shrine",
      title: "Hidden Shrine Whisper",
      excerpt: "A sealed whisper that only appears after a successful shrine revisit.",
      chapter: "Shrines",
      unlocked: false,
      sources: [WIKI_SOURCE, APP_SOURCE],
      questId: "ghost-quest-shrine-discovery",
      zoneId: "zone-mock-echo",
      position: { latitude: 49.7502, longitude: 13.3747 },
      hiddenUntilDiscovered: true
    }
  ];
}

export function buildMockEvents(): GhostEvent[] {
  return [
    {
      eventId: "ghost-event-season-rollover",
      label: "Season rollover",
      description: "Future live source will come from season or AGC progression endpoints.",
      startsAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
      endsAt: new Date(Date.now() + 1000 * 60 * 60 * 8).toISOString(),
      state: "live",
      sources: [APP_SOURCE, SUBGRAPH_SOURCE],
      position: { latitude: 49.7478, longitude: 13.3788 },
      markerKind: "seasonal",
      discovered: true,
      zoneId: "zone-mock-thread",
      questIds: ["ghost-quest-seasonal-signal"],
      rewardLabel: "+leaderboard score"
    },
    {
      eventId: "ghost-event-wardrobe-drop",
      label: "Wardrobe drop",
      description: "Placeholder for future Baazaar and wearable release windows.",
      startsAt: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
      endsAt: null,
      state: "upcoming",
      sources: [BAAZAAR_SOURCE],
      position: { latitude: 49.7462, longitude: 13.3796 },
      markerKind: "seasonal",
      discovered: true,
      zoneId: "zone-mock-thread",
      questIds: ["ghost-quest-bazaar-scan"],
      rewardLabel: "Wearable unlock window"
    }
  ];
}
