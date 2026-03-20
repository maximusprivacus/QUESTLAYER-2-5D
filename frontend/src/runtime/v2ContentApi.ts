import type {
  EncounterEngageResponseDTO,
  EncounterResolveResponseDTO,
  PlaceReadDetailDTO,
  V2RouteListResponseDTO,
  V2RouteReadResponseDTO,
  V2EncounterListResponseDTO,
  V2EncounterReadResponseDTO,
  V2QuestListResponseDTO,
  V2QuestReadResponseDTO,
  V2PlaceListResponseDTO,
  V2PlaceReadResponseDTO,
  V2ZoneListResponseDTO,
  V2ZoneReadResponseDTO
} from "../../../shared/dto";

const API_BASE =
  typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "/api/backend")
    : "/api/backend";

async function v2Fetch<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    signal
  });

  if (!res.ok) {
    let msg = "v2 request failed";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) {
        msg = body.error;
      }
    } catch {
      // ignore parse errors
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

async function v2Mutation<T>(
  path: string,
  input: {
    method: "POST";
    body: Record<string, unknown>;
    signal?: AbortSignal;
  }
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: input.method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input.body),
    signal: input.signal
  });

  if (!res.ok) {
    let msg = "v2 request failed";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) {
        msg = body.error;
      }
    } catch {
      // ignore parse errors
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

function buildQuery(
  params: Record<string, string | number | boolean | undefined>
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") {
      continue;
    }
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export function fetchV2ZoneList(opts?: {
  walletAddress?: string;
  layerId?: string;
  lat?: number;
  lng?: number;
  query?: string;
  availability?: "active" | "gated" | "inactive";
  placeId?: string;
  zoneKind?: "standard" | "event" | "staker_gate";
  limit?: number;
  signal?: AbortSignal;
}): Promise<V2ZoneListResponseDTO> {
  return v2Fetch<V2ZoneListResponseDTO>(
    `/v2/zones${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      lat: opts?.lat,
      lng: opts?.lng,
      query: opts?.query,
      availability: opts?.availability,
      place_id: opts?.placeId,
      zone_kind: opts?.zoneKind,
      limit: opts?.limit
    })}`,
    opts?.signal
  );
}

export function fetchV2ZoneDetail(
  zoneId: string,
  opts?: {
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
    signal?: AbortSignal;
  }
): Promise<V2ZoneReadResponseDTO> {
  return v2Fetch<V2ZoneReadResponseDTO>(
    `/v2/zones/${encodeURIComponent(zoneId)}${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function fetchV2QuestList(opts?: {
  walletAddress?: string;
  layerId?: string;
  zoneId?: string;
  query?: string;
  availability?: "eligible" | "gated" | "completed";
  repeatable?: boolean;
  autoCompletable?: boolean;
  cooldownActive?: boolean;
  lat?: number;
  lng?: number;
  signal?: AbortSignal;
}): Promise<V2QuestListResponseDTO> {
  return v2Fetch<V2QuestListResponseDTO>(
    `/v2/quests${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      zone_id: opts?.zoneId,
      query: opts?.query,
      availability: opts?.availability,
      repeatable: opts?.repeatable,
      auto_completable: opts?.autoCompletable,
      cooldown_active: opts?.cooldownActive,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function fetchV2QuestDetail(
  questId: string,
  opts?: {
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
    signal?: AbortSignal;
  }
): Promise<V2QuestReadResponseDTO> {
  return v2Fetch<V2QuestReadResponseDTO>(
    `/v2/quests/${encodeURIComponent(questId)}${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function fetchV2RouteList(opts?: {
  walletAddress?: string;
  layerId?: string;
  query?: string;
  routeKind?: "linear" | "loop" | "tour";
  progressState?: "idle" | "active" | "completed" | "abandoned" | "invalidated";
  lat?: number;
  lng?: number;
  signal?: AbortSignal;
}): Promise<V2RouteListResponseDTO> {
  return v2Fetch<V2RouteListResponseDTO>(
    `/v2/routes${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      query: opts?.query,
      route_kind: opts?.routeKind,
      progress_state: opts?.progressState,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function fetchV2RouteDetail(
  routeId: string,
  opts?: {
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
    signal?: AbortSignal;
  }
): Promise<V2RouteReadResponseDTO> {
  return v2Fetch<V2RouteReadResponseDTO>(
    `/v2/routes/${encodeURIComponent(routeId)}${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function fetchV2PlaceList(opts?: {
  query?: string;
  placeKind?: "poi" | "landmark" | "venue" | "district_anchor" | "synthetic_anchor";
  region?: string;
  locality?: string;
  lat?: number;
  lng?: number;
  limit?: number;
  signal?: AbortSignal;
}): Promise<V2PlaceListResponseDTO> {
  return v2Fetch<V2PlaceListResponseDTO>(
    `/v2/places${buildQuery({
      query: opts?.query,
      place_kind: opts?.placeKind,
      region: opts?.region,
      locality: opts?.locality,
      lat: opts?.lat,
      lng: opts?.lng,
      limit: opts?.limit
    })}`,
    opts?.signal
  );
}

export function fetchV2EncounterList(opts?: {
  walletAddress?: string;
  layerId?: string;
  zoneId?: string;
  query?: string;
  availability?: "active" | "gated" | "expired";
  engageable?: boolean;
  cooldownActive?: boolean;
  lat?: number;
  lng?: number;
  signal?: AbortSignal;
}): Promise<V2EncounterListResponseDTO> {
  return v2Fetch<V2EncounterListResponseDTO>(
    `/v2/encounters${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      zone_id: opts?.zoneId,
      query: opts?.query,
      availability: opts?.availability,
      engageable: opts?.engageable,
      cooldown_active: opts?.cooldownActive,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function fetchV2EncounterDetail(
  encounterId: string,
  opts?: {
    walletAddress?: string;
    layerId?: string;
    lat?: number;
    lng?: number;
    signal?: AbortSignal;
  }
): Promise<V2EncounterReadResponseDTO> {
  return v2Fetch<V2EncounterReadResponseDTO>(
    `/v2/encounters/${encodeURIComponent(encounterId)}${buildQuery({
      wallet_address: opts?.walletAddress,
      layer_id: opts?.layerId,
      lat: opts?.lat,
      lng: opts?.lng
    })}`,
    opts?.signal
  );
}

export function engageV2Encounter(
  encounterId: string,
  input: {
    walletAddress: string;
    layerId?: string;
    lat: number;
    lng: number;
    clientRequestId?: string;
    signal?: AbortSignal;
  }
): Promise<EncounterEngageResponseDTO> {
  return v2Mutation<EncounterEngageResponseDTO>(`/v2/encounters/${encodeURIComponent(encounterId)}/engage`, {
    method: "POST",
    body: {
      wallet_address: input.walletAddress,
      layer_id: input.layerId,
      lat: input.lat,
      lng: input.lng,
      client_request_id: input.clientRequestId
    },
    signal: input.signal
  });
}

export function resolveV2Encounter(
  encounterId: string,
  input: {
    walletAddress: string;
    layerId?: string;
    engagementId: string;
    engagementRevision: string;
    answer: string;
    lat?: number;
    lng?: number;
    clientRequestId?: string;
    signal?: AbortSignal;
  }
): Promise<EncounterResolveResponseDTO> {
  return v2Mutation<EncounterResolveResponseDTO>(`/v2/encounters/${encodeURIComponent(encounterId)}/resolve`, {
    method: "POST",
    body: {
      wallet_address: input.walletAddress,
      layer_id: input.layerId,
      engagement_id: input.engagementId,
      engagement_revision: input.engagementRevision,
      answer: input.answer,
      lat: input.lat,
      lng: input.lng,
      client_request_id: input.clientRequestId
    },
    signal: input.signal
  });
}

export async function fetchV2PlaceDetail(
  placeId: string,
  opts?: { signal?: AbortSignal }
): Promise<PlaceReadDetailDTO> {
  const response = await v2Fetch<V2PlaceReadResponseDTO>(
    `/v2/places/${encodeURIComponent(placeId)}`,
    opts?.signal
  );
  return response.place;
}
