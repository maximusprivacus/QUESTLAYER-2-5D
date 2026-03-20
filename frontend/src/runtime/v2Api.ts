// ---------------------------------------------------------------------------
// v2 runtime API helpers – thin fetch wrappers for bootstrap + evaluate
// ---------------------------------------------------------------------------

import type {
  CellEvaluateResponseDTO,
  LayerBootstrapResponseDTO,
} from "../../../shared/dto";

const API_BASE =
  typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "/api/backend")
    : "/api/backend";

async function v2Fetch<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    signal,
  });

  if (!res.ok) {
    let msg = "v2 request failed";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch { /* ignore parse errors */ }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

export function fetchBootstrap(
  layerId: string,
  opts?: {
    walletAddress?: string;
    lat?: number;
    lng?: number;
    signal?: AbortSignal;
  },
): Promise<LayerBootstrapResponseDTO> {
  const params = new URLSearchParams();
  if (opts?.walletAddress) params.set("wallet_address", opts.walletAddress);
  if (opts?.lat !== undefined) params.set("lat", String(opts.lat));
  if (opts?.lng !== undefined) params.set("lng", String(opts.lng));
  const qs = params.toString();
  return v2Fetch<LayerBootstrapResponseDTO>(
    `/v2/layers/${layerId}/bootstrap${qs ? `?${qs}` : ""}`,
    opts?.signal,
  );
}

export function fetchCellEvaluate(
  layerId: string,
  cellCode: string,
  opts?: {
    prevCellCode?: string;
    lat?: number;
    lng?: number;
    clientSeq?: number;
    walletAddress?: string;
    includeVisibility?: boolean;
    signal?: AbortSignal;
  },
): Promise<CellEvaluateResponseDTO> {
  const params = new URLSearchParams();
  if (opts?.prevCellCode) params.set("prev_cell_code", opts.prevCellCode);
  if (opts?.lat !== undefined) params.set("lat", String(opts.lat));
  if (opts?.lng !== undefined) params.set("lng", String(opts.lng));
  if (opts?.clientSeq !== undefined) params.set("client_seq", String(opts.clientSeq));
  if (opts?.walletAddress) params.set("wallet_address", opts.walletAddress);
  if (opts?.includeVisibility !== undefined) {
    params.set("include_visibility", opts.includeVisibility ? "true" : "false");
  }
  const qs = params.toString();
  return v2Fetch<CellEvaluateResponseDTO>(
    `/v2/layers/${layerId}/cells/${encodeURIComponent(cellCode)}/evaluate${qs ? `?${qs}` : ""}`,
    opts?.signal,
  );
}
