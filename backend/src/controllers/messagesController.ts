import { Router } from "express";
import { z } from "zod";

import type { DatabaseAdapter } from "../types/domain.js";
import {
  getMessageThread,
  listMessagePeerSummaries,
  sendMessage
} from "../services/messageService.js";

const messageSendSchema = z.object({
  from_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  to_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  encrypted_content: z.string().min(1)
});

const threadQuerySchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  with_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/)
});

const peersQuerySchema = z.object({
  wallet_address: z.string().regex(/^0x[a-fA-F0-9]{40}$/)
});

export function createMessagesRouter(db: DatabaseAdapter) {
  const router = Router();

  router.post("/send", async (req, res, next) => {
    try {
      const payload = messageSendSchema.parse(req.body);
      const message = await sendMessage(db, {
        fromAddress: payload.from_address,
        toAddress: payload.to_address,
        encryptedContent: payload.encrypted_content
      });

      res.status(201).json(message);
    } catch (error) {
      next(error);
    }
  });

  router.get("/thread", async (req, res, next) => {
    try {
      const query = threadQuerySchema.parse(req.query);
      const messages = await getMessageThread(db, query.wallet_address, query.with_address);
      res.json({
        count: messages.length,
        messages
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/peers", async (req, res, next) => {
    try {
      const query = peersQuerySchema.parse(req.query);
      const peers = await listMessagePeerSummaries(db, query.wallet_address);
      res.json({ peers });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
