import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { ApiError } from "../services/errors.js";
import { getQuestById, getZoneById, listZones } from "../services/zoneService.js";

const listQuerySchema = z.object({
  wallet_address: z.string().optional(),
  layer_id: z.string().optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional()
});

const questQuerySchema = z.object({
  wallet_address: z.string().optional(),
  layer_id: z.string().optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional()
});

export function createZonesRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = listQuerySchema.parse(req.query);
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

      const layerId = query.layer_id ?? "core";
      const { zones, standaloneQuests } = await listZones(
        db,
        query.wallet_address,
        playerPosition,
        layerId
      );
      res.json({
        count: zones.length,
        standaloneCount: standaloneQuests.length,
        layerId,
        zones,
        standaloneQuests
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const query = listQuerySchema.parse(req.query);
      const playerPosition =
        query.latitude !== undefined && query.longitude !== undefined
          ? {
              latitude: query.latitude,
              longitude: query.longitude
            }
          : undefined;
      const layerId = query.layer_id ?? "core";
      const zone = await getZoneById(
        db,
        req.params.id,
        query.wallet_address,
        playerPosition,
        layerId
      );

      if (!zone) {
        throw new ApiError(404, "Zone not found.");
      }

      res.json({
        requestedLayerId: layerId,
        ...zone
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/quest/:questId", async (req, res, next) => {
    try {
      const query = questQuerySchema.parse(req.query);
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
      const quest = await getQuestById(
        db,
        req.params.questId,
        query.wallet_address,
        query.layer_id,
        playerPosition
      );

      if (!quest) {
        throw new ApiError(404, "Quest not found.");
      }

      res.json(quest);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
