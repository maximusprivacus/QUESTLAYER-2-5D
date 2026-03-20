import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { evaluateCell, resetEvaluateReplayCache } from "../services/evaluateService.js";
import { getFocusGridCell, listGridCells } from "../services/gridService.js";
import { getProfile } from "../services/profileService.js";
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
    throw new Error("Expected an active core zone for v2 encounter resolve tests.");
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

async function spawnEncounter(db: DatabaseAdapter, walletAddress: string) {
  const zone = await getActiveCoreZone(db);
  const position = {
    latitude: zone.latitude,
    longitude: zone.longitude
  };
  const { currentCell, alternateCell } = await getCurrentAndAlternateCell(db, zone.layerId, position);
  const evaluateResponse = await evaluateCell(db, zone.layerId, currentCell.cellCode, {
    walletAddress,
    prevCellCode: alternateCell.cellCode,
    lat: position.latitude,
    lng: position.longitude
  });
  const encounter = evaluateResponse.visibility.encounters[0];
  if (!encounter) {
    throw new Error("Expected encounter to spawn.");
  }

  return {
    zone,
    position,
    currentCellCode: currentCell.cellCode,
    encounterId: encounter.encounterId,
    encounterKind: encounter.encounterKind
  };
}

async function engageEncounter(
  app: ReturnType<typeof createApp>,
  input: {
    encounterId: string;
    walletAddress: string;
    lat: number;
    lng: number;
    clientRequestId?: string;
  }
) {
  const response = await request(app)
    .post(`/v2/encounters/${input.encounterId}/engage`)
    .send({
      wallet_address: input.walletAddress,
      lat: input.lat,
      lng: input.lng,
      client_request_id: input.clientRequestId
    })
    .expect(200);

  return response.body as {
    engagement: {
      engagementId: string;
      engagementRevision: string;
    };
    prompt: {
      promptText: string;
    };
  };
}

async function countEncounterRewardClaims(
  db: DatabaseAdapter,
  encounterId: string,
  walletAddress: string
) {
  const result = await db.query<{ count: number | string }>(
    `
      SELECT COUNT(*)::int AS count
      FROM encounter_reward_claims
      WHERE encounter_id = $1
        AND wallet_address = $2
    `,
    [encounterId, walletAddress]
  );
  return Number(result.rows[0]?.count ?? 0);
}

describe("v2 encounter resolve endpoint", () => {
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
    resetEvaluateReplayCache();
    resetDb();
  });

  it("resolves successfully with the correct answer", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: DEFAULT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude,
      clientRequestId: "encounter-resolve-success-engage"
    });
    const beforeProfile = await getProfile(db, DEFAULT_TEST_WALLET);

    const response = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: spawned.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude,
        client_request_id: "encounter-resolve-success"
      })
      .expect(200);

    const afterProfile = await getProfile(db, DEFAULT_TEST_WALLET);
    expect(response.body.outcome).toBe("success");
    expect(response.body.rewardClaims).toHaveLength(1);
    expect(response.body.profileOverlayDelta?.xpDelta).toBeGreaterThan(0);
    expect(afterProfile.xp).toBe(beforeProfile.xp + response.body.profileOverlayDelta.xpDelta);
    expect(response.body.encounter.latestOutcome.outcome).toBe("success");
    expect(response.body.encounter.runtime.engageable).toBe(false);
    expect(response.body.encounter.runtime.gating.reasons).toContain("cooldown_active");
  });

  it("fails resolve with an incorrect answer", async () => {
    const spawned = await spawnEncounter(db, ALT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: ALT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    const response = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: ALT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: "wrong answer",
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(response.body.outcome).toBe("fail");
    expect(response.body.rewardClaims).toHaveLength(0);
    expect(response.body.encounter.latestOutcome.outcome).toBe("fail");
    expect(response.body.encounter.runtime.engageable).toBe(false);
    expect(response.body.encounter.runtime.gating.reasons).toContain("cooldown_active");
  });

  it("rejects stale engagement revisions", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: DEFAULT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    const response = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: `${engaged.engagement.engagementRevision}-stale`,
        answer: spawned.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(409);

    expect(response.body.error).toMatch(/stale engagement revision/i);
  });

  it("does not duplicate reward or outcome side effects on duplicate resolve", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: DEFAULT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    const first = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: spawned.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const second = await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: spawned.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(second.body.outcome).toBe("success");
    expect(second.body.rewardClaims[0].claimId).toBe(first.body.rewardClaims[0].claimId);
    expect(await countEncounterRewardClaims(db, spawned.encounterId, DEFAULT_TEST_WALLET)).toBe(1);
  });

  it("updates encounter read state correctly after successful resolve", async () => {
    const spawned = await spawnEncounter(db, ALT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: ALT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: ALT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: spawned.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    const readResponse = await request(app)
      .get(`/v2/encounters/${spawned.encounterId}`)
      .query({
        wallet_address: ALT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(readResponse.body.encounter.latestOutcome.outcome).toBe("success");
    expect(readResponse.body.encounter.latestOutcome.rewardClaim).not.toBeNull();
    expect(readResponse.body.encounter.activeEngagement).toBeNull();
  });

  it("makes failed encounters cooldown-gated and non-engageable", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: DEFAULT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: "incorrect",
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    const readResponse = await request(app)
      .get(`/v2/encounters/${spawned.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    expect(readResponse.body.encounter.runtime.engageable).toBe(false);
    expect(readResponse.body.encounter.runtime.gating.reasons).toContain("cooldown_active");
  });

  it("keeps evaluate, read, and resolve consistent for the same player context", async () => {
    const spawned = await spawnEncounter(db, DEFAULT_TEST_WALLET);
    const engaged = await engageEncounter(app, {
      encounterId: spawned.encounterId,
      walletAddress: DEFAULT_TEST_WALLET,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    await request(app)
      .post(`/v2/encounters/${spawned.encounterId}/resolve`)
      .send({
        wallet_address: DEFAULT_TEST_WALLET,
        engagement_id: engaged.engagement.engagementId,
        engagement_revision: engaged.engagement.engagementRevision,
        answer: spawned.encounterKind,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);

    const readResponse = await request(app)
      .get(`/v2/encounters/${spawned.encounterId}`)
      .query({
        wallet_address: DEFAULT_TEST_WALLET,
        lat: spawned.position.latitude,
        lng: spawned.position.longitude
      })
      .expect(200);
    const evaluateResponse = await evaluateCell(db, spawned.zone.layerId, spawned.currentCellCode, {
      walletAddress: DEFAULT_TEST_WALLET,
      prevCellCode: spawned.currentCellCode,
      lat: spawned.position.latitude,
      lng: spawned.position.longitude
    });

    expect(evaluateResponse.visibility.encounters.some((entry) => entry.encounterId === spawned.encounterId)).toBe(
      false
    );
    expect(readResponse.body.encounter.latestOutcome.outcome).toBe("success");
    expect(readResponse.body.encounter.runtime.gating.reasons).toContain("cooldown_active");
  });
});
