import { randomUUID } from "node:crypto";

import type { DatabaseAdapter, MessageRecord } from "../types/domain.js";
import { ApiError } from "./errors.js";
import { ensureProfile } from "./profileService.js";

function mapMessage(row: Record<string, unknown>): MessageRecord {
  return {
    messageId: String(row.message_id),
    fromAddress: String(row.from_address),
    toAddress: String(row.to_address),
    encryptedContent: String(row.encrypted_content),
    createdAt: String(row.created_at)
  };
}

export async function sendMessage(
  db: DatabaseAdapter,
  input: {
    fromAddress: string;
    toAddress: string;
    encryptedContent: string;
  }
) {
  if (input.fromAddress === input.toAddress) {
    throw new ApiError(400, "Messages must be sent to another player.");
  }

  await ensureProfile(db, input.fromAddress);
  await ensureProfile(db, input.toAddress);

  const result = await db.query(
    `
      INSERT INTO messages (message_id, from_address, to_address, encrypted_content)
      VALUES ($1, $2, $3, $4)
      RETURNING message_id, from_address, to_address, encrypted_content, created_at
    `,
    [randomUUID(), input.fromAddress, input.toAddress, input.encryptedContent]
  );

  return mapMessage(result.rows[0] as Record<string, unknown>);
}

export async function getMessageThread(
  db: DatabaseAdapter,
  walletAddress: string,
  withAddress: string
) {
  await ensureProfile(db, walletAddress);
  await ensureProfile(db, withAddress);

  const result = await db.query(
    `
      SELECT message_id, from_address, to_address, encrypted_content, created_at
      FROM messages
      WHERE (from_address = $1 AND to_address = $2)
         OR (from_address = $2 AND to_address = $1)
      ORDER BY created_at ASC
      LIMIT 100
    `,
    [walletAddress, withAddress]
  );

  return result.rows.map((row) => mapMessage(row as Record<string, unknown>));
}

export async function listMessagePeerSummaries(db: DatabaseAdapter, walletAddress: string) {
  await ensureProfile(db, walletAddress);
  const result = await db.query(
    `
      SELECT sub.peer AS wallet_address, sub.last_at AS last_message_at, p.nickname
      FROM (
        SELECT
          CASE WHEN m.from_address = $1 THEN m.to_address ELSE m.from_address END AS peer,
          MAX(m.created_at) AS last_at
        FROM messages m
        WHERE m.from_address = $1 OR m.to_address = $1
        GROUP BY 1
      ) sub
      JOIN user_profiles p ON p.wallet_address = sub.peer
      ORDER BY sub.last_at DESC
    `,
    [walletAddress]
  );
  return result.rows.map((row) => ({
    walletAddress: String(row.wallet_address),
    nickname: String(row.nickname),
    lastMessageAt: String(row.last_message_at)
  }));
}
