import { Router } from "express";

import type { DatabaseAdapter } from "../types/domain.js";
import { createGhostRouter } from "../controllers/ghostController.js";
import { createLayersRouter } from "../controllers/layersController.js";
import { createMessagesRouter } from "../controllers/messagesController.js";
import { createProfileRouter } from "../controllers/profileController.js";
import { createQuestsRouter } from "../controllers/questsController.js";
import { createReviewsRouter } from "../controllers/reviewsController.js";
import { createStakingRouter } from "../controllers/stakingController.js";
import { createV2EncounterRouter } from "../controllers/v2EncounterController.js";
import { createV2PlaceRouter } from "../controllers/v2PlaceController.js";
import { createV2QuestRouter } from "../controllers/v2QuestController.js";
import { createV2RouteRouter } from "../controllers/v2RouteController.js";
import { createV2ZoneRouter } from "../controllers/v2ZoneController.js";
import { createZonesRouter } from "../controllers/zonesController.js";
import { createV2RuntimeRouter } from "../controllers/v2RuntimeController.js";

export function createApiRouter(db: DatabaseAdapter) {
  const router = Router();

  // v2 runtime endpoints (cell evaluation loop)
  router.use("/v2/layers/:layerId", createV2RuntimeRouter(db));
  router.use("/v2/quests", createV2QuestRouter(db));
  router.use("/v2/routes", createV2RouteRouter(db));
  router.use("/v2/encounters", createV2EncounterRouter(db));
  router.use("/v2/places", createV2PlaceRouter(db));
  router.use("/v2/zones", createV2ZoneRouter(db));

  // existing v1 endpoints (unchanged)
  router.use("/layers", createLayersRouter(db));
  router.use("/zones", createZonesRouter(db));
  router.use("/quests", createQuestsRouter(db));
  router.use("/profile", createProfileRouter(db));
  router.use("/staking", createStakingRouter(db));
  router.use("/messages", createMessagesRouter(db));
  router.use("/reviews", createReviewsRouter(db));
  router.use("/ghost", createGhostRouter(db));

  return router;
}
