import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import { createReview } from "../services/reviewService.js";

const reviewSchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  zone_id: z.string().uuid(),
  quest_id: z.string().uuid().optional(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(300).optional()
});

export function createReviewsRouter(db: DatabaseAdapter) {
  const router = Router();

  router.post("/", async (req, res, next) => {
    try {
      const payload = reviewSchema.parse(req.body);
      const review = await createReview(db, {
        walletAddress: payload.wallet_address,
        zoneId: payload.zone_id,
        questId: payload.quest_id,
        rating: payload.rating,
        comment: payload.comment
      });

      res.status(201).json(review);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
