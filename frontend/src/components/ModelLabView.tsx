import { useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ForecastPoint, HotspotsPayload, MlMetricsPayload, SimulationResult } from "../types/api";

interface ModelLabViewProps {
  metrics: MlMetricsPayload | null;
  simulation: SimulationResult | null;
  forecast24h: ForecastPoint[];
  forecastRouteId: string;
  onForecastRouteChange: (routeId: string) => void;
  hotspots: HotspotsPayload | null;
  onRetrain: () => Promise<void>;
}

export function ModelLabView({
  metrics,
  simulation,
  forecast24h,
  forecastRouteId,
  onForecastRouteChange,
  hotspots,
  onRetrain,
}: ModelLabViewProps) {
  const [retraining, setRetraining] = useState(false);
  const [retrainError, setRetrainError] = useState<string | null>(null);

  const selectedCorridor =
    simulation?.corridors.find((c) => c.route_id === forecastRouteId) ?? simulation?.corridors[0];

  const handleRetrain = async () => {
    setRetraining(true);
    setRetrainError(null);
    try {
      await onRetrain();
    } catch (err) {
      setRetrainError(err instanceof Error ? err.message : "Retraining failed");
    } finally {
      setRetraining(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header row */}
        {retrainError && (
          <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
            {retrainError}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              AI/ML validation & explainability lab
            </h2>
            <p className="text-xs text-[#8C9BAE]">
              {metrics
                ? `${metrics.dataset_rows.toLocaleString()} hourly Coimbatore telemetry rows · ${metrics.split_strategy} · Last trained ${metrics.last_trained_at}`
                : "Loading model telemetry…"}
            </p>
          </div>
          <button
            onClick={handleRetrain}
            disabled={retraining}
            className="flex items-center gap-2 rounded-md border border-[#14B8D4]/50 bg-[#14B8D4]/15 px-3 py-1.5 text-xs font-medium text-[#7CE4F5] transition-colors hover:bg-[#14B8D4]/25 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retraining ? "animate-spin" : ""}`} />
            {retraining ? "Retraining XGBoost + LightGBM…" : "Retrain models live"}
          </button>
        </div>

        {/* Model benchmark table */}
        {metrics && (
          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4">
            <h3 className="font-display mb-3 text-sm font-semibold text-white">
              Out-of-sample test benchmark (zero temporal leakage)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2937] text-[11px] text-[#8C9BAE]">
                    <th className="py-2 pr-4 font-medium">Model</th>
                    <th className="py-2 pr-4 font-medium">Architecture</th>
                    <th className="py-2 pr-4 font-medium">MAE</th>
                    <th className="py-2 pr-4 font-medium">RMSE</th>
                    <th className="py-2 pr-4 font-medium">R² Score</th>
                    <th className="py-2 font-medium">MAPE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2937]/70">
                  {metrics.models.map((m) => (
                    <tr key={m.name} className={m.is_active ? "bg-[#14B8D4]/5" : ""}>
                      <td className="py-2.5 pr-4 font-medium text-white">
                        {m.name}
                        {m.is_active && (
                          <span className="ml-2 rounded bg-[#22C55E]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#4ADE80]">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-[#8C9BAE]">{m.type}</td>
                      <td className="font-mono-num py-2.5 pr-4 text-[#E2E8F0]">{m.mae} pax</td>
                      <td className="font-mono-num py-2.5 pr-4 text-[#E2E8F0]">{m.rmse} pax</td>
                      <td className="font-mono-num py-2.5 pr-4 font-semibold text-[#4ADE80]">{m.r2}</td>
                      <td className="font-mono-num py-2.5 text-[#CBD5E1]">{m.mape}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 24-hour forecast + TreeSHAP attribution */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  24-hour ML demand curve with 90% interval
                </h3>
                <p className="text-[11px] text-[#8C9BAE]">Live XGBoost + LightGBM ensemble inference across 24 hours.</p>
              </div>
              <select
                value={forecastRouteId}
                onChange={(e) => onForecastRouteChange(e.target.value)}
                className="rounded-md border border-[#1F2937] bg-[#0A0E14] px-2.5 py-1 text-xs text-white outline-none focus:border-[#14B8D4]"
              >
                {(simulation?.corridors ?? []).map((c) => (
                  <option key={c.route_id} value={c.route_id}>
                    {c.route_id} · {c.short_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecast24h}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
                  <XAxis dataKey="hour" stroke="#8C9BAE" tick={{ fontSize: 10 }} interval={2} />
                  <YAxis stroke="#8C9BAE" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D131D",
                      border: "1px solid #2A3649",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  {forecast24h[0] && (
                    <ReferenceLine
                      y={forecast24h[0].baseline_capacity}
                      stroke="#EF4444"
                      strokeDasharray="4 4"
                      label={{ value: "Baseline cap", fill: "#FCA5A5", fontSize: 10 }}
                    />
                  )}
                  <Area type="monotone" dataKey="upper_90" stroke="none" fill="#14B8D4" fillOpacity={0.12} name="90% upper" isAnimationActive={false} />
                  <Area type="monotone" dataKey="predicted" stroke="#14B8D4" strokeWidth={2} fill="#14B8D4" fillOpacity={0.18} name="Ensemble forecast" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Native TreeSHAP Explainability */}
          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4 lg:col-span-5">
            <h3 className="font-display text-sm font-semibold text-white">
              TreeSHAP explanation · {selectedCorridor?.route_id ?? ""}
            </h3>
            <p className="mb-3 text-[11px] text-[#8C9BAE]">
              Exact XGBoost booster attribution explaining why this demand was forecast.
            </p>
            {selectedCorridor && (
              <>
                <div className="font-mono-num mb-3 flex items-center justify-between rounded bg-[#0A0E14] px-3 py-2 text-xs">
                  <span className="text-[#8C9BAE]">Base: {selectedCorridor.shap.base_value} pax</span>
                  <span className="font-semibold text-[#14B8D4]">XGB output: {selectedCorridor.shap.prediction} pax</span>
                </div>
                <div className="h-[205px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={selectedCorridor.shap.drivers}
                      layout="vertical"
                      margin={{ left: 10, right: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" horizontal={false} />
                      <XAxis type="number" stroke="#8C9BAE" tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="driver" width={145} stroke="#CBD5E1" tick={{ fontSize: 10 }} />
                      <ReferenceLine x={0} stroke="#475569" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0D131D",
                          border: "1px solid #2A3649",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="impact" radius={[0, 3, 3, 0]} isAnimationActive={false}>
                        {selectedCorridor.shap.drivers.map((d, i) => (
                          <Cell key={i} fill={d.impact >= 0 ? "#14B8D4" : "#F59E0B"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Global Feature Importance + DBSCAN Hotspots */}
        <div className="grid gap-4 lg:grid-cols-12">
          {metrics && (
            <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4 lg:col-span-5">
              <h3 className="font-display mb-3 text-sm font-semibold text-white">
                Global feature importance (gain blend)
              </h3>
              <div className="space-y-2">
                {metrics.feature_importance.slice(0, 8).map((f) => (
                  <div key={f.feature} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#CBD5E1]">{f.label}</span>
                      <span className="font-mono-num text-[#14B8D4]">{f.importance}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0A0E14]">
                      <div
                        className="h-full rounded-full bg-[#14B8D4]"
                        style={{ width: `${Math.min(100, f.importance * 2.5)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hotspots && (
            <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Sparkles className="h-4 w-4 text-[#F43F5E]" />
                    DBSCAN underserved commuter hotspots
                  </h3>
                  <p className="text-[11px] text-[#8C9BAE]">
                    {hotspots.total_pings} GPS pings · {hotspots.cluster_count} density clusters · {hotspots.noise_pings} noise outliers removed
                  </p>
                </div>
                <span className="font-mono-num rounded bg-[#F472B6]/15 px-2 py-0.5 text-[10px] font-medium text-[#F9A8D4]">
                  Est. {hotspots.proposed_feeder.estimated_daily_capture} pax/day capture
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {hotspots.clusters.map((cl) => (
                  <div key={cl.cluster_id} className="rounded-md border border-[#1F2937] bg-[#0A0E14] p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">{cl.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          cl.underserved
                            ? "bg-[#F43F5E]/20 text-[#FDA4AF]"
                            : "bg-[#F59E0B]/20 text-[#FCD34D]"
                        }`}
                      >
                        {cl.distance_to_stop_km} km gap
                      </span>
                    </div>
                    <div className="font-mono-num mt-1 text-[11px] text-[#14B8D4]">
                      ~{cl.estimated_hourly_demand} pax/hr ({cl.ping_count} pings)
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#8C9BAE]">{cl.recommended_action}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
