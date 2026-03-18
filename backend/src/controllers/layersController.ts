import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import {
  getLayerDefinition,
  getLayerWorld,
  listLayerDefinitions
} from "../services/layerService.js";
import { ApiError } from "../services/errors.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";

const worldQuerySchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional()
});

const gridQuerySchema = z.object({
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  max_distance_meters: z.coerce.number().positive().max(5_000).optional(),
  limit: z.coerce.number().int().min(1).max(5_000).optional()
});

export function createLayersRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const layers = await listLayerDefinitions(db);
      res.json({
        count: layers.length,
        items: layers
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:layerId/world", async (req, res, next) => {
    try {
      const query = worldQuerySchema.parse(req.query);
      const playerPosition =
        query.latitude !== undefined && query.longitude !== undefined
          ? {
              latitude: query.latitude,
              longitude: query.longitude
            }
          : undefined;

      if (
        (query.latitude !== undefined && query.longitude === undefined) ||
        (query.latitude === undefined && query.longitude !== undefined)
      ) {
        throw new ApiError(400, "Both latitude and longitude must be provided together.");
      }

      const payload = await getLayerWorld(db, {
        layerId: req.params.layerId,
        walletAddress: query.wallet_address,
        playerPosition
      });

      res.json(payload);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:layerId/grid", async (req, res, next) => {
    try {
      const query = gridQuerySchema.parse(req.query);
      const playerPosition =
        query.latitude !== undefined && query.longitude !== undefined
          ? {
              latitude: query.latitude,
              longitude: query.longitude
            }
          : undefined;

      if (
        (query.latitude !== undefined && query.longitude === undefined) ||
        (query.latitude === undefined && query.longitude !== undefined)
      ) {
        throw new ApiError(400, "Both latitude and longitude must be provided together.");
      }

      const layer = await getLayerDefinition(db, req.params.layerId);
      if (!layer) {
        throw new ApiError(404, "Layer not found.");
      }

      const [cells, focusCell] = await Promise.all([
        listGridCells(db, {
          layerId: req.params.layerId,
          playerPosition,
          maxDistanceMeters: query.max_distance_meters,
          limit: query.limit
        }),
        getFocusGridCell(db, {
          layerId: req.params.layerId,
          playerPosition
        })
      ]);

      res.json({
        layerId: req.params.layerId,
        maxDistanceMeters: query.max_distance_meters ?? null,
        focusCell,
        count: cells.length,
        cells
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:layerId", async (req, res, next) => {
    try {
      const layer = await getLayerDefinition(db, req.params.layerId);
      if (!layer) {
        throw new ApiError(404, "Layer not found.");
      }
      res.json(layer);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
