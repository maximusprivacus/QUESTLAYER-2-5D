import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { buildV2EncounterReadResponse } from "../services/encounterReadService.js";
import { buildV2EncounterListResponse } from "../services/encounterListService.js";
import { startEncounterEngagement } from "../services/encounterEngagementService.js";
import { resolveEncounter } from "../services/encounterResolveService.js";
import { ApiError } from "../services/errors.js";

const booleanQueryValue = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const encounterReadQuerySchema = z.object({
  wallet_address: z.string().optional(),
  layer_id: z.string().optional(),
  zone_id: z.string().optional(),
  query: z.string().optional(),
  availability: z.enum(["active", "gated", "expired"]).optional(),
  engageable: booleanQueryValue.optional(),
  cooldown_active: booleanQueryValue.optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional()
});

const encounterEngageBodySchema = z.object({
  wallet_address: z.string(),
  layer_id: z.string().optional(),
  lat: z.coerce.number(),
  lng: z.coerce.number(),
  client_request_id: z.string().optional()
});

const encounterResolveBodySchema = z.object({
  wallet_address: z.string(),
  layer_id: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  engagement_id: z.string(),
  engagement_revision: z.string(),
  answer: z.string().min(1),
  client_request_id: z.string().optional()
});

export function createV2EncounterRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = encounterReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2EncounterListResponse(db, {
        walletAddress: query.wallet_address,
        layerId: query.layer_id,
        zoneId: query.zone_id,
        query: query.query,
        availability: query.availability,
        engageable: query.engageable,
        cooldownActive: query.cooldown_active,
        lat: query.lat,
        lng: query.lng
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:encounterId", async (req: Request<{ encounterId: string }>, res, next) => {
    try {
      const { encounterId } = req.params;
      if (!encounterId) {
        throw new ApiError(400, "encounterId is required.");
      }

      const query = encounterReadQuerySchema.parse(req.query);
      if (
        (query.lat !== undefined && query.lng === undefined) ||
        (query.lat === undefined && query.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await buildV2EncounterReadResponse(db, {
        encounterId,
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

  router.post("/:encounterId/engage", async (req: Request<{ encounterId: string }>, res, next) => {
    try {
      const { encounterId } = req.params;
      if (!encounterId) {
        throw new ApiError(400, "encounterId is required.");
      }

      const body = encounterEngageBodySchema.parse(req.body ?? {});
      const result = await startEncounterEngagement(db, {
        encounterId,
        walletAddress: body.wallet_address,
        layerId: body.layer_id,
        lat: body.lat,
        lng: body.lng,
        clientRequestId: body.client_request_id
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/:encounterId/resolve", async (req: Request<{ encounterId: string }>, res, next) => {
    try {
      const { encounterId } = req.params;
      if (!encounterId) {
        throw new ApiError(400, "encounterId is required.");
      }

      const body = encounterResolveBodySchema.parse(req.body ?? {});
      if (
        (body.lat !== undefined && body.lng === undefined) ||
        (body.lat === undefined && body.lng !== undefined)
      ) {
        throw new ApiError(400, "Both lat and lng must be provided together.");
      }

      const result = await resolveEncounter(db, {
        encounterId,
        walletAddress: body.wallet_address,
        layerId: body.layer_id,
        engagementId: body.engagement_id,
        engagementRevision: body.engagement_revision,
        answer: body.answer,
        clientRequestId: body.client_request_id,
        lat: body.lat,
        lng: body.lng
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
