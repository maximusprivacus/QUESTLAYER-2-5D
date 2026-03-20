import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import type { RouteReadDetailDTO, RouteReadSummaryDTO } from "../../shared/dto";
import { adaptV2RouteDetail, adaptV2RouteSummary } from "../src/game/v2ContentAdapters";

function readFile(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("adaptV2RouteSummary normalizes v2 route summary data for frontend consumption", () => {
  const summary: RouteReadSummaryDTO = {
    ref: { entityType: "route", entityId: "route-1", layerId: "core" },
    routeId: "route-1",
    layerId: "core",
    name: "City Discovery Route",
    slug: "city-discovery-route",
    routeKind: "linear",
    placeRef: { entityType: "place", entityId: "place-1" },
    zoneRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    checkpointCount: 3,
    estimatedDurationMin: 24,
    distanceToStartMeters: 12,
    progress: {
      progressState: "active",
      completedCheckpointCount: 1,
      checkpointCount: 3,
      nextCheckpointRef: { entityType: "route_checkpoint", entityId: "cp-2", layerId: "core" },
      startedAt: "2026-03-25T10:00:00.000Z",
      lastCheckpointAt: "2026-03-25T10:04:00.000Z",
      completedAt: null,
      isActiveSelected: true
    },
    createdAt: "2026-03-25T09:50:00.000Z"
  };

  const adapted = adaptV2RouteSummary(summary);
  assert.equal(adapted.routeKind, "linear");
  assert.equal(adapted.progress.completedCheckpointCount, 1);
  assert.equal(adapted.progress.nextCheckpointRef?.entityId, "cp-2");
});

test("adaptV2RouteDetail preserves ordered checkpoint state", () => {
  const detail: RouteReadDetailDTO = {
    ref: { entityType: "route", entityId: "route-1", layerId: "core" },
    routeId: "route-1",
    layerId: "core",
    name: "City Discovery Route",
    slug: "city-discovery-route",
    routeKind: "loop",
    placeRef: null,
    zoneRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
    checkpointCount: 3,
    estimatedDurationMin: 30,
    distanceToStartMeters: 8,
    progress: {
      progressState: "active",
      completedCheckpointCount: 2,
      checkpointCount: 3,
      nextCheckpointRef: { entityType: "route_checkpoint", entityId: "cp-3", layerId: "core" },
      startedAt: "2026-03-25T10:00:00.000Z",
      lastCheckpointAt: "2026-03-25T10:07:00.000Z",
      completedAt: null,
      isActiveSelected: true
    },
    createdAt: "2026-03-25T09:50:00.000Z",
    checkpoints: [
      {
        ref: { entityType: "route_checkpoint", entityId: "cp-1", layerId: "core" },
        checkpointId: "cp-1",
        checkpointOrder: 1,
        name: "Start",
        location: { lat: 49.75, lng: 13.37 },
        radiusMeters: 25,
        placeRef: null,
        zoneRef: { entityType: "zone", entityId: "zone-1", layerId: "core" },
        status: "completed",
        distanceMeters: 0
      },
      {
        ref: { entityType: "route_checkpoint", entityId: "cp-2", layerId: "core" },
        checkpointId: "cp-2",
        checkpointOrder: 2,
        name: "Middle",
        location: { lat: 49.751, lng: 13.371 },
        radiusMeters: 35,
        placeRef: null,
        zoneRef: { entityType: "zone", entityId: "zone-2", layerId: "core" },
        status: "completed",
        distanceMeters: 10
      },
      {
        ref: { entityType: "route_checkpoint", entityId: "cp-3", layerId: "core" },
        checkpointId: "cp-3",
        checkpointOrder: 3,
        name: "Finish",
        location: { lat: 49.752, lng: 13.372 },
        radiusMeters: 45,
        placeRef: { entityType: "place", entityId: "place-3" },
        zoneRef: { entityType: "zone", entityId: "zone-3", layerId: "core" },
        status: "next",
        distanceMeters: 22
      }
    ]
  };

  const adapted = adaptV2RouteDetail(detail);
  assert.equal(adapted.checkpoints.length, 3);
  assert.equal(adapted.checkpoints[2]?.status, "next");
  assert.equal(adapted.checkpoints[2]?.placeRef?.entityId, "place-3");
});

test("frontend runtime exposes v2 route fetch helpers and adapters without shell UI coupling", () => {
  const runtimeIndex = readFile("frontend/src/runtime/index.ts");
  const v2ContentApi = readFile("frontend/src/runtime/v2ContentApi.ts");
  const adapters = readFile("frontend/src/game/v2ContentAdapters.ts");

  assert.match(v2ContentApi, /fetchV2RouteList/);
  assert.match(v2ContentApi, /fetchV2RouteDetail/);
  assert.match(adapters, /adaptV2RouteSummary/);
  assert.match(adapters, /adaptV2RouteDetail/);
  assert.match(runtimeIndex, /fetchV2RouteList/);
  assert.match(runtimeIndex, /fetchV2RouteDetail/);
});
