import type { QuestSummary, ZoneSummary, Coordinates } from "../../game/types";
import { distanceMeters } from "../../utils/geo";
import type {
  GhostBondState,
  GhostEvent,
  GhostIdentity,
  GhostItem,
  GhostLoadout,
  GhostLoreFragment,
  GhostMapOverlayState,
  GhostMapPoi,
  GhostMapZoneOverlay,
  GhostOverlayPreferences,
  GhostPoiKind,
  GhostProfileSummary,
  GhostQuestCompatibility,
  GhostQuestKind,
  GhostQuestMetadata,
  GhostSeasonProgress,
  GhostTraitKey,
  GhostTraitSet,
  GhostZone,
  RitualNode,
  GhostRitualInteractionState
} from "./models";

interface BuildIntegratedGhostQuestDataInput {
  coreQuests: QuestSummary[];
  coreZones: ZoneSummary[];
  metadataTemplates?: GhostQuestMetadata[] | null;
  identity: GhostIdentity | null;
  items: GhostItem[];
  loadout: GhostLoadout | null;
  bond: GhostBondState | null;
  season: GhostSeasonProgress | null;
  ritualNodes: RitualNode[];
  lore: GhostLoreFragment[];
  events: GhostEvent[];
}

interface BuildGhostQuestCompatibilitiesInput {
  coreQuests: QuestSummary[];
  metadata: GhostQuestMetadata[];
  identity: GhostIdentity | null;
  items: GhostItem[];
  loadout: GhostLoadout | null;
  bond: GhostBondState | null;
  season: GhostSeasonProgress | null;
}

interface BuildGhostMapOverlayInput {
  ghostZones: GhostZone[];
  ritualNodes: RitualNode[];
  lore: GhostLoreFragment[];
  events: GhostEvent[];
  identity: GhostIdentity | null;
  overlayPreferences: GhostOverlayPreferences | null;
  selectedPoiId: string | null;
}

interface ApplyGhostQuestCompletionInput {
  questId: string;
  compatibilities: GhostQuestCompatibility[];
  bond: GhostBondState | null;
  season: GhostSeasonProgress | null;
  lore: GhostLoreFragment[];
}

interface ApplyGhostRitualCheckInInput {
  nodeId: string;
  bond: GhostBondState | null;
  ritualNodes: RitualNode[];
  season: GhostSeasonProgress | null;
  lore: GhostLoreFragment[];
  events: GhostEvent[];
}

const QUEST_KIND_ORDER: GhostQuestKind[] = [
  "spectral-survey",
  "shrine-discovery",
  "ritual-activation",
  "revisit-bond",
  "seasonal",
  "lore-fragment"
];

const TRAIT_RULES: Record<
  GhostQuestKind,
  Array<{ key: GhostTraitKey; min: number; weight: number; label: string }>
> = {
  "spectral-survey": [
    { key: "brainSize", min: 60, weight: 0.55, label: "Sharp focus" },
    { key: "eyeShape", min: 70, weight: 0.45, label: "Survey sight" }
  ],
  "shrine-discovery": [
    { key: "spookiness", min: 68, weight: 0.7, label: "Haunted resonance" },
    { key: "energy", min: 54, weight: 0.3, label: "Discovery pace" }
  ],
  "ritual-activation": [
    { key: "kinship", min: 110, weight: 0.7, label: "Bond charge" },
    { key: "energy", min: 58, weight: 0.3, label: "Ritual spark" }
  ],
  "revisit-bond": [
    { key: "kinship", min: 120, weight: 0.65, label: "Companion bond" },
    { key: "aggression", min: 34, weight: 0.35, label: "Repeat drive" }
  ],
  seasonal: [
    { key: "modifiedRarityScore", min: 620, weight: 0.6, label: "Seasonal rarity" },
    { key: "experience", min: 2000, weight: 0.4, label: "Season XP" }
  ],
  "lore-fragment": [
    { key: "brainSize", min: 58, weight: 0.5, label: "Lore insight" },
    { key: "eyeColor", min: 65, weight: 0.5, label: "Glyph attunement" }
  ]
};

const LOADOUT_TAGS_BY_KIND: Record<GhostQuestKind, string[]> = {
  "spectral-survey": ["survey", "insight"],
  "shrine-discovery": ["ritual", "warded"],
  "ritual-activation": ["ritual", "seer-kit"],
  "revisit-bond": ["kinship", "warded"],
  seasonal: ["seasonal", "base-scout"],
  "lore-fragment": ["insight", "lore"]
};

const BOND_DELTA_BY_KIND: Record<GhostQuestKind, number> = {
  "spectral-survey": 2,
  "shrine-discovery": 3,
  "ritual-activation": 4,
  "revisit-bond": 5,
  seasonal: 2,
  "lore-fragment": 3
};

const XP_DELTA_BY_KIND: Record<GhostQuestKind, number> = {
  "spectral-survey": 40,
  "shrine-discovery": 30,
  "ritual-activation": 45,
  "revisit-bond": 35,
  seasonal: 55,
  "lore-fragment": 25
};

function normalizeTraitValue(key: GhostTraitKey, traits: GhostTraitSet) {
  const raw = getTraitValue(traits, key);
  if (key === "experience") {
    return Math.min(100, raw / 40);
  }
  if (key === "modifiedRarityScore" || key === "baseRarityScore") {
    return Math.min(100, raw / 8);
  }
  if (key === "level") {
    return Math.min(100, raw * 5);
  }
  return Math.max(0, Math.min(100, raw));
}

function getTraitValue(traits: GhostTraitSet, key: GhostTraitKey) {
  switch (key) {
    case "energy":
      return traits.energy;
    case "aggression":
      return traits.aggression;
    case "spookiness":
      return traits.spookiness;
    case "brainSize":
      return traits.brainSize;
    case "eyeShape":
      return traits.eyeShape;
    case "eyeColor":
      return traits.eyeColor;
    case "level":
      return traits.level;
    case "experience":
      return traits.experience;
    case "kinship":
      return traits.kinship;
    case "baseRarityScore":
      return traits.baseRarityScore;
    case "modifiedRarityScore":
      return traits.modifiedRarityScore;
    default:
      return 0;
  }
}

function formatRelativeTime(value?: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return null;
  }

  const deltaMinutes = Math.round((timestamp - Date.now()) / 60_000);
  if (deltaMinutes <= 0) {
    return "ready now";
  }
  if (deltaMinutes < 60) {
    return `${deltaMinutes}m`;
  }
  const hours = Math.round(deltaMinutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }
  return `${Math.round(hours / 24)}d`;
}

function buildFallbackQuestKind(quest: QuestSummary, index: number): GhostQuestKind {
  if (quest.questCategory === "money") {
    return "seasonal";
  }
  if (quest.requiredConfirmation === "SCAN_QR") {
    return "ritual-activation";
  }
  if (quest.requiredConfirmation === "PHOTO") {
    return "spectral-survey";
  }
  if (quest.requiredConfirmation === "QUESTION") {
    return index % 2 === 0 ? "lore-fragment" : "shrine-discovery";
  }
  if (quest.requiredConfirmation === "AUTO") {
    return index % 2 === 0 ? "revisit-bond" : "shrine-discovery";
  }
  return QUEST_KIND_ORDER[index % QUEST_KIND_ORDER.length];
}

function selectTemplate(
  metadataTemplates: GhostQuestMetadata[] | null | undefined,
  kind: GhostQuestKind,
  index: number
) {
  if (!metadataTemplates?.length) {
    return null;
  }

  return (
    metadataTemplates.find((entry) => entry.questKind === kind) ??
    metadataTemplates[index % metadataTemplates.length] ??
    null
  );
}

export function collectGhostLoadoutTags(loadout: GhostLoadout | null, items: GhostItem[]) {
  const tags = new Set<string>(loadout?.setTags ?? []);
  const equippedItems = items.filter((item) => item.equipped);

  equippedItems.forEach((item) => {
    (item.tags ?? []).forEach((tag) => tags.add(tag));
  });

  const equippedSlots = new Set(equippedItems.map((item) => item.slotId).filter(Boolean));
  if (equippedSlots.has("head") && equippedSlots.has("eyes")) {
    tags.add("seer-kit");
  }
  if (equippedSlots.has("head") || equippedSlots.has("eyes")) {
    tags.add("insight");
  }
  if (equippedSlots.has("body")) {
    tags.add("base-scout");
  }
  if (equippedItems.length >= 2) {
    tags.add("warded");
  }
  if (equippedItems.some((item) => (item.tags ?? []).includes("ritual"))) {
    tags.add("kinship");
  }

  return Array.from(tags);
}

function collectEquippedModifierHighlights(items: GhostItem[]) {
  return items
    .filter((item) => item.equipped)
    .flatMap((item) =>
      item.modifiers.map((modifier) => `${modifier.label} from ${item.name}`)
    );
}

function toRecommendationLabel(score: number, gateStatus: GhostQuestCompatibility["gateStatus"]) {
  if (gateStatus !== "open") {
    return "Needs setup";
  }
  if (score >= 88) {
    return "Prime ghost match";
  }
  if (score >= 76) {
    return "Strong trait fit";
  }
  if (score >= 64) {
    return "Viable route";
  }
  return "Low affinity";
}

function buildQuestTraitHighlights(
  kind: GhostQuestKind,
  traits: GhostTraitSet | null
) {
  if (!traits) {
    return [];
  }

  return TRAIT_RULES[kind].map((rule) => `${rule.label}: ${Math.round(getTraitValue(traits, rule.key))}`);
}

export function buildHeuristicGhostQuestMetadata({
  coreQuests,
  coreZones,
  metadataTemplates,
  identity,
  items,
  loadout,
  bond,
  season,
  ritualNodes,
  lore,
  events
}: BuildIntegratedGhostQuestDataInput): GhostQuestMetadata[] {
  const loreByZone = new Map<string, GhostLoreFragment[]>();
  lore.forEach((fragment) => {
    if (!fragment.zoneId) {
      return;
    }
    const current = loreByZone.get(fragment.zoneId) ?? [];
    current.push(fragment);
    loreByZone.set(fragment.zoneId, current);
  });

  const metadata = coreQuests.map((quest, index) => {
    const fallbackKind = buildFallbackQuestKind(quest, index);
    const template = selectTemplate(metadataTemplates, fallbackKind, index);
    const questKind = template?.questKind ?? fallbackKind;
    const zoneLore = coreZones.some((zone) => zone.zoneId === quest.zoneId)
      ? loreByZone.get(quest.zoneId) ?? []
      : [];
    const linkedNode = ritualNodes[index % Math.max(1, ritualNodes.length)] ?? null;
    const linkedEvent =
      events.find((event) => event.state !== "resolved") ?? events[0] ?? null;

    return {
      questId: quest.questId,
      label: quest.title,
      coreQuestId: quest.questId,
      zoneId: quest.zoneId,
      questKind,
      seasonTag: template?.seasonTag ?? season?.label ?? linkedEvent?.label ?? null,
      ghostRankRequirement: template?.ghostRankRequirement ?? identity?.rank.label ?? "Any",
      ritualAffinity: template?.ritualAffinity ?? linkedNode?.label ?? null,
      bondImpactLabel:
        template?.bondImpactLabel ??
        `+${BOND_DELTA_BY_KIND[questKind]} kinship on completion`,
      modifiers: template?.modifiers ?? [],
      sources: template?.sources ?? [],
      recommendationLabel: template?.recommendationLabel ?? null,
      traitFocus: template?.traitFocus ?? TRAIT_RULES[questKind].map((rule) => rule.key),
      minimumTraitScore:
        template?.minimumTraitScore ??
        Math.round(
          TRAIT_RULES[questKind].reduce((sum, rule) => sum + rule.min * rule.weight, 0)
        ),
      requiredLoadoutTags:
        template?.requiredLoadoutTags?.length
          ? template.requiredLoadoutTags
          : LOADOUT_TAGS_BY_KIND[questKind],
      recommendedWearableSlots:
        template?.recommendedWearableSlots?.length
          ? template.recommendedWearableSlots
          : linkedNode?.kind === "shrine"
            ? ["head", "eyes"]
            : ["head", "body"],
      ritualNodeId: template?.ritualNodeId ?? linkedNode?.nodeId ?? null,
      seasonalEventId: template?.seasonalEventId ?? linkedEvent?.eventId ?? null,
      loreFragmentIds:
        template?.loreFragmentIds?.length
          ? template.loreFragmentIds
          : zoneLore.slice(0, 2).map((fragment) => fragment.fragmentId),
      hiddenUntilDiscovered: template?.hiddenUntilDiscovered ?? false
    } satisfies GhostQuestMetadata;
  });

  return metadata;
}

export function buildGhostQuestCompatibilities({
  coreQuests,
  metadata,
  identity,
  items,
  loadout,
  bond,
  season
}: BuildGhostQuestCompatibilitiesInput): GhostQuestCompatibility[] {
  const loadoutTags = collectGhostLoadoutTags(loadout, items);

  return metadata.map((entry) => {
    const quest = coreQuests.find((coreQuest) => coreQuest.questId === entry.questId);
    const questKind = entry.questKind ?? "spectral-survey";
    const requiredLoadoutTags = entry.requiredLoadoutTags ?? [];
    const matchedLoadoutTags = requiredLoadoutTags.filter((tag) => loadoutTags.includes(tag));
    const missingLoadoutTags = requiredLoadoutTags.filter((tag) => !loadoutTags.includes(tag));
    const traitHighlights = buildQuestTraitHighlights(questKind, identity?.traits ?? null);
    const modifierHighlights = [
      ...collectEquippedModifierHighlights(items),
      season?.title ? `Season title: ${season.title}` : null
    ].filter((value): value is string => Boolean(value)).slice(0, 3);

    const traitScore = identity?.traits
      ? TRAIT_RULES[questKind].reduce((total, rule) => {
          const normalized = normalizeTraitValue(rule.key, identity.traits);
          return total + normalized * rule.weight;
        }, 0)
      : 0;

    const bondThreshold = questKind === "revisit-bond" ? 120 : questKind === "ritual-activation" ? 110 : 0;
    let gateStatus: GhostQuestCompatibility["gateStatus"] = "open";
    let gateReason: string | null = null;

    if (traitScore < (entry.minimumTraitScore ?? 60)) {
      gateStatus = "trait-blocked";
      gateReason = `Needs stronger ${TRAIT_RULES[questKind][0]?.label.toLowerCase() ?? "trait"} score`;
    } else if (missingLoadoutTags.length > 0) {
      gateStatus = "loadout-blocked";
      gateReason = `Requires ${missingLoadoutTags.join(" + ")}`;
    } else if ((bond?.kinship ?? 0) < bondThreshold) {
      gateStatus = "bond-blocked";
      gateReason = `Needs kinship ${bondThreshold}+`;
    }

    const bonusFromTags = matchedLoadoutTags.length * 9;
    const bonusFromBond = bond ? Math.min(18, bond.streakDays * 2) : 0;
    const recommendationScore = Math.round(
      Math.max(0, Math.min(100, traitScore + bonusFromTags + bonusFromBond))
    );

    return {
      questId: entry.questId,
      title: quest?.title ?? entry.label,
      zoneId: quest?.zoneId ?? entry.zoneId ?? "",
      questKind,
      seasonTag: entry.seasonTag ?? null,
      recommendationScore,
      recommendationLabel: toRecommendationLabel(recommendationScore, gateStatus),
      recommended: gateStatus === "open" && recommendationScore >= 72,
      gateStatus,
      gateReason,
      traitHighlights,
      modifierHighlights,
      requiredLoadoutTags,
      matchedLoadoutTags,
      ritualNodeId: entry.ritualNodeId ?? null,
      seasonalEventId: entry.seasonalEventId ?? null,
      loreFragmentIds: entry.loreFragmentIds ?? [],
      bondDelta: BOND_DELTA_BY_KIND[questKind],
      xpDelta: XP_DELTA_BY_KIND[questKind] + (quest?.xpReward ? Math.round(quest.xpReward / 5) : 0)
    } satisfies GhostQuestCompatibility;
  });
}

export function buildIntegratedGhostQuestData(
  input: BuildIntegratedGhostQuestDataInput
): {
  metadata: GhostQuestMetadata[];
  compatibilities: GhostQuestCompatibility[];
} {
  const metadata = buildHeuristicGhostQuestMetadata(input);
  const compatibilities = buildGhostQuestCompatibilities({
    coreQuests: input.coreQuests,
    metadata,
    identity: input.identity,
    items: input.items,
    loadout: input.loadout,
    bond: input.bond,
    season: input.season
  });

  return { metadata, compatibilities };
}

function createPoi(
  kind: GhostPoiKind,
  base: Omit<GhostMapPoi, "kind">
): GhostMapPoi {
  return {
    ...base,
    kind
  };
}

export function buildGhostMapOverlay({
  ghostZones,
  ritualNodes,
  lore,
  events,
  identity,
  overlayPreferences,
  selectedPoiId
}: BuildGhostMapOverlayInput): GhostMapOverlayState {
  const showGhostMarkers = overlayPreferences?.showGhostMarkers ?? true;
  const showHauntedZones = overlayPreferences?.showHauntedZones ?? true;
  const showHiddenSignals = overlayPreferences?.showHiddenSignals ?? true;

  if (overlayPreferences?.overlayMode === "disabled") {
    return {
      zones: [],
      pois: [],
      selectedPoiId: null,
      selectedPoi: null
    };
  }

  const zones: GhostMapZoneOverlay[] = showHauntedZones
    ? ghostZones.map((zone) => ({
        zoneId: zone.zoneId,
        label: zone.label,
        position: zone.position,
        radiusMeters: zone.radiusMeters ?? 110 + zone.resonanceScore,
        resonanceScore: zone.resonanceScore,
        discovered: zone.discovered ?? true,
        active: zone.overlayMode !== "disabled",
        accentHex: zone.overlayMode === "focused" ? "#d8b4fe" : "#a855f7",
        questIds: zone.questIds ?? []
      }))
    : [];

  const pois: GhostMapPoi[] = [];

  if (showGhostMarkers) {
    ghostZones.forEach((zone) => {
      pois.push(
        createPoi("ghost", {
          poiId: `ghost-zone-${zone.zoneId}`,
          label: `${zone.label} echo`,
          subtitle: zone.hiddenMarkerLabel ?? "Haunted zone marker",
          position: zone.position,
          zoneId: zone.zoneId,
          discovered: zone.discovered ?? true,
          hidden: false,
          stateLabel: zone.overlayMode === "focused" ? "focused" : "haunted",
          accentHex: "#c084fc",
          imageUrl: identity?.avatar.markerPreviewUrl ?? identity?.avatar.imageUrl ?? null,
          sourceLabel: identity?.avatar.sourceLabel ?? identity?.sourceLabel ?? "Ghost source",
          questIds: zone.questIds ?? []
        })
      );
    });
  }

  if (overlayPreferences?.showRitualNodes ?? true) {
    ritualNodes.forEach((node) => {
      if ((node.hiddenUntilDiscovered ?? false) && !(node.discovered ?? false) && !showHiddenSignals) {
        return;
      }
      pois.push(
        createPoi("ritual", {
          poiId: node.nodeId,
          label: node.label,
          subtitle: node.rewardLabel ?? node.description,
          position: node.position,
          zoneId: node.zoneId ?? null,
          discovered: node.discovered ?? true,
          hidden: (node.hiddenUntilDiscovered ?? false) && !(node.discovered ?? false),
          stateLabel:
            node.state === "cooldown"
              ? `cooldown ${formatRelativeTime(node.cooldownEndsAt) ?? ""}`.trim()
              : node.state,
          accentHex: node.state === "available" ? "#a78bfa" : node.state === "cooldown" ? "#f59e0b" : "#60a5fa",
          imageUrl: null,
          sourceLabel: "Ritual node",
          questIds: node.questIds ?? [],
          ritualNodeId: node.nodeId
        })
      );
    });
  }

  if (overlayPreferences?.showSeasonSignals ?? true) {
    events.forEach((event) => {
      if (!event.position) {
        return;
      }
      pois.push(
        createPoi("seasonal", {
          poiId: event.eventId,
          label: event.label,
          subtitle: event.rewardLabel ?? event.description,
          position: event.position,
          zoneId: event.zoneId ?? null,
          discovered: event.discovered ?? true,
          hidden: false,
          stateLabel: event.state,
          accentHex: event.state === "live" ? "#f59e0b" : "#38bdf8",
          imageUrl: null,
          sourceLabel: "Season signal",
          questIds: event.questIds ?? []
        })
      );
    });
  }

  if (overlayPreferences?.showLorePings ?? true) {
    lore.forEach((fragment) => {
      if (!fragment.position) {
        return;
      }
      if ((fragment.hiddenUntilDiscovered ?? false) && !fragment.unlocked && !showHiddenSignals) {
        return;
      }
      pois.push(
        createPoi(fragment.unlocked ? "lore" : "hidden", {
          poiId: fragment.fragmentId,
          label: fragment.title,
          subtitle: fragment.excerpt,
          position: fragment.position,
          zoneId: fragment.zoneId ?? null,
          discovered: fragment.unlocked,
          hidden: !fragment.unlocked,
          stateLabel: fragment.unlocked ? "discovered" : "hidden",
          accentHex: fragment.unlocked ? "#8b5cf6" : "#94a3b8",
          imageUrl: null,
          sourceLabel: "Lore fragment",
          questIds: fragment.questId ? [fragment.questId] : []
        })
      );
    });
  }

  const selectedPoi = pois.find((poi) => poi.poiId === selectedPoiId) ?? null;

  return {
    zones,
    pois,
    selectedPoiId,
    selectedPoi
  };
}

export function buildGhostProfileSummary(
  identity: GhostIdentity | null,
  items: GhostItem[],
  loadout: GhostLoadout | null,
  compatibilities: GhostQuestCompatibility[],
  season: GhostSeasonProgress | null,
  bond: GhostBondState | null
): GhostProfileSummary | null {
  if (!identity) {
    return null;
  }

  const loadoutTags = collectGhostLoadoutTags(loadout, items);
  const badges = [
    ...(identity.badges ?? []),
    ...(bond?.badges ?? []),
    ...(season?.badges ?? []),
    identity.rank.badgeLabel
  ].filter((value): value is string => Boolean(value));

  const topModifiers = [
    ...(identity.activeModifierSummary ?? []),
    ...collectEquippedModifierHighlights(items),
    season?.title ? `Season title: ${season.title}` : null
  ].filter((value): value is string => Boolean(value)).slice(0, 4);

  const recommendedQuestIds = compatibilities
    .filter((entry) => entry.recommended)
    .sort((left, right) => right.recommendationScore - left.recommendationScore)
    .slice(0, 3)
    .map((entry) => entry.questId);

  return {
    title: identity.title ?? bond?.title ?? identity.rank.label,
    badges,
    topModifiers,
    loadoutTags,
    recommendedQuestIds,
    bondLabel: `${bond?.label ?? identity.bond.label} · ${bond?.streakDays ?? identity.bond.streakDays}d streak`,
    seasonLabel: season ? `${season.label} · ${season.progressPercent}%` : null,
    nextCheckInLabel:
      formatRelativeTime(bond?.nextCheckInAt ?? null) != null
        ? `Check-in ${formatRelativeTime(bond?.nextCheckInAt ?? null)}`
        : "Check-in ready"
  };
}

export function getRitualInteractionState(
  nodeId: string,
  ritualNodes: RitualNode[],
  playerPosition: Coordinates | null | undefined
): GhostRitualInteractionState | null {
  const node = ritualNodes.find((entry) => entry.nodeId === nodeId);
  if (!node) {
    return null;
  }

  const distance =
    playerPosition != null
      ? distanceMeters(playerPosition, node.position)
      : null;
  const cooldownActive =
    node.state === "cooldown" &&
    node.cooldownEndsAt != null &&
    new Date(node.cooldownEndsAt).getTime() > Date.now();
  const requiredRadius = node.actionRadiusMeters ?? 120;
  const canCheckIn = Boolean(distance != null && distance <= requiredRadius && !cooldownActive);

  return {
    nodeId,
    distanceMeters: distance,
    canCheckIn,
    cooldownActive,
    label: canCheckIn ? "Check in" : cooldownActive ? "Cooling down" : "Move closer",
    message: cooldownActive
      ? `Ritual recharges ${formatRelativeTime(node.cooldownEndsAt) ?? "soon"}.`
      : distance == null
        ? "Location unknown."
        : distance <= requiredRadius
          ? "Inside ritual radius."
          : `Move within ${requiredRadius} m (${Math.round(distance)} m away).`
  };
}

export function applyGhostRitualCheckIn({
  nodeId,
  bond,
  ritualNodes,
  season,
  lore,
  events
}: ApplyGhostRitualCheckInInput): {
  bond: GhostBondState | null;
  ritualNodes: RitualNode[];
  season: GhostSeasonProgress | null;
  lore: GhostLoreFragment[];
  events: GhostEvent[];
} {
  const now = new Date();
  const cooldownEndsAt = new Date(now.getTime() + 45 * 60_000).toISOString();
  const ritualNode = ritualNodes.find((node) => node.nodeId === nodeId);
  const ritualZoneId = ritualNode?.zoneId ?? null;

  const nextBond = bond
    ? {
        ...bond,
        kinship: bond.kinship + 2,
        streakDays: bond.streakDays + 1,
        trustScore: Math.min(100, bond.trustScore + 3),
        ritualChargeCount: (bond.ritualChargeCount ?? 0) + 1,
        lastCheckInAt: now.toISOString(),
        nextCheckInAt: new Date(now.getTime() + 12 * 60 * 60_000).toISOString()
      }
    : null;

  const nextNodes = ritualNodes.map((node) =>
    node.nodeId === nodeId
      ? {
          ...node,
          discovered: true,
          hiddenUntilDiscovered: false,
          state: "cooldown" as const,
          cooldownEndsAt
        }
      : node
  );

  const nextSeason = season
    ? {
        ...season,
        progressPercent: Math.min(100, season.progressPercent + 4),
        completedMilestones: Math.min(season.totalMilestones, season.completedMilestones + 1),
        xpValue: (season.xpValue ?? 0) + 80,
        bondProgressPercent: Math.min(100, (season.bondProgressPercent ?? 0) + 6),
        leaderboardScore: (season.leaderboardScore ?? 0) + 10
      }
    : null;

  const nextLore = lore.map((fragment) =>
    fragment.zoneId && ritualZoneId && fragment.zoneId === ritualZoneId
      ? {
          ...fragment,
          unlocked: true,
          hiddenUntilDiscovered: false
        }
      : fragment
  );

  const nextEvents = events.map((event, index) =>
    index === 0
      ? {
          ...event,
          state: "live" as const
        }
      : event
  );

  return {
    bond: nextBond,
    ritualNodes: nextNodes,
    season: nextSeason,
    lore: nextLore,
    events: nextEvents
  };
}

export function applyGhostQuestCompletion({
  questId,
  compatibilities,
  bond,
  season,
  lore
}: ApplyGhostQuestCompletionInput): {
  bond: GhostBondState | null;
  season: GhostSeasonProgress | null;
  lore: GhostLoreFragment[];
} {
  const compatibility = compatibilities.find((entry) => entry.questId === questId);
  if (!compatibility) {
    return { bond, season, lore };
  }

  const nextBond = bond
    ? {
        ...bond,
        kinship: bond.kinship + compatibility.bondDelta,
        trustScore: Math.min(100, bond.trustScore + Math.max(1, Math.round(compatibility.bondDelta / 2)))
      }
    : null;

  const nextSeason = season
    ? {
        ...season,
        progressPercent: Math.min(100, season.progressPercent + Math.max(2, Math.round(compatibility.xpDelta / 20))),
        xpValue: (season.xpValue ?? 0) + compatibility.xpDelta,
        leaderboardScore: (season.leaderboardScore ?? 0) + compatibility.xpDelta
      }
    : null;

  const nextLore = lore.map((fragment) =>
    compatibility.loreFragmentIds.includes(fragment.fragmentId)
      ? {
          ...fragment,
          unlocked: true,
          hiddenUntilDiscovered: false
        }
      : fragment
  );

  return {
    bond: nextBond,
    season: nextSeason,
    lore: nextLore
  };
}
