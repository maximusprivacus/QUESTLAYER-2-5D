import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import {
  activateRouteProgress,
  listRoutesBase,
  recordRouteCheckpointReached
} from "../services/routeRuntimeService.js";
import type { DatabaseAdapter, RouteSummary } from "../types/domain.js";
import { createReusableTestDatabase } from "./testDb.js";

const TEST_WALLET = "0x5f9c57c2cb7f1d72b3d0aa23f35f0d5dbf012001";

async function getCoreRoute(db: DatabaseAdapter): Promise<RouteSummary> {
  const routes = await listRoutesBase(db, {
    layerId: "core"
  });
  const route = routes.find((entry) => entry.checkpoints.length >= 3);
  if (!route) {
    throw new Error("Expected a core route for v2 route tests.");
  }
  return route;
}

describe("v2 route read/list endpoints", () => {
  let db: DatabaseAdapter;
  let resetDb: () => void;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const harness = await createReusableTestDatabase();
    db = harness.db;
    resetDb = harness.reset;
    app = createApp(db);
  }, 120_000);

  beforeEach(() => {
    resetDb();
  });

  it("returns route summaries with seeded checkpoint counts and distance to start", async () => {
    const route = await getCoreRoute(db);
    const firstCheckpoint = route.checkpoints[0];
    if (!firstCheckpoint) {
      throw new Error("Expected route start checkpoint.");
    }

    const response = await request(app)
      .get("/v2/routes")
      .query({
        wallet_address: TEST_WALLET,
        layer_id: "core",
        lat: firstCheckpoint.latitude,
        lng: firstCheckpoint.longitude
      })
      .expect(200);

    const entry = response.body.routes.find((item: { routeId: string }) => item.routeId === route.routeId);
    expect(entry).toBeTruthy();
    expect(entry.routeKind).toBe(route.routeKind);
    expect(entry.checkpointCount).toBe(route.checkpoints.length);
    expect(entry.progress.progressState).toBe("idle");
    expect(entry.progress.nextCheckpointRef.entityType).toBe("route_checkpoint");
    expect(entry.distanceToStartMeters).toBeLessThanOrEqual(0.2);
  });

  it("returns route detail with ordered checkpoint summaries and next-checkpoint state", async () => {
    const route = await getCoreRoute(db);
    const [firstCheckpoint, secondCheckpoint] = route.checkpoints;
    if (!firstCheckpoint || !secondCheckpoint) {
      throw new Error("Expected two checkpoints.");
    }

    await activateRouteProgress(db, {
      routeId: route.routeId,
      walletAddress: TEST_WALLET
    });
    await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: firstCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });

    const response = await request(app)
      .get(`/v2/routes/${route.routeId}`)
      .query({
        wallet_address: TEST_WALLET,
        layer_id: "core",
        lat: secondCheckpoint.latitude,
        lng: secondCheckpoint.longitude
      })
      .expect(200);

    expect(response.body.route.routeId).toBe(route.routeId);
    expect(response.body.route.progress.progressState).toBe("active");
    expect(response.body.route.progress.completedCheckpointCount).toBe(1);
    expect(response.body.route.progress.nextCheckpointRef.entityId).toBe(secondCheckpoint.checkpointId);
    expect(response.body.route.checkpoints[0].status).toBe("completed");
    expect(response.body.route.checkpoints[1].status).toBe("next");
    expect(response.body.route.checkpoints.map((entry: { checkpointOrder: number }) => entry.checkpointOrder)).toEqual(
      [1, 2, 3]
    );
  });

  it("keeps route list and detail progress consistent for the same player context", async () => {
    const route = await getCoreRoute(db);
    const [firstCheckpoint, secondCheckpoint] = route.checkpoints;
    if (!firstCheckpoint || !secondCheckpoint) {
      throw new Error("Expected two checkpoints.");
    }

    await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: firstCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });

    const [listResponse, detailResponse] = await Promise.all([
      request(app)
        .get("/v2/routes")
        .query({
          wallet_address: TEST_WALLET,
          layer_id: "core",
          progress_state: "active",
          lat: secondCheckpoint.latitude,
          lng: secondCheckpoint.longitude
        })
        .expect(200),
      request(app)
        .get(`/v2/routes/${route.routeId}`)
        .query({
          wallet_address: TEST_WALLET,
          layer_id: "core",
          lat: secondCheckpoint.latitude,
          lng: secondCheckpoint.longitude
        })
        .expect(200)
    ]);

    const listEntry = listResponse.body.routes.find((item: { routeId: string }) => item.routeId === route.routeId);
    expect(listEntry).toBeTruthy();
    expect(listEntry.progress.completedCheckpointCount).toBe(
      detailResponse.body.route.progress.completedCheckpointCount
    );
    expect(listEntry.progress.nextCheckpointRef.entityId).toBe(
      detailResponse.body.route.progress.nextCheckpointRef.entityId
    );
  });
});
