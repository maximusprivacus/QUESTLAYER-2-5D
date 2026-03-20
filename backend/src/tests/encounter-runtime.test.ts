import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { projectEncounterVisibilitySlice } from "../services/encounterRuntimeService.js";
import { listZones } from "../services/zoneService.js";
import type { Coordinates, DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import { createReusableTestDatabase } from "./testDb.js";

const DEFAULT_TEST_WALLET = "0x1111111111111111111111111111111111111111";
const ALT_TEST_WALLET = "0x2222222222222222222222222222222222222222";

async function getActiveCoreZone(db: DatabaseAdapter): Promise<ZoneSummary> {
  const { zones } = await listZones(db, DEFAULT_TEST_WALLET, {
    latitude: 49.7475,
    longitude: 13.3776
  });
  const zone = zones.find((entry) => entry.layerId === "core" && entry.lifecycle === "active");
  if (!zone) {
    throw new Error("Expected an active core zone for encounter runtime tests.");
  }
  return zone;
}

async function getCurrentAndAlternateCell(
  db: DatabaseAdapter,
  layerId: string,
  playerPosition: Coordinates
) {
  const currentCell = await getFocusGridCell(db, { layerId, playerPosition });
  if (!currentCell) {
    throw new Error("Expected current focus cell.");
  }

  const nearbyCells = await listGridCells(db, {
    layerId,
    playerPosition,
    maxDistanceMeters: 60,
    limit: 12
  });
  const alternateCell = nearbyCells.find((cell) => cell.cellCode !== currentCell.cellCode);
  if (!alternateCell) {
    throw new Error("Expected alternate nearby cell.");
  }

  return {
    currentCell,
    alternateCell
  };
}

async function countEncounterSpawns(db: DatabaseAdapter, walletAddress: string) {
  const result = await db.query<{ count: number | string }>(
    `
      SELECT COUNT(*)::int AS count
      FROM encounter_runtime_spawns
      WHERE wallet_address = $1
    `,
    [walletAddress]
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function countActiveEncounterSpawns(db: DatabaseAdapter, walletAddress: string) {
  const result = await db.query<{ count: number | string }>(
    `
      SELECT COUNT(*)::int AS count
      FROM encounter_runtime_spawns
      WHERE wallet_address = $1
        AND status IN ('active', 'engaged')
    `,
    [walletAddress]
  );
  return Number(result.rows[0]?.count ?? 0);
}

describe("encounter runtime projection", () => {
  let db: DatabaseAdapter;
  let resetDb: () => void;

  beforeAll(async () => {
    const harness = await createReusableTestDatabase();
    db = harness.db;
    resetDb = harness.reset;
  }, 120_000);

  beforeEach(() => {
    resetEvaluateReplayCache();
    resetDb();
  });

  it("spawns an encounter on a valid authoritative cell transition", async () => {
    const zone = await getActiveCoreZone(db);
    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);

    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: position.latitude,
      lng: position.longitude
    });

    expect(response.visibility.encounters).toHaveLength(1);
    expect(response.events.events.some((event) => event.kind === "encounter_spawned")).toBe(true);
    expect(response.deltas.encounterProgressPatches).toEqual([
      expect.objectContaining({
        encounterId: response.visibility.encounters[0]?.encounterId,
        status: "spawned"
      })
    ]);
    expect(await countEncounterSpawns(db, DEFAULT_TEST_WALLET)).toBe(1);
  });

  it("does not duplicate persisted encounter spawn state on replay", async () => {
    const zone = await getActiveCoreZone(db);
    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);

    const first = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: position.latitude,
      lng: position.longitude
    });
    const second = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: position.latitude,
      lng: position.longitude
    });

    expect(first.visibility.encounters[0]?.encounterId).toBe(second.visibility.encounters[0]?.encounterId);
    expect(second.position.idempotentReplay).toBe(true);
    expect(await countEncounterSpawns(db, ALT_TEST_WALLET)).toBe(1);
    expect(await countActiveEncounterSpawns(db, ALT_TEST_WALLET)).toBe(1);
  });

  it("despawns the active encounter after runtime expiry", async () => {
    const zone = await getActiveCoreZone(db);
    const zonePosition = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, zonePosition);

    const spawned = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: zonePosition.latitude,
      lng: zonePosition.longitude
    });
    expect(spawned.visibility.encounters).toHaveLength(1);

    await db.query(
      `
        UPDATE encounter_runtime_spawns
        SET visible_until_at = NOW() - INTERVAL '1 second'
        WHERE wallet_address = $1
          AND status = 'active'
      `,
      [DEFAULT_TEST_WALLET]
    );

    const expired = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: currentCell.cellCode,
      lat: zonePosition.latitude,
      lng: zonePosition.longitude
    });

    expect(expired.visibility.encounters).toHaveLength(0);
    expect(expired.events.events.some((event) => event.kind === "encounter_despawned")).toBe(true);
    expect(expired.deltas.encounterProgressPatches).toContainEqual(
      expect.objectContaining({
        encounterId: spawned.visibility.encounters[0]?.encounterId,
        status: "despawned"
      })
    );
    expect(await countActiveEncounterSpawns(db, DEFAULT_TEST_WALLET)).toBe(0);
  });

  it("keeps encounters visible but non-engageable when gating rules fail", async () => {
    const zone = await getActiveCoreZone(db);
    await db.query(`UPDATE zones SET min_stake_usd = 500 WHERE zone_id = $1`, [zone.zoneId]);

    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);
    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: position.latitude,
      lng: position.longitude
    });

    expect(response.visibility.encounters).toHaveLength(1);
    expect(response.visibility.encounters[0]?.engageable).toBe(false);
    expect(response.visibility.encounters[0]?.visibilityState).toBe("visible");
    expect(response.visibility.encounters[0]?.gating.reasons).toContain("stake_required");
  });

  it("returns encounter summaries, events, and projection output consistently", async () => {
    const zone = await getActiveCoreZone(db);
    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);
    const response = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
      walletAddress: ALT_TEST_WALLET,
      prevCellCode: alternateCell.cellCode,
      lat: position.latitude,
      lng: position.longitude
    });

    const projected = await projectEncounterVisibilitySlice(db, {
      layerId: zone.layerId,
      walletAddress: ALT_TEST_WALLET,
      playerPosition: position,
      zones: response.visibility.zones
    });

    expect(projected).toHaveLength(response.visibility.encounters.length);
    expect(projected[0]?.encounterId).toBe(response.visibility.encounters[0]?.encounterId);
    expect(projected[0]?.visibilityState).toBe(response.visibility.encounters[0]?.visibilityState);
    expect(projected[0]?.engageable).toBe(response.visibility.encounters[0]?.engageable);
    expect(response.events.events.some((event) => event.kind === "encounter_spawned")).toBe(true);
  });

  it("does not spawn an encounter without a real cell transition", async () => {
    const zone = await getActiveCoreZone(db);
    const position = {
      latitude: zone.latitude,
      longitude: zone.longitude
    };
    const currentCellCode = (
      await getFocusGridCell(db, { layerId: zone.layerId, playerPosition: position })
    )?.cellCode;
    if (!currentCellCode) {
      throw new Error("Expected focus cell for no-transition encounter test.");
    }

    const response = await evaluateCell(db, zone.layerId, currentCellCode, {
      walletAddress: ALT_TEST_WALLET,
      prevCellCode: currentCellCode,
      lat: position.latitude,
      lng: position.longitude
    });

    expect(response.visibility.encounters).toHaveLength(0);
    expect(response.events.events.some((event) => event.kind === "encounter_spawned")).toBe(false);
    expect(await countEncounterSpawns(db, ALT_TEST_WALLET)).toBe(0);
  });
});
