import type { Coordinates, DatabaseAdapter, GridCellRecord } from "../types/domain.js";
import { distanceBetween } from "./geo.js";

function mapGridCell(row: Record<string, unknown>): GridCellRecord {
  return {
    gridCellId: String(row.grid_cell_id),
    layerId: String(row.layer_id),
    gridX: Number(row.grid_x),
    gridY: Number(row.grid_y),
    centerLatitude: Number(row.center_latitude),
    centerLongitude: Number(row.center_longitude),
    sizeMeters: Number(row.size_meters),
    cellCode: String(row.cell_code),
    generatedName: String(row.generated_name)
  };
}

function getLatitudeDelta(maxDistanceMeters: number) {
  return maxDistanceMeters / 111_320;
}

function getLongitudeDelta(latitude: number, maxDistanceMeters: number) {
  const longitudeScale = Math.cos((latitude * Math.PI) / 180) * 111_320;
  if (longitudeScale <= 0) {
    return maxDistanceMeters / 111_320;
  }
  return maxDistanceMeters / longitudeScale;
}

export async function listGridCells(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    playerPosition?: Coordinates;
    maxDistanceMeters?: number;
    limit?: number;
  }
): Promise<GridCellRecord[]> {
  const maxDistanceMeters = input.maxDistanceMeters ?? 260;
  const limit = Math.max(1, Math.min(input.limit ?? 900, 5000));

  if (!input.playerPosition) {
    const result = await db.query(
      `
        SELECT
          grid_cell_id,
          layer_id,
          grid_x,
          grid_y,
          center_latitude,
          center_longitude,
          size_meters,
          cell_code,
          generated_name
        FROM grid_cells
        WHERE layer_id = $1
        ORDER BY grid_y ASC, grid_x ASC
        LIMIT $2
      `,
      [input.layerId, limit]
    );

    return result.rows.map((row) => mapGridCell(row as Record<string, unknown>));
  }

  const latitudeDelta = getLatitudeDelta(maxDistanceMeters);
  const longitudeDelta = getLongitudeDelta(input.playerPosition.latitude, maxDistanceMeters);

  const result = await db.query(
    `
      SELECT
        grid_cell_id,
        layer_id,
        grid_x,
        grid_y,
        center_latitude,
        center_longitude,
        size_meters,
        cell_code,
        generated_name
      FROM grid_cells
      WHERE layer_id = $1
        AND center_latitude BETWEEN $2 AND $3
        AND center_longitude BETWEEN $4 AND $5
      ORDER BY grid_y ASC, grid_x ASC
    `,
    [
      input.layerId,
      input.playerPosition.latitude - latitudeDelta,
      input.playerPosition.latitude + latitudeDelta,
      input.playerPosition.longitude - longitudeDelta,
      input.playerPosition.longitude + longitudeDelta
    ]
  );

  return result.rows
    .map((row) => {
      const mapped = mapGridCell(row as Record<string, unknown>);
      mapped.distanceMeters = Number(
        distanceBetween(input.playerPosition as Coordinates, {
          latitude: mapped.centerLatitude,
          longitude: mapped.centerLongitude
        }).toFixed(2)
      );
      return mapped;
    })
    .filter((cell) => (cell.distanceMeters ?? Number.POSITIVE_INFINITY) <= maxDistanceMeters)
    .sort((left, right) => {
      const leftDistance = left.distanceMeters ?? Number.POSITIVE_INFINITY;
      const rightDistance = right.distanceMeters ?? Number.POSITIVE_INFINITY;
      if (leftDistance === rightDistance) {
        if (left.gridY === right.gridY) {
          return left.gridX - right.gridX;
        }
        return left.gridY - right.gridY;
      }
      return leftDistance - rightDistance;
    })
    .slice(0, limit);
}

export async function getFocusGridCell(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    playerPosition?: Coordinates;
  }
): Promise<GridCellRecord | null> {
  if (!input.playerPosition) {
    return null;
  }

  const nearest = await listGridCells(db, {
    layerId: input.layerId,
    playerPosition: input.playerPosition,
    maxDistanceMeters: 30,
    limit: 1
  });

  return nearest[0] ?? null;
}

export async function getGridCellByCode(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    cellCode: string;
  }
): Promise<GridCellRecord | null> {
  const result = await db.query(
    `
      SELECT
        grid_cell_id,
        layer_id,
        grid_x,
        grid_y,
        center_latitude,
        center_longitude,
        size_meters,
        cell_code,
        generated_name
      FROM grid_cells
      WHERE layer_id = $1
        AND cell_code = $2
      LIMIT 1
    `,
    [input.layerId, input.cellCode]
  );

  if (!result.rows[0]) {
    return null;
  }

  return mapGridCell(result.rows[0] as Record<string, unknown>);
}
