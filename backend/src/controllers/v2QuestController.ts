import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { buildV2QuestListResponse, buildV2QuestReadResponse } from "../services/questReadService.js";
import { ApiError } from "../services/errors.js";

const booleanQueryValue = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const questReadQuerySchema = z.object({
  wallet_address: z.string().optional(),
  layer_id: z.string().optional(),
  zone_id: z.string().optional(),
  query: z.string().optional(),
  availability: z.enum(["eligible", "gated", "completed"]).optional(),
  repeatable: booleanQueryValue.optional(),
  auto_completable: booleanQueryValue.optional(),
  cooldown_active: booleanQueryValue.optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional()
});

export function createV2QuestRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = questReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2QuestListResponse(db, {
        walletAddress: query.wallet_address,
        layerId: query.layer_id,
        zoneId: query.zone_id,
        query: query.query,
        availability: query.availability,
        repeatable: query.repeatable,
        autoCompletable: query.auto_completable,
        cooldownActive: query.cooldown_active,
        lat: query.lat,
        lng: query.lng
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:questId", async (req: Request<{ questId: string }>, res, next) => {
    try {
      const { questId } = req.params;
      if (!questId) {
        throw new ApiError(400, "questId is required.");
      }

      const query = questReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2QuestReadResponse(db, {
        questId,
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
