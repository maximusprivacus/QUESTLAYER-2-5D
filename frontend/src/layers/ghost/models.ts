import type { Coordinates } from "../../game/types";

export type GhostSourceMode = "mock" | "source-backed" | "live-ready";
export type GhostResourceStatus = "disabled" | "loading" | "empty" | "ready" | "error";
export type GhostRarityTier =
  | "common"
  | "uncommon"
  | "rare"
  | "legendary"
  | "mythical"
  | "godlike";
export type GhostWearableCategory =
  | "wearable"
  | "consumable"
  | "badge"
  | "forge"
  | "seasonal"
  | "lore";
export type GhostOverlayMode = "disabled" | "ambient" | "focused";
export type GhostTraitKey =
  | "energy"
  | "aggression"
  | "spookiness"
  | "brainSize"
  | "eyeShape"
  | "eyeColor"
  | "level"
  | "experience"
  | "kinship"
  | "baseRarityScore"
  | "modifiedRarityScore";
export type GhostQuestKind =
  | "spectral-survey"
  | "shrine-discovery"
  | "ritual-activation"
  | "revisit-bond"
  | "seasonal"
  | "lore-fragment";
export type GhostPoiKind = "ghost" | "ritual" | "seasonal" | "hidden" | "lore";

export interface GhostResource<T> {
  status: GhostResourceStatus;
  mode: GhostSourceMode;
  data: T | null;
  message?: string;
  updatedAt?: string;
}

export interface AavegotchiSourceReference {
  sourceId: string;
  label: string;
  sourceType: "docs" | "wiki" | "blog" | "app" | "repo" | "contracts" | "subgraph";
  canonical: boolean;
  url: string;
  notes?: string;
  chainId?: number;
}

export interface AavegotchiContractReference {
  contractId: string;
  label: string;
  chainId: number;
  chainName: string;
  address: string;
  contractName: string;
  facetName?: string;
  explorerUrl?: string;
  source: AavegotchiSourceReference;
}

export interface AavegotchiAssetDescriptor {
  assetId: string;
  label: string;
  assetType: "avatar-svg" | "wearable-svg" | "icon" | "badge" | "frame";
  mimeType: string;
  uri?: string;
  contract?: AavegotchiContractReference;
  source: AavegotchiSourceReference;
  canonical?: boolean;
  historical?: boolean;
}

export interface AavegotchiAvatarPreviewInput {
  tokenId?: string | null;
  hauntId?: number | null;
  collateralAddress?: string | null;
  numericTraits: [number, number, number, number, number, number];
  equippedWearables: number[];
}

export interface GhostModifier {
  modifierId: string;
  label: string;
  value: number;
  unit: "flat" | "percent" | "tier";
  appliesTo: "kinship" | "xp" | "rarity" | "quest" | "ritual" | "season";
  sourceLabel: string;
  tagId?: string | null;
  slotId?: string | null;
  traitKey?: GhostTraitKey | null;
}

export interface GhostRank {
  rankId: string;
  label: string;
  ordinal: number;
  description: string;
  accentHex: string;
  thresholdXp: number;
  badgeLabel?: string | null;
}

export interface GhostBondState {
  bondId: string;
  label: string;
  bondLevel: number;
  kinship: number;
  streakDays: number;
  lastCheckInAt: string | null;
  trustScore: number;
  nextCheckInAt?: string | null;
  cooldownMinutes?: number;
  ritualChargeCount?: number;
  revisitWindowHours?: number;
  title?: string | null;
  badges?: string[];
}

export interface GhostTraitSet {
  energy: number;
  aggression: number;
  spookiness: number;
  brainSize: number;
  eyeShape: number;
  eyeColor: number;
  baseRarityScore: number;
  modifiedRarityScore: number;
  level: number;
  experience: number;
  kinship: number;
}

export interface GhostItem {
  itemId: string;
  name: string;
  description: string;
  category: GhostWearableCategory;
  rarity: GhostRarityTier;
  slotId?: string | null;
  aavegotchiWearableId?: number | null;
  equipped?: boolean;
  modifiers: GhostModifier[];
  assets: AavegotchiAssetDescriptor[];
  sources: AavegotchiSourceReference[];
  tags?: string[];
  questKinds?: GhostQuestKind[];
}

export interface GhostWearableSlot {
  slotId: string;
  label: string;
  equippedItemId?: string | null;
  equippedItemName?: string | null;
  locked?: boolean;
}

export interface GhostLoadout {
  loadoutId: string;
  label: string;
  setBonusLabel?: string | null;
  slots: GhostWearableSlot[];
  equippedItemIds: string[];
  setTags?: string[];
  activeModifierIds?: string[];
}

export interface GhostAvatarRenderState {
  renderer: "mock-card" | "source-svg" | "contract-svg" | "subgraph-preview";
  status: GhostResourceStatus;
  mode: GhostSourceMode;
  label: string;
  sourceLabel: string;
  markerPreviewUrl?: string | null;
  svgDataUri?: string | null;
  imageUrl?: string | null;
  assets: AavegotchiAssetDescriptor[];
  notes?: string;
}

export interface GhostQuestMetadata {
  questId: string;
  label: string;
  coreQuestId?: string | null;
  zoneId?: string | null;
  questKind?: GhostQuestKind;
  seasonTag?: string | null;
  ghostRankRequirement?: string | null;
  ritualAffinity?: string | null;
  bondImpactLabel?: string | null;
  modifiers: GhostModifier[];
  sources: AavegotchiSourceReference[];
  recommendationLabel?: string | null;
  traitFocus?: GhostTraitKey[];
  minimumTraitScore?: number | null;
  requiredLoadoutTags?: string[];
  recommendedWearableSlots?: string[];
  ritualNodeId?: string | null;
  seasonalEventId?: string | null;
  loreFragmentIds?: string[];
  hiddenUntilDiscovered?: boolean;
}

export interface RitualNode {
  nodeId: string;
  label: string;
  description: string;
  zoneId?: string | null;
  position: Coordinates;
  state: "available" | "charging" | "cooldown";
  kind?: "check-in" | "survey" | "shrine";
  discovered?: boolean;
  hiddenUntilDiscovered?: boolean;
  cooldownEndsAt?: string | null;
  actionRadiusMeters?: number | null;
  rewardLabel?: string | null;
  questIds?: string[];
}

export interface GhostZone {
  zoneId: string;
  label: string;
  overlayMode: GhostOverlayMode;
  ritualNodes: RitualNode[];
  resonanceScore: number;
  position: Coordinates;
  radiusMeters?: number;
  discovered?: boolean;
  hiddenMarkerLabel?: string | null;
  questIds?: string[];
  seasonalEventIds?: string[];
  loreFragmentIds?: string[];
}

export interface GhostSeasonProgress {
  seasonId: string;
  label: string;
  chapter: string;
  progressPercent: number;
  nextMilestoneLabel: string;
  completedMilestones: number;
  totalMilestones: number;
  sources: AavegotchiSourceReference[];
  xpLabel?: string;
  xpValue?: number;
  xpGoal?: number;
  bondProgressPercent?: number;
  title?: string | null;
  badges?: string[];
  leaderboardSeasonKey?: string | null;
  leaderboardScore?: number | null;
}

export interface GhostOverlayPreferences {
  overlayMode: GhostOverlayMode;
  showRitualNodes: boolean;
  showQuestResidue: boolean;
  showSeasonSignals: boolean;
  showLorePings: boolean;
  showGhostMarkers?: boolean;
  showHauntedZones?: boolean;
  showHiddenSignals?: boolean;
}

export interface GhostLoreFragment {
  fragmentId: string;
  title: string;
  excerpt: string;
  chapter: string;
  unlocked: boolean;
  sources: AavegotchiSourceReference[];
  questId?: string | null;
  zoneId?: string | null;
  position?: Coordinates;
  hiddenUntilDiscovered?: boolean;
}

export interface GhostEvent {
  eventId: string;
  label: string;
  description: string;
  startsAt: string;
  endsAt?: string | null;
  state: "upcoming" | "live" | "resolved";
  sources: AavegotchiSourceReference[];
  position?: Coordinates;
  markerKind?: GhostPoiKind;
  discovered?: boolean;
  zoneId?: string | null;
  questIds?: string[];
  rewardLabel?: string | null;
}

export interface GhostIdentity {
  ghostId: string;
  walletAddress: string;
  displayName: string;
  sourceLabel: string;
  chainId: number;
  tokenId?: string | null;
  hauntId?: number | null;
  collateralAddress?: string | null;
  traits: GhostTraitSet;
  rank: GhostRank;
  bond: GhostBondState;
  loadout: GhostLoadout;
  avatar: GhostAvatarRenderState;
  sources: AavegotchiSourceReference[];
  title?: string | null;
  badges?: string[];
  activeModifierSummary?: string[];
}

export interface GhostQuestCompatibility {
  questId: string;
  title: string;
  zoneId: string;
  questKind: GhostQuestKind;
  seasonTag?: string | null;
  recommendationScore: number;
  recommendationLabel: string;
  recommended: boolean;
  gateStatus: "open" | "trait-blocked" | "loadout-blocked" | "bond-blocked";
  gateReason?: string | null;
  traitHighlights: string[];
  modifierHighlights: string[];
  requiredLoadoutTags: string[];
  matchedLoadoutTags: string[];
  ritualNodeId?: string | null;
  seasonalEventId?: string | null;
  loreFragmentIds: string[];
  bondDelta: number;
  xpDelta: number;
}

export interface GhostMapPoi {
  poiId: string;
  label: string;
  subtitle: string;
  kind: GhostPoiKind;
  position: Coordinates;
  zoneId?: string | null;
  discovered: boolean;
  hidden: boolean;
  stateLabel: string;
  accentHex: string;
  imageUrl?: string | null;
  sourceLabel: string;
  questIds: string[];
  ritualNodeId?: string | null;
}

export interface GhostMapZoneOverlay {
  zoneId: string;
  label: string;
  position: Coordinates;
  radiusMeters: number;
  resonanceScore: number;
  discovered: boolean;
  active: boolean;
  accentHex: string;
  questIds: string[];
}

export interface GhostMapOverlayState {
  zones: GhostMapZoneOverlay[];
  pois: GhostMapPoi[];
  selectedPoiId: string | null;
  selectedPoi: GhostMapPoi | null;
}

export interface GhostProfileSummary {
  title: string;
  badges: string[];
  topModifiers: string[];
  loadoutTags: string[];
  recommendedQuestIds: string[];
  bondLabel: string;
  seasonLabel?: string | null;
  nextCheckInLabel?: string | null;
}

export interface GhostRitualInteractionState {
  nodeId: string;
  distanceMeters: number | null;
  canCheckIn: boolean;
  cooldownActive: boolean;
  label: string;
  message: string;
}
