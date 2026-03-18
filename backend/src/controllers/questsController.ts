import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { completeQuest, createQuest } from "../services/questService.js";

const completionSchema = z.object({
  quest_id: z.string().uuid(),
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  player_position: z.object({
    latitude: z.number(),
    longitude: z.number()
  }),
  answer: z.string().optional(),
  qr_token: z.string().optional(),
  photo_reference: z.string().optional()
});

const createSchema = z
  .object({
    creator_wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    zone_id: z.string().uuid().optional(),
    layer_id: z.string().min(2).max(32).optional(),
    location_latitude: z.number().min(-90).max(90).optional(),
    location_longitude: z.number().min(-180).max(180).optional(),
    title: z.string().min(4).max(120),
    description: z.string().min(12).max(400),
    required_confirmation: z.enum(["AUTO", "QUESTION", "SCAN_QR", "PHOTO"]),
    validation_payload: z.record(z.string(), z.unknown()).optional()
  })
  .refine(
    (p) =>
      Boolean(p.zone_id) ||
      (p.location_latitude != null &&
        p.location_longitude != null &&
        Boolean(p.layer_id)),
    { message: "Provide zone_id or map location with layer_id." }
  );

export function createQuestsRouter(db: DatabaseAdapter) {
  const router = Router();

  router.post("/complete", async (req, res, next) => {
    try {
      const payload = completionSchema.parse(req.body);
      const result = await completeQuest(db, {
        questId: payload.quest_id,
        walletAddress: payload.wallet_address,
        playerPosition: payload.player_position,
        answer: payload.answer,
        qrToken: payload.qr_token,
        photoReference: payload.photo_reference
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/create", async (req, res, next) => {
    try {
      const payload = createSchema.parse(req.body);
      const result = await createQuest(db, {
        creatorWalletAddress: payload.creator_wallet_address,
        zoneId: payload.zone_id,
        layerId: payload.layer_id,
        locationLatitude: payload.location_latitude,
        locationLongitude: payload.location_longitude,
        title: payload.title,
        description: payload.description,
        requiredConfirmation: payload.required_confirmation,
        validationPayload: payload.validation_payload
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
