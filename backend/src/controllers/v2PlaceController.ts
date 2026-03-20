import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { ApiError } from "../services/errors.js";
import { buildV2PlaceListResponse, buildV2PlaceReadResponse } from "../services/placeReadService.js";

const placeListQuerySchema = z.object({
  query: z.string().optional(),
  place_kind: z
    .enum(["poi", "landmark", "venue", "district_anchor", "synthetic_anchor"])
    .optional(),
  region: z.string().optional(),
  locality: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  limit: z.coerce.number().int().positive().max(200).optional()
});

export function createV2PlaceRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = placeListQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2PlaceListResponse(db, {
        query: query.query,
        placeKind: query.place_kind,
        region: query.region,
        locality: query.locality,
        lat: query.lat,
        lng: query.lng,
        limit: query.limit
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:placeId", async (req: Request<{ placeId: string }>, res, next) => {
    try {
      const { placeId } = req.params;
      if (!placeId) {
        throw new ApiError(400, "placeId is required.");
      }

      const result = await buildV2PlaceReadResponse(db, { placeId });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
