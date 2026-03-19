import {
  applyGhostQuestCompletion,
  applyGhostRitualCheckIn
} from "./integration";
import type {
  GhostIdentity,
  GhostOverlayPreferences,
  GhostQuestCompatibility
} from "./models";
import type { GhostLayerResourceState } from "./resourceState";
import {
  makeResolvedResource
} from "./resourceState";

export function syncIdentityAggregate(
  identityResource: GhostLayerResourceState["identity"],
  patch: Partial<GhostIdentity>
): GhostLayerResourceState["identity"] {
  if (!identityResource.data) {
    return identityResource;
  }

  return makeResolvedResource(
    {
      ...identityResource.data,
      ...patch
    },
    identityResource.mode,
    identityResource.message ?? "No ghost identity was returned for this wallet."
  );
}

export function applyOverlayPreferencesToState(
  current: GhostLayerResourceState,
  next: GhostOverlayPreferences
): GhostLayerResourceState {
  return {
    ...current,
    overlayPreferences:
      current.overlayPreferences.status === "ready" || current.overlayPreferences.status === "empty"
        ? makeResolvedResource(
            next,
            current.overlayPreferences.mode,
            "Overlay preferences are not configured yet."
          )
        : current.overlayPreferences
  };
}

export function applyRitualCheckInToState(
  current: GhostLayerResourceState,
  nodeId: string
): GhostLayerResourceState {
  const updated = applyGhostRitualCheckIn({
    nodeId,
    bond: current.bond.data,
    ritualNodes: current.ritualNodes.data ?? [],
    season: current.season.data,
    lore: current.lore.data ?? [],
    events: current.events.data ?? []
  });

  const next = {
    ...current,
    bond: makeResolvedResource(
      updated.bond,
      current.bond.mode,
      "Bond state is not available yet."
    ),
    ritualNodes: makeResolvedResource(
      updated.ritualNodes,
      current.ritualNodes.mode,
      "No ritual nodes are available yet."
    ),
    season: makeResolvedResource(
      updated.season,
      current.season.mode,
      "Season progress is not configured yet."
    ),
    lore: makeResolvedResource(
      updated.lore,
      current.lore.mode,
      "No lore fragments are available yet."
    ),
    events: makeResolvedResource(
      updated.events,
      current.events.mode,
      "No ghost events are currently scheduled."
    )
  };

  return {
    ...next,
    identity:
      updated.bond != null
        ? syncIdentityAggregate(next.identity, {
            bond: updated.bond
          })
        : next.identity
  };
}

export function applyQuestCompletionToState(
  current: GhostLayerResourceState,
  questId: string,
  compatibilities: GhostQuestCompatibility[]
): GhostLayerResourceState {
  const compatibility = compatibilities.find((entry) => entry.questId === questId);
  if (!compatibility) {
    return current;
  }

  const updated = applyGhostQuestCompletion({
    questId,
    compatibilities,
    bond: current.bond.data,
    season: current.season.data,
    lore: current.lore.data ?? []
  });

  const xpDelta = compatibility.xpDelta;
  const nextTraits = current.traits.data
    ? {
        ...current.traits.data,
        experience: current.traits.data.experience + xpDelta,
        level:
          current.traits.data.level +
          Math.floor((current.traits.data.experience + xpDelta) / 500) -
          Math.floor(current.traits.data.experience / 500),
        kinship:
          updated.bond?.kinship ?? current.traits.data.kinship
      }
    : null;

  const next = {
    ...current,
    bond: makeResolvedResource(
      updated.bond,
      current.bond.mode,
      "Bond state is not available yet."
    ),
    season: makeResolvedResource(
      updated.season,
      current.season.mode,
      "Season progress is not configured yet."
    ),
    lore: makeResolvedResource(
      updated.lore,
      current.lore.mode,
      "No lore fragments are available yet."
    ),
    traits: makeResolvedResource(
      nextTraits,
      current.traits.mode,
      "No trait data has been attached yet."
    )
  };

  let nextIdentity = next.identity;
  if (updated.bond != null) {
    nextIdentity = syncIdentityAggregate(nextIdentity, {
      bond: updated.bond
    });
  }
  if (updated.season?.title) {
    nextIdentity = syncIdentityAggregate(nextIdentity, {
      badges: Array.from(
        new Set([...(nextIdentity.data?.badges ?? []), updated.season.title])
      )
    });
  }
  if (nextTraits != null) {
    nextIdentity = syncIdentityAggregate(nextIdentity, {
      traits: nextTraits
    });
  }

  return {
    ...next,
    identity: nextIdentity
  };
}
