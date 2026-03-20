import { Router, type Request, type Response } from "express";
import { randomUUID } from "node:crypto";
import type { DatabaseAdapter } from "../types/domain.js";

const COOLDOWN_MINUTES = 45;
const KINSHIP_DELTA = 5;

export function createGhostRouter(db: DatabaseAdapter) {
  const router = Router();

  router.post("/ritual-check-in", async (req: Request, res: Response) => {
    const walletAddress = req.body?.wallet_address as string | undefined;
    const nodeId = req.body?.node_id as string | undefined;

    if (!walletAddress?.trim() || !nodeId?.trim()) {
      res.status(400).json({
        error: "Missing wallet_address or node_id.",
        ok: false
      });
      return;
    }

    try {
      const checkInId = randomUUID();
      await db.query(
        `INSERT INTO ghost_ritual_check_ins (check_in_id, wallet_address, node_id, kinship_delta)
         VALUES ($1, $2, $3, $4)`,
        [checkInId, walletAddress.trim(), nodeId.trim(), KINSHIP_DELTA]
      );

      res.status(201).json({
        ok: true,
        check_in_id: checkInId,
        kinship_delta: KINSHIP_DELTA,
        cooldown_minutes: COOLDOWN_MINUTES
      });
    } catch (err) {
      console.error("[Ghost] ritual-check-in failed:", err);
      res.status(500).json({
        error: "Failed to record ritual check-in.",
        ok: false
      });
    }
  });

  router.get("/bond/:walletAddress", async (req: Request, res: Response) => {
    const raw = req.params.walletAddress;
    const walletAddress = typeof raw === "string" ? raw.trim() : Array.isArray(raw) ? raw[0]?.trim() : "";
    if (!walletAddress) {
      res.status(400).json({ error: "Missing wallet address." });
      return;
    }

    try {
      const result = await db.query<{
        total_kinship: string;
        check_in_count: number;
        last_check_in: string | null;
      }>(
        `SELECT
          COALESCE(SUM(kinship_delta), 0)::text AS total_kinship,
          COUNT(*)::int AS check_in_count,
          MAX(checked_in_at)::text AS last_check_in
         FROM ghost_ritual_check_ins
         WHERE wallet_address = $1`,
        [walletAddress]
      );

      const row = result.rows[0];
      const totalKinship = Number(row?.total_kinship ?? 0);
      const checkInCount = Number(row?.check_in_count ?? 0);
      const lastCheckInAt = row?.last_check_in ?? null;

      res.json({
        wallet_address: walletAddress,
        kinship_from_check_ins: totalKinship,
        check_in_count: checkInCount,
        last_check_in_at: lastCheckInAt,
        cooldown_minutes: COOLDOWN_MINUTES
      });
    } catch (err) {
      console.error("[Ghost] bond fetch failed:", err);
      res.status(500).json({ error: "Failed to fetch bond state." });
    }
  });

  return router;
}
