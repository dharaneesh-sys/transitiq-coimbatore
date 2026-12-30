import type {
  CommuterOption,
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

export const api = {
  getNetwork: () => fetchJson<NetworkPayload>("/network"),
  getOfflineBasemap: () => fetchJson<GeoJSON.FeatureCollection>("/map/offline-basemap"),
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
    return fetchJson<{ route_id: string; points: ForecastPoint[] }>(`/forecast/24h?${q.toString()}`);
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
    fetchJson<{ origin_id: string; destination_id: string; options: CommuterOption[] }>(
      "/passenger/recommend",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
};
