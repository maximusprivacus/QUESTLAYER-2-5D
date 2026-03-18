import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import {
  getStakingOverview,
  listRewardEvents,
  stakeUsd,
  unstakeUsd,
  withdrawYield
} from "../services/stakingService.js";

const walletQuerySchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/)
});

const amountPayloadSchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  amount_usd: z.coerce.number().positive()
});

const withdrawPayloadSchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/)
});

export function createStakingRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/overview", async (req, res, next) => {
    try {
      const query = walletQuerySchema.parse(req.query);
      const [staking, recentRewardEvents] = await Promise.all([
        getStakingOverview(db, query.wallet_address),
        listRewardEvents(db, query.wallet_address, 10)
      ]);

      res.json({
        staking,
        recentRewardEvents
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/stake", async (req, res, next) => {
    try {
      const payload = amountPayloadSchema.parse(req.body);
      const staking = await stakeUsd(db, payload.wallet_address, payload.amount_usd);
      res.status(201).json({ staking });
    } catch (error) {
      next(error);
    }
  });

  router.post("/unstake", async (req, res, next) => {
    try {
      const payload = amountPayloadSchema.parse(req.body);
      const staking = await unstakeUsd(db, payload.wallet_address, payload.amount_usd);
      res.status(201).json({ staking });
    } catch (error) {
      next(error);
    }
  });

  router.post("/withdraw", async (req, res, next) => {
    try {
      const payload = withdrawPayloadSchema.parse(req.body);
      const result = await withdrawYield(db, payload.wallet_address);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
