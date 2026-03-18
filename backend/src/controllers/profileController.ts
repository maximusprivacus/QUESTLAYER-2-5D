import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import {
  getProfileOverview,
  listNearbyPlayerProfiles,
  updateProfileFields,
  upsertProfile
} from "../services/profileService.js";

const profileQuerySchema = z.object({
  wallet_address: z.string().optional()
});

const createProfileSchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  nickname: z.string().trim().min(2).max(24)
});

const patchProfileSchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  nickname: z.string().trim().min(2).max(24).optional(),
  bio: z.string().max(280).optional()
});

const nearbyQuerySchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radius_m: z.coerce.number().min(100).max(50_000).optional()
});

export function createProfileRouter(db: DatabaseAdapter) {
  const router = Router();

  router.get("/", async (req, res, next) => {
    try {
      const query = profileQuerySchema.parse(req.query);
      const overview = await getProfileOverview(db, query.wallet_address);
      res.json(overview);
    } catch (error) {
      next(error);
    }
  });

  router.post("/", async (req, res, next) => {
    try {
      const payload = createProfileSchema.parse(req.body);
      const overview = await upsertProfile(db, payload.wallet_address, payload.nickname);
      res.status(201).json(overview);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/", async (req, res, next) => {
    try {
      const payload = patchProfileSchema.parse(req.body);
      if (payload.nickname === undefined && payload.bio === undefined) {
        res.status(400).json({ error: "Provide nickname and/or bio." });
        return;
      }
      const overview = await updateProfileFields(db, payload.wallet_address, {
        nickname: payload.nickname,
        bio: payload.bio
      });
      res.json(overview);
    } catch (error) {
      next(error);
    }
  });

  router.get("/nearby", async (req, res, next) => {
    try {
      const q = nearbyQuerySchema.parse(req.query);
      const radius = q.radius_m ?? 3000;
      const entries = await listNearbyPlayerProfiles(db, q.wallet_address, q.latitude, q.longitude, radius);
      res.json({ players: entries });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
