import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { ApiError } from "../services/errors.js";
import { buildV2ZoneListResponse, buildV2ZoneReadResponse } from "../services/zoneReadService.js";

const zoneReadQuerySchema = z.object({
  wallet_address: z.string().optional(),
  layer_id: z.string().optional(),
  query: z.string().optional(),
  availability: z.enum(["active", "gated", "inactive"]).optional(),
  place_id: z.string().optional(),
  zone_kind: z.enum(["standard", "event", "staker_gate"]).optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  limit: z.coerce.number().int().positive().max(200).optional()
});

export function createV2ZoneRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = zoneReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2ZoneListResponse(db, {
        walletAddress: query.wallet_address,
        layerId: query.layer_id,
        query: query.query,
        availability: query.availability,
        placeId: query.place_id,
        zoneKind: query.zone_kind,
        lat: query.lat,
        lng: query.lng,
        limit: query.limit
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:zoneId", async (req: Request<{ zoneId: string }>, res, next) => {
    try {
      const { zoneId } = req.params;
      if (!zoneId) {
        throw new ApiError(400, "zoneId is required.");
      }

      const query = zoneReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2ZoneReadResponse(db, {
        zoneId,
        walletAddress: query.wallet_address,
        layerId: query.layer_id,
        lat: query.lat,
        lng: query.lng
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
