import { randomUUID } from "node:crypto";

import type { DatabaseAdapter } from "../types/domain.js";
import { ensureProfile } from "./profileService.js";

export async function createReview(
  db: DatabaseAdapter,
  input: {
    walletAddress: string;
    zoneId: string;
    questId?: string;
    rating: number;
    comment?: string;
  }
) {
  await ensureProfile(db, input.walletAddress);

  const result = await db.query(
    `
      INSERT INTO reviews (review_id, quest_id, zone_id, wallet_address, rating, comment)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING review_id, quest_id, zone_id, wallet_address, rating, comment, created_at
    `,
    [
      randomUUID(),
      input.questId ?? null,
      input.zoneId,
      input.walletAddress,
      input.rating,
      input.comment ?? null
    ]
  );

  return result.rows[0];
}
