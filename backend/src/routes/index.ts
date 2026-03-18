import { Router } from "express";

import type { DatabaseAdapter } from "../types/domain.js";
import { createLayersRouter } from "../controllers/layersController.js";
import { createMessagesRouter } from "../controllers/messagesController.js";
import { createProfileRouter } from "../controllers/profileController.js";
import { createQuestsRouter } from "../controllers/questsController.js";
import { createReviewsRouter } from "../controllers/reviewsController.js";
import { createStakingRouter } from "../controllers/stakingController.js";
import { createZonesRouter } from "../controllers/zonesController.js";

export function createApiRouter(db: DatabaseAdapter) {
  const router = Router();

  router.use("/layers", createLayersRouter(db));
  router.use("/zones", createZonesRouter(db));
  router.use("/quests", createQuestsRouter(db));
  router.use("/profile", createProfileRouter(db));
  router.use("/staking", createStakingRouter(db));
  router.use("/messages", createMessagesRouter(db));
  router.use("/reviews", createReviewsRouter(db));

  return router;
}
