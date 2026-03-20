import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseAdapter, RouteSummary } from "../types/domain.js";
import {
  activateRouteProgress,
  listRoutesBase,
  recordRouteCheckpointReached
} from "../services/routeRuntimeService.js";
import { createReusableTestDatabase } from "./testDb.js";

const TEST_WALLET = "0x5f9c57c2cb7f1d72b3d0aa23f35f0d5dbf012001";

async function getActiveCoreRoute(db: DatabaseAdapter): Promise<RouteSummary> {
  const routes = await listRoutesBase(db, {
    layerId: "core"
  });
  const route = routes.find((entry) => entry.checkpoints.length >= 3);
  if (!route) {
    throw new Error("Expected a seeded core route with at least three checkpoints.");
  }
  return route;
}

describe("route runtime progression", () => {
  let db: DatabaseAdapter;
  let resetDb: () => void;

  beforeAll(async () => {
    const harness = await createReusableTestDatabase();
    db = harness.db;
    resetDb = harness.reset;
  }, 120_000);

  beforeEach(() => {
    resetDb();
  });

  it("activates a route and advances ordered checkpoint progress", async () => {
    const route = await getActiveCoreRoute(db);
    const [firstCheckpoint, secondCheckpoint, thirdCheckpoint] = route.checkpoints;
    if (!firstCheckpoint || !secondCheckpoint || !thirdCheckpoint) {
      throw new Error("Expected first three checkpoints.");
    }

    const activated = await activateRouteProgress(db, {
      routeId: route.routeId,
      walletAddress: TEST_WALLET
    });
    expect(activated.projection.progressState).toBe("active");
    expect(activated.projection.completedCheckpointCount).toBe(0);
    expect(activated.projection.nextCheckpoint?.checkpointId).toBe(firstCheckpoint.checkpointId);

    const afterFirst = await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: firstCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });
    expect(afterFirst.projection.progressState).toBe("active");
    expect(afterFirst.projection.completedCheckpointCount).toBe(1);
    expect(afterFirst.projection.nextCheckpoint?.checkpointId).toBe(secondCheckpoint.checkpointId);

    const afterSecond = await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: secondCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });
    expect(afterSecond.projection.progressState).toBe("active");
    expect(afterSecond.projection.completedCheckpointCount).toBe(2);
    expect(afterSecond.projection.nextCheckpoint?.checkpointId).toBe(thirdCheckpoint.checkpointId);

    const completed = await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: thirdCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });
    expect(completed.projection.progressState).toBe("completed");
    expect(completed.projection.completedCheckpointCount).toBe(route.checkpoints.length);
    expect(completed.projection.nextCheckpoint).toBeNull();
    expect(completed.projection.completedAt).not.toBeNull();
  });

  it("rejects out-of-order checkpoints and keeps duplicate reaches idempotent", async () => {
    const route = await getActiveCoreRoute(db);
    const [firstCheckpoint, secondCheckpoint] = route.checkpoints;
    if (!firstCheckpoint || !secondCheckpoint) {
      throw new Error("Expected first two checkpoints.");
    }

    await expect(
      recordRouteCheckpointReached(db, {
        routeId: route.routeId,
        checkpointId: secondCheckpoint.checkpointId,
        walletAddress: TEST_WALLET
      })
    ).rejects.toMatchObject({
      statusCode: 409
    });

    const firstReach = await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: firstCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });
    const duplicateReach = await recordRouteCheckpointReached(db, {
      routeId: route.routeId,
      checkpointId: firstCheckpoint.checkpointId,
      walletAddress: TEST_WALLET
    });

    expect(firstReach.projection.completedCheckpointCount).toBe(1);
    expect(duplicateReach.projection.completedCheckpointCount).toBe(1);

    const reachCount = await db.query<{ count: string | number }>(
      `
        SELECT COUNT(*)::int AS count
        FROM route_checkpoint_reaches
        WHERE route_id = $1
          AND wallet_address = $2
      `,
      [route.routeId, TEST_WALLET]
    );
    expect(Number(reachCount.rows[0]?.count ?? 0)).toBe(1);
  });
});
