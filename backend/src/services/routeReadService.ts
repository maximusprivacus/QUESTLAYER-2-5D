import type { Coordinates, DatabaseAdapter, RouteCheckpointSummary, RouteSummary } from "../types/domain.js";
import type {
  RouteCheckpointSummaryDTO,
  RouteReadDetailDTO,
  RouteReadSummaryDTO,
  V2RouteListResponseDTO,
  V2RouteReadResponseDTO
} from "../../../shared/dto/index.js";
import { ApiError } from "./errors.js";
import { distanceBetween } from "./geo.js";
import { listRoutesBase, projectRouteProgress, projectRouteProgressById } from "./routeRuntimeService.js";

function makeEntityRef(
  entityType: "place" | "zone" | "route" | "route_checkpoint",
  entityId: string,
  layerId?: string
) {
  return {
    entityType,
    entityId,
    layerId
  } as const;
}

function buildMeta(layerId: string) {
  return {
    serverTime: new Date().toISOString(),
    evalId: null,
    layerId,
    clientSeqEcho: null,
    warnings: []
  };
}

function normalizePlayerPosition(input: { lat?: number; lng?: number }): Coordinates | undefined {
  return input.lat !== undefined && input.lng !== undefined
    ? {
        latitude: input.lat,
        longitude: input.lng
      }
    : undefined;
}

function mapCheckpointSummary(
  route: RouteSummary,
  checkpoint: RouteCheckpointSummary,
  input: {
    playerPosition?: Coordinates;
    completedCheckpointIds: Set<string>;
    nextCheckpointId: string | null;
  }
): RouteCheckpointSummaryDTO {
  const distanceMeters = input.playerPosition
    ? distanceBetween(input.playerPosition, {
        latitude: checkpoint.latitude,
        longitude: checkpoint.longitude
      })
    : null;

  return {
    ref: makeEntityRef("route_checkpoint", checkpoint.checkpointId, route.layerId),
    checkpointId: checkpoint.checkpointId,
    checkpointOrder: checkpoint.checkpointOrder,
    name: checkpoint.name,
    location: {
      lat: checkpoint.latitude,
      lng: checkpoint.longitude
    },
    radiusMeters: checkpoint.radiusMeters,
    placeRef: checkpoint.placeId ? makeEntityRef("place", checkpoint.placeId) : null,
    zoneRef: checkpoint.zoneId ? makeEntityRef("zone", checkpoint.zoneId, route.layerId) : null,
    status: input.completedCheckpointIds.has(checkpoint.checkpointId)
      ? "completed"
      : input.nextCheckpointId === checkpoint.checkpointId
        ? "next"
        : "pending",
    distanceMeters
  };
}

function mapRouteSummary(
  route: RouteSummary,
  projection: Awaited<ReturnType<typeof projectRouteProgress>>
): RouteReadSummaryDTO {
  return {
    ref: makeEntityRef("route", route.routeId, route.layerId),
    routeId: route.routeId,
    layerId: route.layerId,
    name: route.name,
    slug: route.slug,
    routeKind: route.routeKind,
    placeRef: route.placeId ? makeEntityRef("place", route.placeId) : null,
    zoneRef: route.zoneId ? makeEntityRef("zone", route.zoneId, route.layerId) : null,
    checkpointCount: route.checkpoints.length,
    estimatedDurationMin: route.estimatedDurationMin,
    distanceToStartMeters: projection.distanceToStartMeters,
    progress: {
      progressState: projection.progressState,
      completedCheckpointCount: projection.completedCheckpointCount,
      checkpointCount: projection.checkpointCount,
      nextCheckpointRef: projection.nextCheckpoint
        ? makeEntityRef("route_checkpoint", projection.nextCheckpoint.checkpointId, route.layerId)
        : null,
      startedAt: projection.startedAt,
      lastCheckpointAt: projection.lastCheckpointAt,
      completedAt: projection.completedAt,
      isActiveSelected: projection.isActiveSelected
    },
    createdAt: route.createdAt
  };
}

function mapRouteDetail(
  route: RouteSummary,
  projection: Awaited<ReturnType<typeof projectRouteProgress>>,
  playerPosition?: Coordinates
): RouteReadDetailDTO {
  return {
    ...mapRouteSummary(route, projection),
    checkpoints: route.checkpoints.map((checkpoint) =>
      mapCheckpointSummary(route, checkpoint, {
        playerPosition,
        completedCheckpointIds: projection.completedCheckpointIds,
        nextCheckpointId: projection.nextCheckpoint?.checkpointId ?? null
      })
    )
  };
}

function matchesRouteQuery(route: RouteSummary, query?: string) {
  if (!query?.trim()) {
    return true;
  }

  const needle = query.trim().toLowerCase();
  return [route.name, route.slug, route.routeKind].join(" ").toLowerCase().includes(needle);
}

export async function buildV2RouteListResponse(
  db: DatabaseAdapter,
  input: {
    walletAddress?: string;
    layerId?: string;
    routeKind?: RouteSummary["routeKind"];
    progressState?: RouteReadSummaryDTO["progress"]["progressState"];
    query?: string;
    lat?: number;
    lng?: number;
  }
): Promise<V2RouteListResponseDTO> {
  const playerPosition = normalizePlayerPosition(input);
  const layerId = input.layerId ?? "core";
  let routes = await listRoutesBase(db, {
    layerId
  });

  if (input.routeKind) {
    routes = routes.filter((route) => route.routeKind === input.routeKind);
  }
  if (input.query?.trim()) {
    routes = routes.filter((route) => matchesRouteQuery(route, input.query));
  }

  const projectedRoutes = await Promise.all(
    routes.map(async (route) => ({
      route,
      projection: await projectRouteProgress(db, {
        route,
        walletAddress: input.walletAddress,
        playerPosition
      })
    }))
  );

  const filtered = input.progressState
    ? projectedRoutes.filter((entry) => entry.projection.progressState === input.progressState)
    : projectedRoutes;

  filtered.sort((left, right) => {
    const leftDistance = left.projection.distanceToStartMeters ?? Number.POSITIVE_INFINITY;
    const rightDistance = right.projection.distanceToStartMeters ?? Number.POSITIVE_INFINITY;
    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance;
    }
    return left.route.name.localeCompare(right.route.name);
  });

  return {
    meta: buildMeta(layerId),
    count: filtered.length,
    routes: filtered.map((entry) => mapRouteSummary(entry.route, entry.projection))
  };
}

export async function buildV2RouteReadResponse(
  db: DatabaseAdapter,
  input: {
    routeId: string;
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
  }
): Promise<V2RouteReadResponseDTO> {
  const playerPosition = normalizePlayerPosition(input);
  const projected = await projectRouteProgressById(db, {
    routeId: input.routeId,
    walletAddress: input.walletAddress,
    playerPosition
  });
  if (!projected) {
    throw new ApiError(404, "Route not found.");
  }
  if (input.layerId && projected.route.layerId !== input.layerId) {
    throw new ApiError(404, "Route not found for the requested layer.");
  }

  return {
    meta: buildMeta(projected.route.layerId),
    route: mapRouteDetail(projected.route, projected.projection, playerPosition)
  };
}
