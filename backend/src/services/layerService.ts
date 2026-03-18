import type {
  Coordinates,
  DatabaseAdapter,
  LayerDefinition,
  LayerWorldPayload,
  ZoneGeometryRecord
} from "../types/domain.js";
import { ApiError } from "./errors.js";
import { getFocusGridCell, listGridCells } from "./gridService.js";
import { ensureProfile } from "./profileService.js";
import { DEFAULT_LAYER_ID, listZones } from "./zoneService.js";

function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry));
  }

  return [];
}

function mapLayer(row: Record<string, unknown>): LayerDefinition {
  return {
    layerId: String(row.layer_id),
    name: String(row.name),
    description: String(row.description ?? ""),
    typographyFamily: String(row.typography_family ?? "Manrope"),
    primaryHex: String(row.primary_hex ?? "#168A4C"),
    accentHex: String(row.accent_hex ?? "#34B86B"),
    mapTone: String(row.map_tone ?? "light"),
    zoneStyleHint: String(row.zone_style_hint ?? "natural-geofence"),
    questStyleHint: String(row.quest_style_hint ?? "exploration"),
    avatarImageUrls: parseStringArray(row.avatar_image_urls),
    rewardImageUrls: parseStringArray(row.reward_image_urls),
    createdAt: String(row.created_at)
  };
}

function mapZoneGeometry(row: Record<string, unknown>): ZoneGeometryRecord {
  return {
    geometryId: String(row.geometry_id),
    zoneId: String(row.zone_id),
    geometryKind: String(row.geometry_kind) as ZoneGeometryRecord["geometryKind"],
    shapeSeed:
      row.shape_seed === null || row.shape_seed === undefined ? null : Number(row.shape_seed),
    polygonJson: row.polygon_json ?? null
  };
}

export async function listLayerDefinitions(db: DatabaseAdapter): Promise<LayerDefinition[]> {
  const result = await db.query(
    `
      SELECT
        layer_id,
        name,
        description,
        typography_family,
        primary_hex,
        accent_hex,
        map_tone,
        zone_style_hint,
        quest_style_hint,
        avatar_image_urls,
        reward_image_urls,
        created_at
      FROM layers
      ORDER BY CASE WHEN layer_id = $1 THEN 0 ELSE 1 END, name ASC
    `,
    [DEFAULT_LAYER_ID]
  );

  return result.rows.map((row) => mapLayer(row as Record<string, unknown>));
}

export async function getLayerDefinition(
  db: DatabaseAdapter,
  layerId: string
): Promise<LayerDefinition | null> {
  const result = await db.query(
    `
      SELECT
        layer_id,
        name,
        description,
        typography_family,
        primary_hex,
        accent_hex,
        map_tone,
        zone_style_hint,
        quest_style_hint,
        avatar_image_urls,
        reward_image_urls,
        created_at
      FROM layers
      WHERE layer_id = $1
    `,
    [layerId]
  );

  if (!result.rows[0]) {
    return null;
  }

  return mapLayer(result.rows[0] as Record<string, unknown>);
}

export async function getLayerWorld(
  db: DatabaseAdapter,
  input: {
    layerId: string;
    walletAddress?: string;
    playerPosition?: Coordinates;
  }
): Promise<LayerWorldPayload> {
  const layer = await getLayerDefinition(db, input.layerId);
  if (!layer) {
    throw new ApiError(404, "Layer not found.");
  }

  if (input.walletAddress) {
    await ensureProfile(db, input.walletAddress);
  }

  const { zones, standaloneQuests } = await listZones(
    db,
    input.walletAddress,
    input.playerPosition,
    layer.layerId
  );
  const geometriesResult = await db.query(
    `
      SELECT
        zg.geometry_id,
        zg.zone_id,
        zg.geometry_kind,
        zg.shape_seed,
        zg.polygon_json
      FROM zone_geometries zg
      JOIN zones z ON z.zone_id = zg.zone_id
      WHERE z.layer_id = $1
      ORDER BY z.name ASC
    `,
    [layer.layerId]
  );
  const zoneGeometries = geometriesResult.rows.map((row) =>
    mapZoneGeometry(row as Record<string, unknown>)
  );
  const [focusCell, cellsPreview] = await Promise.all([
    getFocusGridCell(db, {
      layerId: layer.layerId,
      playerPosition: input.playerPosition
    }),
    listGridCells(db, {
      layerId: layer.layerId,
      playerPosition: input.playerPosition,
      maxDistanceMeters: 260,
      limit: 600
    })
  ]);
  const questCount =
    zones.reduce((sum, zone) => sum + zone.quests.length, 0) + standaloneQuests.length;

  return {
    layer,
    world: {
      generatedAt: new Date().toISOString(),
      grid: {
        cellSizeMeters: 10,
        namingScheme: "tri-word-v1",
        focusCell,
        cellsPreview
      },
      zoneCount: zones.length,
      questCount,
      zones,
      standaloneQuests,
      zoneGeometries
    }
  };
}
