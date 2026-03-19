import type { GhostFeatureFlagName, GhostFeatureFlags } from "./featureFlags";

export type GhostScreenId =
  | "home"
  | "profile"
  | "wardrobe"
  | "quests"
  | "rituals"
  | "overlay"
  | "season"
  | "lore";

export interface GhostScreenRegistration {
  screenId: GhostScreenId;
  routeKey: `ghost/${string}`;
  label: string;
  shortLabel: string;
  description: string;
  flag: GhostFeatureFlagName;
}

export const GHOST_SCREEN_REGISTRY: GhostScreenRegistration[] = [
  {
    screenId: "home",
    routeKey: "ghost/home",
    label: "Ghost Home",
    shortLabel: "Home",
    description: "State, provider, and source readiness overview.",
    flag: "enableGhostLayer"
  },
  {
    screenId: "profile",
    routeKey: "ghost/profile",
    label: "Ghost Profile",
    shortLabel: "Profile",
    description: "Identity, traits, bond state, and avatar render status.",
    flag: "enableGhostLayer"
  },
  {
    screenId: "wardrobe",
    routeKey: "ghost/wardrobe",
    label: "Wardrobe / Loadout",
    shortLabel: "Wardrobe",
    description: "Wearables, slots, and equipment scaffold.",
    flag: "enableGhostWardrobe"
  },
  {
    screenId: "quests",
    routeKey: "ghost/quests",
    label: "Ghost Quest Index",
    shortLabel: "Quests",
    description: "Ghost quest metadata and modifiers.",
    flag: "enableGhostQuests"
  },
  {
    screenId: "rituals",
    routeKey: "ghost/rituals",
    label: "Ritual / Check-in",
    shortLabel: "Rituals",
    description: "Ritual node and check-in scaffolding.",
    flag: "enableGhostRituals"
  },
  {
    screenId: "overlay",
    routeKey: "ghost/overlay",
    label: "Ghost Map Overlay Panel",
    shortLabel: "Overlay",
    description: "Map overlay preferences and delayed integration guardrails.",
    flag: "enableGhostMapOverlays"
  },
  {
    screenId: "season",
    routeKey: "ghost/season",
    label: "Season / Progress",
    shortLabel: "Season",
    description: "Season state, milestones, and event feed scaffold.",
    flag: "enableGhostSeasons"
  },
  {
    screenId: "lore",
    routeKey: "ghost/lore",
    label: "Lore / Codex",
    shortLabel: "Lore",
    description: "Codex and lore fragment source map shell.",
    flag: "enableGhostLore"
  }
];

export function getGhostScreenRegistration(screenId: GhostScreenId) {
  return GHOST_SCREEN_REGISTRY.find((screen) => screen.screenId === screenId) ?? null;
}

export function isGhostScreenEnabled(
  screenId: GhostScreenId,
  flags: GhostFeatureFlags
) {
  const registration = getGhostScreenRegistration(screenId);
  return registration ? flags[registration.flag] : false;
}
