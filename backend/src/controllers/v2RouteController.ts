import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { ApiError } from "../services/errors.js";
import { buildV2RouteListResponse, buildV2RouteReadResponse } from "../services/routeReadService.js";

const routeReadQuerySchema = z.object({
  wallet_address: z.string().optional(),
  layer_id: z.string().optional(),
  query: z.string().optional(),
  route_kind: z.enum(["linear", "loop", "tour"]).optional(),
  progress_state: z.enum(["idle", "active", "completed", "abandoned", "invalidated"]).optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional()
});

export function createV2RouteRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = routeReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2RouteListResponse(db, {
        walletAddress: query.wallet_address,
        layerId: query.layer_id,
        query: query.query,
        routeKind: query.route_kind,
        progressState: query.progress_state,
        lat: query.lat,
        lng: query.lng
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:routeId", async (req: Request<{ routeId: string }>, res, next) => {
    try {
      const { routeId } = req.params;
      if (!routeId) {
        throw new ApiError(400, "routeId is required.");
      }

      const query = routeReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2RouteReadResponse(db, {
        routeId,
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
