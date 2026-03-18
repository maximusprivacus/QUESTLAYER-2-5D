import cors from "cors";
import express from "express";
import { ZodError } from "zod";

import { createApiRouter } from "./routes/index.js";
import { ApiError } from "./services/errors.js";
import type { DatabaseAdapter } from "./types/domain.js";

export function createApp(db: DatabaseAdapter) {
  const app = express();

  app.use(
    cors({
      origin: true,
      credentials: true
    })
  );
  app.use(express.json({ limit: "5mb" }));

  app.get("/health", async (_req, res) => {
    res.json({
      status: "ok",
      service: "questlayer-backend"
    });
  });

  app.use("/", createApiRouter(db));

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: "Invalid request payload.",
        issues: error.flatten()
      });
      return;
    }

    if (error instanceof ApiError) {
      res.status(error.statusCode).json({
        error: error.message,
        details: error.details ?? null
      });
      return;
    }

    console.error(error);
    res.status(500).json({
      error: "Internal server error."
    });
  });

  return app;
}
