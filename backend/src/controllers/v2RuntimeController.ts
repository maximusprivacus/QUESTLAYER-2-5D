// ---------------------------------------------------------------------------
// v2 runtime endpoints – bootstrap + cell evaluate
// Mounted at /v2/layers/:layerId/...
// ---------------------------------------------------------------------------

import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { buildBootstrapResponse, evaluateCell } from "../services/evaluateService.js";
import { ApiError } from "../services/errors.js";

const bootstrapQuerySchema = z.object({
  wallet_address: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
});

const evaluateQuerySchema = z.object({
  prev_cell_code: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  client_seq: z.coerce.number().int().optional(),
  tracking_mode: z.enum(["simulation", "gps"]).optional(),
  include_visibility: z
    .enum(["true", "false", "1", "0"])
    .transform((v) => v === "true" || v === "1")
    .optional(),
  wallet_address: z.string().optional(),
});

export function createV2RuntimeRouter(db: DatabaseAdapter) {
  const router = Router({ mergeParams: true });

  // GET /v2/layers/:layerId/bootstrap
  router.get("/bootstrap", async (req: Request<{ layerId: string }>, res, next) => {
    try {
      const layerId = req.params.layerId;
      if (!layerId) throw new ApiError(400, "layerId is required.");

      const query = bootstrapQuerySchema.parse(req.query);
      const result = await buildBootstrapResponse(
        db,
        layerId,
        query.wallet_address,
        query.lat,
        query.lng,
      );
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  // GET /v2/layers/:layerId/cells/:cellCode/evaluate
  router.get(
    "/cells/:cellCode/evaluate",
    async (req: Request<{ layerId: string; cellCode: string }>, res, next) => {
      try {
        const { layerId, cellCode } = req.params;
        if (!layerId) throw new ApiError(400, "layerId is required.");
        if (!cellCode) throw new ApiError(400, "cellCode is required.");

        const query = evaluateQuerySchema.parse(req.query);
        const result = await evaluateCell(db, layerId, cellCode, {
          walletAddress: query.wallet_address,
          prevCellCode: query.prev_cell_code,
          lat: query.lat,
          lng: query.lng,
          clientSeq: query.client_seq,
          includeVisibility: query.include_visibility,
        });
        res.json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
