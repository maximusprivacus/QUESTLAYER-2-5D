import { randomUUID } from "node:crypto";

import type { Coordinates, DatabaseAdapter, RouteCheckpointSummary, RouteSummary } from "../types/domain.js";
import { distanceBetween } from "./geo.js";
import { ApiError } from "./errors.js";

type RouteProgressStatus = "idle" | "active" | "completed" | "abandoned" | "invalidated";

interface RouteRow {
  route_id: string;
  layer_id: string;
  place_id: string | null;
  zone_id: string | null;
  name: string;
  slug: string;
  route_kind: RouteSummary["routeKind"];
  estimated_duration_min: number | string | null;
  is_enabled: boolean;
  created_at: string | Date;
}

interface RouteCheckpointRow {
  checkpoint_id: string;
  route_id: string;
  checkpoint_order: number | string;
  name: string;
  latitude: number | string;
  longitude: number | string;
  radius_meters: number | string;
  place_id: string | null;
  zone_id: string | null;
  created_at: string | Date;
}

interface RouteProgressRow {
  route_progress_id: string;
  route_id: string;
  wallet_address: string;
  status: RouteProgressStatus;
  completed_checkpoint_count: number | string;
  active_checkpoint_id: string | null;
  started_at: string | Date | null;
  last_checkpoint_at: string | Date | null;
  completed_at: string | Date | null;
}

interface RouteCheckpointReachRow {
  route_id: string;
  checkpoint_id: string;
  checkpoint_order: number | string;
  reached_at: string | Date;
}

export interface RouteProgressProjection {
  progressState: RouteProgressStatus;
  completedCheckpointCount: number;
  checkpointCount: number;
  nextCheckpoint: RouteCheckpointSummary | null;
  startedAt: string | null;
  lastCheckpointAt: string | null;
  completedAt: string | null;
  isActiveSelected: boolean;
  distanceToStartMeters: number | null;
  completedCheckpointIds: Set<string>;
}

function normalizeTimestamp(value: string | Date | null | undefined) {
  if (!value) {
    return null;
  }
  return new Date(value).toISOString();
}

function buildInClause(values: readonly string[], startIndex = 1) {
  return values.map((_, index) => `$${startIndex + index}`).join(", ");
}

function mapCheckpoint(row: RouteCheckpointRow): RouteCheckpointSummary {
  return {
    checkpointId: row.checkpoint_id,
    routeId: row.route_id,
    checkpointOrder: Number(row.checkpoint_order),
    name: row.name,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radiusMeters: Number(row.radius_meters),
    placeId: row.place_id,
    zoneId: row.zone_id,
    createdAt: normalizeTimestamp(row.created_at) ?? new Date().toISOString()
  };
}

function mapRoute(row: RouteRow, checkpoints: RouteCheckpointSummary[]): RouteSummary {
  return {
    routeId: row.route_id,
    layerId: row.layer_id,
    placeId: row.place_id,
    zoneId: row.zone_id,
    name: row.name,
    slug: row.slug,
    routeKind: row.route_kind,
    estimatedDurationMin:
      row.estimated_duration_min === null || row.estimated_duration_min === undefined
        ? null
        : Number(row.estimated_duration_min),
    isEnabled: Boolean(row.is_enabled),
    createdAt: normalizeTimestamp(row.created_at) ?? new Date().toISOString(),
    checkpoints
  };
}

async function loadRouteRows(
  db: DatabaseAdapter,
  input: {
    layerId?: string;
    routeId?: string;
  } = {}
) {
  const clauses = [`is_enabled = TRUE`];
  const params: unknown[] = [];
  if (input.layerId) {
    params.push(input.layerId);
    clauses.push(`layer_id = $${params.length}`);
  }
  if (input.routeId) {
    params.push(input.routeId);
    clauses.push(`route_id = $${params.length}`);
  }

  const result = await db.query<RouteRow>(
    `
      SELECT
        route_id,
        layer_id,
        place_id,
        zone_id,
        name,
        slug,
        route_kind,
        estimated_duration_min,
        is_enabled,
        created_at
      FROM routes
      WHERE ${clauses.join(" AND ")}
      ORDER BY created_at ASC, name ASC
    `,
    params
  );

  return result.rows;
}

async function loadCheckpointsForRouteIds(db: DatabaseAdapter, routeIds: readonly string[]) {
  const checkpointsByRouteId = new Map<string, RouteCheckpointSummary[]>();
  for (const routeId of routeIds) {
    checkpointsByRouteId.set(routeId, []);
  }

  if (routeIds.length === 0) {
    return checkpointsByRouteId;
  }

  const result = await db.query<RouteCheckpointRow>(
    `
      SELECT
        checkpoint_id,
        route_id,
        checkpoint_order,
        name,
        latitude,
        longitude,
        radius_meters,
        place_id,
        zone_id,
        created_at
      FROM route_checkpoints
      WHERE route_id IN (${buildInClause(routeIds)})
      ORDER BY route_id ASC, checkpoint_order ASC
    `,
    [...routeIds]
  );

  for (const row of result.rows) {
    const existing = checkpointsByRouteId.get(row.route_id) ?? [];
    existing.push(mapCheckpoint(row));
    checkpointsByRouteId.set(row.route_id, existing);
  }

  return checkpointsByRouteId;
}

export async function listRoutesBase(
  db: DatabaseAdapter,
  input: {
    layerId?: string;
  } = {}
): Promise<RouteSummary[]> {
  const routeRows = await loadRouteRows(db, input);
  const checkpointsByRouteId = await loadCheckpointsForRouteIds(
    db,
    routeRows.map((row) => row.route_id)
  );

  return routeRows.map((row) => mapRoute(row, checkpointsByRouteId.get(row.route_id) ?? []));
}

export async function getRouteById(db: DatabaseAdapter, routeId: string): Promise<RouteSummary | null> {
  const routeRows = await loadRouteRows(db, { routeId });
  const routeRow = routeRows[0];
  if (!routeRow) {
    return null;
  }

  const checkpointsByRouteId = await loadCheckpointsForRouteIds(db, [routeId]);
  return mapRoute(routeRow, checkpointsByRouteId.get(routeId) ?? []);
}

async function loadProgressRows(
  db: DatabaseAdapter,
  routeIds: readonly string[],
  walletAddress?: string
) {
  const progressByRouteId = new Map<string, RouteProgressRow>();
  const reachesByRouteId = new Map<string, RouteCheckpointReachRow[]>();
  for (const routeId of routeIds) {
    reachesByRouteId.set(routeId, []);
  }

  if (!walletAddress || routeIds.length === 0) {
    return {
      progressByRouteId,
      reachesByRouteId
    };
  }

  const params: unknown[] = [walletAddress, ...routeIds];
  const routeClause = buildInClause(routeIds, 2);

  const [progressResult, reachesResult] = await Promise.all([
    db.query<RouteProgressRow>(
      `
        SELECT
          route_progress_id,
          route_id,
          wallet_address,
          status,
          completed_checkpoint_count,
          active_checkpoint_id,
          started_at,
          last_checkpoint_at,
          completed_at
        FROM route_progress
        WHERE wallet_address = $1
          AND route_id IN (${routeClause})
      `,
      params
    ),
    db.query<RouteCheckpointReachRow>(
      `
        SELECT
          route_id,
          checkpoint_id,
          checkpoint_order,
          reached_at
        FROM route_checkpoint_reaches
        WHERE wallet_address = $1
          AND route_id IN (${routeClause})
        ORDER BY route_id ASC, checkpoint_order ASC
      `,
      params
    )
  ]);

  for (const row of progressResult.rows) {
    progressByRouteId.set(row.route_id, row);
  }

  for (const row of reachesResult.rows) {
    const existing = reachesByRouteId.get(row.route_id) ?? [];
    existing.push(row);
    reachesByRouteId.set(row.route_id, existing);
  }

  return {
    progressByRouteId,
    reachesByRouteId
  };
}

export async function projectRouteProgress(
  db: DatabaseAdapter,
  input: {
    route: RouteSummary;
    walletAddress?: string;
    playerPosition?: Coordinates;
  }
): Promise<RouteProgressProjection> {
  const { progressByRouteId, reachesByRouteId } = await loadProgressRows(
    db,
    [input.route.routeId],
    input.walletAddress
  );
  const progressRow = progressByRouteId.get(input.route.routeId);
  const reaches = reachesByRouteId.get(input.route.routeId) ?? [];
  const completedCheckpointIds = new Set(reaches.map((reach) => reach.checkpoint_id));
  const checkpointCount = input.route.checkpoints.length;
  const completedCheckpointCount = Math.min(
    progressRow ? Number(progressRow.completed_checkpoint_count) : reaches.length,
    checkpointCount
  );
  const progressState: RouteProgressStatus =
    progressRow?.status ??
    (completedCheckpointCount >= checkpointCount && checkpointCount > 0 ? "completed" : "idle");
  const nextCheckpoint =
    completedCheckpointCount >= checkpointCount
      ? null
      : input.route.checkpoints.find(
          (checkpoint) => checkpoint.checkpointOrder === completedCheckpointCount + 1
        ) ?? input.route.checkpoints[0] ?? null;
  const startCheckpoint = input.route.checkpoints[0] ?? null;

  return {
    progressState,
    completedCheckpointCount,
    checkpointCount,
    nextCheckpoint,
    startedAt: normalizeTimestamp(progressRow?.started_at),
    lastCheckpointAt: normalizeTimestamp(progressRow?.last_checkpoint_at),
    completedAt: normalizeTimestamp(progressRow?.completed_at),
    isActiveSelected: progressState === "active",
    distanceToStartMeters:
      input.playerPosition && startCheckpoint
        ? distanceBetween(input.playerPosition, {
            latitude: startCheckpoint.latitude,
            longitude: startCheckpoint.longitude
          })
        : null,
    completedCheckpointIds
  };
}

export async function projectRouteProgressById(
  db: DatabaseAdapter,
  input: {
    routeId: string;
    walletAddress?: string;
    playerPosition?: Coordinates;
  }
) {
  const route = await getRouteById(db, input.routeId);
  if (!route) {
    return null;
  }

  const projection = await projectRouteProgress(db, {
    route,
    walletAddress: input.walletAddress,
    playerPosition: input.playerPosition
  });

  return {
    route,
    projection
  };
}

export async function activateRouteProgress(
  db: DatabaseAdapter,
  input: {
    routeId: string;
    walletAddress: string;
  }
) {
  const route = await getRouteById(db, input.routeId);
  if (!route) {
    throw new ApiError(404, "Route not found.");
  }

  const firstCheckpoint = route.checkpoints[0] ?? null;
  const checkpointCount = route.checkpoints.length;

  await db.query(
    `
      UPDATE route_progress
      SET status = 'idle',
          updated_at = NOW()
      WHERE wallet_address = $1
        AND status = 'active'
        AND route_id IN (
          SELECT route_id
          FROM routes
          WHERE layer_id = $2
            AND route_id <> $3
        )
    `,
    [input.walletAddress, route.layerId, route.routeId]
  );

  await db.query(
    `
      INSERT INTO route_progress (
        route_progress_id,
        route_id,
        wallet_address,
        status,
        completed_checkpoint_count,
        active_checkpoint_id,
        started_at,
        updated_at
      )
      VALUES ($1, $2, $3, 'active', 0, $4, NOW(), NOW())
      ON CONFLICT (route_id, wallet_address) DO UPDATE
      SET status =
            CASE
              WHEN route_progress.completed_checkpoint_count >= $5 THEN 'completed'
              ELSE 'active'
            END,
          active_checkpoint_id =
            CASE
              WHEN route_progress.completed_checkpoint_count >= $5 THEN NULL
              ELSE COALESCE(route_progress.active_checkpoint_id, $4)
            END,
          started_at = COALESCE(route_progress.started_at, NOW()),
          updated_at = NOW()
    `,
    [randomUUID(), route.routeId, input.walletAddress, firstCheckpoint?.checkpointId ?? null, checkpointCount]
  );

  const projected = await projectRouteProgress(db, {
    route,
    walletAddress: input.walletAddress
  });
  return {
    route,
    projection: projected
  };
}

export async function recordRouteCheckpointReached(
  db: DatabaseAdapter,
  input: {
    routeId: string;
    checkpointId: string;
    walletAddress: string;
    reachedAt?: string;
  }
) {
  const route = await getRouteById(db, input.routeId);
  if (!route) {
    throw new ApiError(404, "Route not found.");
  }

  const checkpoint = route.checkpoints.find((entry) => entry.checkpointId === input.checkpointId);
  if (!checkpoint) {
    throw new ApiError(404, "Route checkpoint not found.");
  }

  const current = await projectRouteProgress(db, {
    route,
    walletAddress: input.walletAddress
  });
  const expectedOrder = current.completedCheckpointCount + 1;
  if (current.completedCheckpointIds.has(checkpoint.checkpointId) || checkpoint.checkpointOrder < expectedOrder) {
    return {
      route,
      projection: current
    };
  }
  if (checkpoint.checkpointOrder > expectedOrder) {
    throw new ApiError(409, "Checkpoint order violation.", {
      expectedCheckpointOrder: expectedOrder,
      attemptedCheckpointOrder: checkpoint.checkpointOrder
    });
  }

  if (current.progressState !== "completed") {
    await activateRouteProgress(db, {
      routeId: route.routeId,
      walletAddress: input.walletAddress
    });
  }

  const reachedAt = input.reachedAt ?? new Date().toISOString();
  await db.query(
    `
      INSERT INTO route_checkpoint_reaches (
        route_checkpoint_reach_id,
        route_id,
        checkpoint_id,
        wallet_address,
        checkpoint_order,
        reached_at
      )
      VALUES ($1, $2, $3, $4, $5, $6::timestamptz)
      ON CONFLICT (route_id, checkpoint_id, wallet_address) DO NOTHING
    `,
    [
      randomUUID(),
      route.routeId,
      checkpoint.checkpointId,
      input.walletAddress,
      checkpoint.checkpointOrder,
      reachedAt
    ]
  );

  const completedCheckpointCount = checkpoint.checkpointOrder;
  const nextCheckpoint =
    route.checkpoints.find((entry) => entry.checkpointOrder === completedCheckpointCount + 1) ?? null;
  const status: RouteProgressStatus = nextCheckpoint ? "active" : "completed";

  await db.query(
    `
      UPDATE route_progress
      SET completed_checkpoint_count = GREATEST(completed_checkpoint_count, $3),
          status = $4,
          active_checkpoint_id = $5,
          last_checkpoint_at = $6::timestamptz,
          completed_at =
            CASE
              WHEN $4 = 'completed' THEN COALESCE(completed_at, $6::timestamptz)
              ELSE completed_at
            END,
          updated_at = NOW()
      WHERE route_id = $1
        AND wallet_address = $2
    `,
    [
      route.routeId,
      input.walletAddress,
      completedCheckpointCount,
      status,
      nextCheckpoint?.checkpointId ?? null,
      reachedAt
    ]
  );

  const projection = await projectRouteProgress(db, {
    route,
    walletAddress: input.walletAddress
  });
  return {
    route,
    projection
  };
}
