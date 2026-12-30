import { useState } from "react";
import { FlaskConical, MapPin, RefreshCw } from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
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
  const [retrainMsg, setRetrainMsg] = useState<string | null>(null);
  const [retrainError, setRetrainError] = useState<string | null>(null);

  const selectedCorridor =
    simulation?.corridors.find((c) => c.route_id === forecastRouteId) ?? simulation?.corridors[0];

  const handleRetrain = async () => {
    setRetraining(true);
    setRetrainError(null);
    setRetrainMsg(null);
    try {
      await onRetrain();
      setRetrainMsg("AI models retrained successfully on the synthetic 90-day split.");
    } catch (err) {
      setRetrainError(err instanceof Error ? err.message : "Could not retrain models right now.");
    } finally {
      setRetraining(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {retrainError && (
          <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#DC2626]">
            {retrainError}
          </div>
        )}
        {retrainMsg && (
          <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs font-medium text-[#15803D]">
            {retrainMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-[#0F172A]">
              How the AI predicts crowds (ML proof)
            </h1>
            <p className="mt-0.5 text-sm text-[#475569]">
              {metrics
                ? `${metrics.dataset_rows.toLocaleString()} hourly records (synthetic corpus). Last trained ${metrics.last_trained_at}.`
                : "Loading AI model details…"}
            </p>
          </div>
          <button
            onClick={handleRetrain}
            disabled={retraining}
            className="flex items-center gap-2 rounded-lg border border-[#0E7490] bg-white px-3.5 py-2 text-xs font-semibold text-[#0E7490] shadow-xs transition-colors hover:bg-[#ECFEFF] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retraining ? "animate-spin" : ""}`} />
            {retraining ? "Retraining AI models…" : "Retrain models live"}
          </button>
        </div>

        {/* Plain-English synthetic data note */}
        {metrics && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <p className="leading-relaxed">
              <strong>Synthetic data note:</strong> {metrics.evaluation_context} Split: {metrics.split_strategy}.
            </p>
          </div>
        )}

        {/* Benchmark table */}
        {metrics && (
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Accuracy test on unseen days (XGBoost + LightGBM vs baseline)
            </h2>
            <p className="mb-3 text-xs text-[#64748B]">
              Higher R² (closer to 1.0) and lower error (MAE / RMSE in passengers) mean better fit to the holdout window.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                    <th className="py-2 pr-4">Model name</th>
                    <th className="py-2 pr-4">Avg error (MAE)</th>
                    <th className="py-2 pr-4">Big-error score (RMSE)</th>
                    <th className="py-2 pr-4">Accuracy score (R²)</th>
                    <th className="py-2">% off (MAPE)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {metrics.models.map((m) => (
                    <tr key={m.name} className={m.is_active ? "bg-[#ECFEFF]" : ""}>
                      <td className="py-2.5 pr-4 font-semibold text-[#0F172A]">
                        {m.name}
                        {m.is_active && (
                          <span className="ml-2 rounded-md bg-[#16A34A] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Used live
                          </span>
                        )}
                      </td>
                      <td className="font-mono-num py-2.5 pr-4 text-[#334155]">±{m.mae} riders</td>
                      <td className="font-mono-num py-2.5 pr-4 text-[#334155]">{m.rmse} riders</td>
                      <td className="font-mono-num py-2.5 pr-4 font-bold text-[#15803D]">{m.r2}</td>
                      <td className="font-mono-num py-2.5 text-[#334155]">{m.mape}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 24-hour curve with PROPER 90% uncertainty band + exact ensemble TreeSHAP */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-[#0F172A]">
                  Expected crowd across 24 hours (with 90% range)
                </h2>
                <p className="text-xs text-[#64748B]">
                  Shaded range covers ~{metrics?.interval.empirical_coverage_pct ?? 90}% of holdout days.
                </p>
              </div>
              <select
                value={forecastRouteId}
                onChange={(e) => onForecastRouteChange(e.target.value)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] outline-none focus:border-[#0E7490]"
              >
                {(simulation?.corridors ?? []).map((c) => (
                  <option key={c.route_id} value={c.route_id}>
                    {c.short_name} ({c.route_id})
                  </option>
                ))}
              </select>
            </div>
            <div className="h-[255px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecast24h}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="hour" stroke="#475569" tick={{ fontSize: 10 }} interval={2} />
                  <YAxis stroke="#475569" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", fontSize: "12px" }}
                    formatter={(value: number, name: string, props: { payload?: ForecastPoint }) => {
                      if (name === "lower_base") return [null, null];
                      if (name === "90% range" && props.payload) {
                        return [`${props.payload.lower_90} – ${props.payload.upper_90} riders`, "90% likely range"];
                      }
                      return [`${value} riders`, name];
                    }}
                  />
                  {forecast24h[0] && (
                    <ReferenceLine
                      y={forecast24h[0].baseline_capacity}
                      stroke="#DC2626"
                      strokeDasharray="4 4"
                      label={{ value: "Current bus capacity", position: "insideTopRight", fill: "#DC2626", fontSize: 10 }}
                    />
                  )}
                  <Area type="monotone" dataKey="lower_90" stackId="ci" stroke="none" fill="transparent" name="lower_base" legendType="none" isAnimationActive={false} />
                  <Area type="monotone" dataKey="band" stackId="ci" stroke="none" fill="#059669" fillOpacity={0.18} name="90% range" isAnimationActive={false} />
                  <Line type="monotone" dataKey="predicted" stroke="#059669" strokeWidth={2.5} dot={false} name="Expected riders" isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-5">
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Why AI predicted this ({selectedCorridor?.short_name ?? ""})
            </h2>
            <p className="mb-3 text-xs text-[#64748B]">
              Exact combined XGBoost + LightGBM explanation (TreeSHAP).
            </p>
            {selectedCorridor && (
              <>
                <div className="font-mono-num mb-3 flex items-center justify-between rounded-lg bg-[#F1F5F9] px-3 py-2 text-xs">
                  <span className="text-[#475569]">Base: {selectedCorridor.shap.base_value}</span>
                  <span className="font-bold text-[#0E7490]">Final: {selectedCorridor.shap.prediction} riders</span>
                </div>
                <div className="h-[210px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={selectedCorridor.shap.drivers} layout="vertical" margin={{ left: 6, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis type="number" stroke="#475569" tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="driver" width={145} stroke="#334155" tick={{ fontSize: 10 }} />
                      <ReferenceLine x={0} stroke="#94A3B8" />
                      <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", fontSize: "12px" }} />
                      <Bar dataKey="impact" name="Rider effect" radius={[0, 3, 3, 0]} isAnimationActive={false}>
                        {selectedCorridor.shap.drivers.map((d, i) => (
                          <Cell key={i} fill={d.kind === "post_model" ? "#065F46" : d.impact >= 0 ? "#059669" : "#6EE7B7"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Factors + Missing bus areas */}
        <div className="grid gap-4 lg:grid-cols-12">
          {metrics && (
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-5">
              <h2 className="font-display mb-3 text-sm font-bold text-[#0F172A]">
                What affects bus crowds most
              </h2>
              <div className="space-y-2.5">
                {metrics.feature_importance.slice(0, 7).map((f) => (
                  <div key={f.feature} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#334155]">{f.label}</span>
                      <span className="font-mono-num font-semibold text-[#0E7490]">{f.importance}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div className="h-full rounded-full bg-[#0E7490]" style={{ width: `${Math.min(100, f.importance * 2.5)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hotspots && (
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-7">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display flex items-center gap-1.5 text-sm font-bold text-[#0F172A]">
                    <MapPin className="h-4 w-4 text-[#E11D48]" />
                    Areas missing nearby buses (DBSCAN, km distance)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Synthetic pings ({hotspots.total_pings}) grouped using real great-circle distance (ε = {hotspots.eps_km} km).
                  </p>
                </div>
                <span className="font-mono-num rounded-md bg-[#FFF1F2] px-2.5 py-1 text-[11px] font-semibold text-[#BE123C]">
                  {hotspots.proposed_feeder.length_km} km loop
                </span>
              </div>
              <p className="mb-3 text-[11px] text-[#64748B]">
                Suggested feeder: <strong>{hotspots.proposed_feeder.name}</strong> ({hotspots.proposed_feeder.routing_method}).
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {hotspots.clusters.map((cl) => (
                  <div key={cl.cluster_id} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A]">{cl.name}</span>
                      <span className="shrink-0 rounded-md bg-[#FFF1F2] px-2 py-0.5 text-[10px] font-semibold text-[#BE123C]">
                        {cl.distance_to_stop_km} km walk
                      </span>
                    </div>
                    <div className="font-mono-num mt-1 text-xs font-semibold text-[#0E7490]">
                      ~{cl.estimated_hourly_demand} riders/hr
                    </div>
                    <p className="mt-1 text-[11px] text-[#475569]">{cl.recommended_action}</p>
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
