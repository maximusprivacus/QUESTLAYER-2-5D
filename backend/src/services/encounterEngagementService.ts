import { randomUUID } from "node:crypto";

import type { DatabaseAdapter } from "../types/domain.js";
import type { EncounterEngageResponseDTO } from "../../../shared/dto/index.js";
import {
  buildV2EncounterReadResponse,
  mapEncounterEngagement,
  mapEncounterPrompt
} from "./encounterReadService.js";
import {
  getActiveEncounterEngagement,
  getEncounterEngagementByClientRequestId,
  projectEncounterById,
  type EncounterEngagementRow
} from "./encounterRuntimeService.js";
import { ApiError } from "./errors.js";
import { normalizeDbTimestamp } from "./questRuntimeService.js";
import { resolveEncounterTemplateDefaults } from "./encounterTemplateService.js";

async function createEncounterEngagement(
  db: DatabaseAdapter,
  input: {
    encounterId: string;
    layerId: string;
    walletAddress: string;
    clientRequestId?: string;
    expiresAt: string | null;
    promptKind: "riddle_question";
    promptText: string;
    hintText: string | null;
    expectedAnswer: string;
  }
): Promise<EncounterEngagementRow> {
  const result = await db.query<EncounterEngagementRow>(
    `
      INSERT INTO encounter_engagements (
        engagement_id,
        encounter_id,
        layer_id,
        wallet_address,
        client_request_id,
        engagement_revision,
        prompt_kind,
        prompt_text,
        hint_text,
        expected_answer,
        expires_at
      )
      VALUES (
        gen_random_uuid(),
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9,
        $10::timestamptz
      )
      RETURNING
        engagement_id,
        encounter_id,
        layer_id,
        wallet_address,
        client_request_id,
        engagement_revision,
        prompt_kind,
        prompt_text,
        hint_text,
        expected_answer,
        started_at,
        expires_at,
        resolved_at,
        closed_at,
        answer_submitted,
        outcome_status,
        fail_count,
        reward_committed,
        last_resolve_request_id,
        status
    `,
    [
      input.encounterId,
      input.layerId,
      input.walletAddress,
      input.clientRequestId ?? null,
      randomUUID(),
      input.promptKind,
      input.promptText,
      input.hintText,
      input.expectedAnswer,
      input.expiresAt
    ]
  );

  const engagement = result.rows[0];
  if (!engagement) {
    throw new ApiError(500, "Failed to create encounter engagement.");
  }
  return engagement;
}

export async function startEncounterEngagement(
  db: DatabaseAdapter,
  input: {
    encounterId: string;
    walletAddress: string;
    layerId?: string;
    lat: number;
    lng: number;
    clientRequestId?: string;
  }
): Promise<EncounterEngageResponseDTO> {
  if (!input.walletAddress) {
    throw new ApiError(400, "wallet_address is required.");
  }

  if (input.clientRequestId) {
    const byRequestId = await getEncounterEngagementByClientRequestId(
      db,
      input.walletAddress,
      input.clientRequestId
    );
    if (byRequestId) {
      if (byRequestId.encounter_id !== input.encounterId) {
        throw new ApiError(409, "client_request_id already used for another encounter.");
      }

      const encounter = await buildV2EncounterReadResponse(db, {
        encounterId: input.encounterId,
        walletAddress: input.walletAddress,
        layerId: input.layerId,
        lat: input.lat,
        lng: input.lng
      });
      return {
        meta: encounter.meta,
        encounter: encounter.encounter,
        engagement: mapEncounterEngagement(byRequestId)!,
        prompt: mapEncounterPrompt(byRequestId)!
      };
    }
  }

  const projected = await projectEncounterById(db, {
    encounterId: input.encounterId,
    walletAddress: input.walletAddress,
    layerId: input.layerId,
    playerPosition: {
      latitude: input.lat,
      longitude: input.lng
    }
  });
  if (!projected) {
    throw new ApiError(404, "Encounter not found.");
  }

  if (projected.projection.availabilityState === "expired") {
    throw new ApiError(409, "Encounter has expired and cannot be engaged.");
  }
  if (!projected.projection.isVisibleInSlice) {
    throw new ApiError(409, "Encounter is no longer visible and cannot be engaged.");
  }
  if (!projected.projection.engageable) {
    throw new ApiError(409, "Encounter is not currently engageable.", {
      reasons: projected.projection.gatingReasons
    });
  }

  const existingActive = await getActiveEncounterEngagement(
    db,
    input.encounterId,
    input.walletAddress
  );
  if (existingActive) {
    const encounter = await buildV2EncounterReadResponse(db, {
      encounterId: input.encounterId,
      walletAddress: input.walletAddress,
      layerId: input.layerId,
      lat: input.lat,
      lng: input.lng
    });
    return {
      meta: encounter.meta,
      encounter: encounter.encounter,
      engagement: mapEncounterEngagement(existingActive)!,
      prompt: mapEncounterPrompt(existingActive)!
    };
  }

  const expiresAt = projected.projection.expiresAt
    ? new Date(
        Math.min(
          Date.parse(projected.projection.expiresAt),
          Date.now() + 180_000
        )
      ).toISOString()
    : new Date(Date.now() + 180_000).toISOString();
  const prompt = (
    await resolveEncounterTemplateDefaults(db, {
      layerId: projected.projection.layerId,
      source: projected.zone
    })
  ).promptDefaults;

  const engagement = await createEncounterEngagement(db, {
    encounterId: input.encounterId,
    layerId: projected.projection.layerId,
    walletAddress: input.walletAddress,
    clientRequestId: input.clientRequestId,
    expiresAt,
    promptKind: prompt.promptKind,
    promptText: prompt.promptText,
    hintText: prompt.hintText,
    expectedAnswer: prompt.expectedAnswer
  });

  await db.query(
    `
      UPDATE encounter_runtime_spawns
      SET status = 'engaged',
          last_seen_at = $2::timestamptz
      WHERE encounter_id = $1
    `,
    [input.encounterId, normalizeDbTimestamp(engagement.started_at) ?? new Date().toISOString()]
  );

  const encounter = await buildV2EncounterReadResponse(db, {
    encounterId: input.encounterId,
    walletAddress: input.walletAddress,
    layerId: input.layerId,
    lat: input.lat,
    lng: input.lng
  });

  return {
    meta: encounter.meta,
    encounter: encounter.encounter,
    engagement: mapEncounterEngagement(engagement)!,
    prompt: mapEncounterPrompt(engagement)!
  };
}
