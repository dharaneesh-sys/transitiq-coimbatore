import type {
  CommuterResponse,
  ForecastPoint,
  HotspotsPayload,
  MlMetricsPayload,
  NetworkPayload,
  ScenarioInput,
  SimulationResult,
} from "../types/api";

const API_BASE = "/api";

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`API ${path} failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export interface LiveConditionsPayload {
  city: string;
  fetched_at: string;
  weather: {
    source: string;
    live: boolean;
    temp_c: number | null;
    humidity_pct?: number;
    rain_mm: number | null;
    wind_kmph?: number;
    condition: string;
    observed_at?: string;
    error?: string;
  };
  traffic: {
    source: string;
    live: boolean;
    traffic_level: "low" | "moderate" | "heavy" | null;
    avg_speed_kmph: number | null;
    congestion_pct: number | null;
    corridors: {
      route_id: string;
      label: string;
      current_speed_kmph?: number;
      free_flow_speed_kmph?: number;
      congestion_pct?: number;
      error?: string;
    }[];
    setup_hint?: string | null;
  };
}

export const api = {
  getHealth: () =>
    fetchJson<{ status: string; simulation_mode: boolean; offline_ready: boolean; models_loaded: boolean }>("/health"),
  getNetwork: () => fetchJson<NetworkPayload>("/network"),
  getOfflineBasemap: () => fetchJson<GeoJSON.FeatureCollection>("/map/offline-basemap"),
  getLiveConditions: (force = false) =>
    fetchJson<LiveConditionsPayload>(`/live/conditions?force=${force ? "true" : "false"}`),
  simulate: async (
    input: ScenarioInput,
    signal?: AbortSignal,
  ): Promise<{ data: SimulationResult; latencyMs: number }> => {
    const t0 = performance.now();
    const data = await fetchJson<SimulationResult>("/simulate", {
      method: "POST",
      body: JSON.stringify(input),
      signal,
    });
    return { data, latencyMs: Math.round(performance.now() - t0) };
  },
  getForecast24h: (params: {
    route_id: string;
    day_of_week: number;
    rain_mm: number;
    traffic_level: string;
    surge_pct: number;
  }) => {
    const q = new URLSearchParams({
      route_id: params.route_id,
      day_of_week: String(params.day_of_week),
      rain_mm: String(params.rain_mm),
      traffic_level: params.traffic_level,
      surge_pct: String(params.surge_pct),
    });
    return fetchJson<{ route_id: string; dataset_kind: string; interval_method: string; points: ForecastPoint[] }>(
      `/forecast/24h?${q.toString()}`,
    );
  },
  getMlMetrics: () => fetchJson<MlMetricsPayload>("/ml/metrics"),
  retrainModels: () => fetchJson<{ status: string; metrics: MlMetricsPayload }>("/ml/retrain", { method: "POST" }),
  getHotspots: (params: { hour: number; rain_mm: number; surge_pct: number }, signal?: AbortSignal) =>
    fetchJson<HotspotsPayload>("/ml/hotspots", {
      method: "POST",
      body: JSON.stringify(params),
      signal,
    }),
  recommendCommuter: (payload: ScenarioInput & { origin_id: string; destination_id: string }) =>
    fetchJson<CommuterResponse>("/passenger/recommend", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
