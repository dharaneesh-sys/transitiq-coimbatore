import { ArrowRight, CheckCircle2, Clock, Leaf, Route, ShieldCheck, Timer } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SimulationResult } from "../types/api";

interface FleetOptimizerViewProps {
  result: SimulationResult;
}

export function FleetOptimizerView({ result }: FleetOptimizerViewProps) {
  const { solver, corridors, bus_transfers, bunching_controls, route_recommendations, carbon_roi } = result;

  const chartData = corridors.map((c) => ({
    name: c.route_id,
    Before: c.load_factor_before,
    After: c.load_factor_after,
  }));

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Top mathematical proof strip */}
        <div className="grid gap-3 md:grid-cols-4">
          <div className="rounded-lg border border-[#14B8D4]/30 bg-[#111722] p-4 md:col-span-2">
            <div className="flex items-center justify-between">
              <div className="font-display text-sm font-semibold text-white">
                {solver.engine} — global optimality proof
              </div>
              <span className="font-mono-num rounded bg-[#22C55E]/15 px-2 py-0.5 text-[10px] font-semibold text-[#4ADE80]">
                {solver.status} · {solver.solve_time_ms} ms
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[#8C9BAE]">MILP overload</div>
                <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#4ADE80]">
                  {solver.milp_total_overload} pax
                </div>
              </div>
              <div>
                <div className="text-[#8C9BAE]">Greedy baseline</div>
                <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#F59E0B]">
                  {solver.greedy_total_overload} pax
                </div>
              </div>
              <div>
                <div className="text-[#8C9BAE]">Fleet conserved</div>
                <div className="font-mono-num mt-0.5 text-lg font-semibold text-white">
                  {solver.total_fleet_after} / {solver.total_fleet_before} buses
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4">
            <div className="flex items-center gap-1.5 text-xs text-[#8C9BAE]">
              <Leaf className="h-3.5 w-3.5 text-[#2DD4BF]" />
              Daily carbon impact
            </div>
            <div className="font-mono-num mt-1 text-xl font-semibold text-[#2DD4BF]">
              {carbon_roi.co2_saved_kg_day} kg CO₂
            </div>
            <div className="font-mono-num mt-0.5 text-[11px] text-[#64748B]">
              {carbon_roi.fuel_saved_liters_day} L diesel saved / day
            </div>
          </div>

          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4">
            <div className="flex items-center gap-1.5 text-xs text-[#8C9BAE]">
              <Timer className="h-3.5 w-3.5 text-[#14B8D4]" />
              Municipal ROI ledger
            </div>
            <div className="font-mono-num mt-1 text-xl font-semibold text-white">
              ₹{carbon_roi.annual_savings_inr_lakhs} L/yr
            </div>
            <div className="font-mono-num mt-0.5 text-[11px] text-[#64748B]">
              {carbon_roi.passenger_hours_saved_day} pax-hrs saved / day
            </div>
          </div>
        </div>

        {/* Chart + Bus Transfer Plan */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  Corridor load factor before and after MILP
                </h3>
                <p className="text-[11px] text-[#8C9BAE]">Target operating band is ≤ 85% load; 100% triggers overload.</p>
              </div>
            </div>
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
                  <XAxis dataKey="name" stroke="#8C9BAE" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#8C9BAE" tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D131D",
                      border: "1px solid #2A3649",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <ReferenceLine y={100} stroke="#EF4444" strokeDasharray="4 4" label={{ value: "100% cap", fill: "#FCA5A5", fontSize: 10 }} />
                  <ReferenceLine y={85} stroke="#22C55E" strokeDasharray="4 4" label={{ value: "85% target", fill: "#86EFAC", fontSize: 10 }} />
                  <Bar dataKey="Before" fill="#EF4444" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="After" fill="#14B8D4" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4 lg:col-span-5">
            <h3 className="font-display text-sm font-semibold text-white">
              Recommended bus transfers
            </h3>
            <p className="mb-3 text-[11px] text-[#8C9BAE]">
              Zero new buses purchased; redistributed strictly within equity bounds.
            </p>
            {bus_transfers.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-[#1F2937] bg-[#0A0E14] p-4 text-xs text-[#8C9BAE]">
                <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" />
                Current fleet allocation is already optimal for this scenario.
              </div>
            ) : (
              <div className="space-y-2.5">
                {bus_transfers.map((tr, idx) => (
                  <div
                    key={`${tr.from_route_id}-${tr.to_route_id}-${idx}`}
                    className="rounded-md border border-[#1F2937] bg-[#0A0E14] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <span className="font-mono-num text-[#38BDF8]">{tr.from_route_id}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
                        <span className="font-mono-num text-[#14B8D4]">{tr.to_route_id}</span>
                      </div>
                      <span className="font-mono-num rounded bg-[#14B8D4]/15 px-2 py-0.5 text-[11px] font-semibold text-[#67E8F9]">
                        +{tr.buses} {tr.buses === 1 ? "bus" : "buses"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">{tr.reason}</p>
                    {tr.equity_protected && (
                      <div className="mt-2 flex items-center gap-1 text-[10px] text-[#4ADE80]">
                        <ShieldCheck className="h-3 w-3" />
                        Donor minimum-service floor preserved
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bus-Bunching Predictor & Control-Point Holding Table */}
        <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-white">
                <Clock className="h-4 w-4 text-[#A78BFA]" />
                AI bus-bunching predictor and holding control
              </h3>
              <p className="text-[11px] text-[#8C9BAE]">
                Predicts headway variance under Coimbatore traffic volatility and assigns control-point hold seconds to prevent bus platooning.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F2937] text-[11px] text-[#8C9BAE]">
                  <th className="py-2 pr-3 font-medium">Corridor</th>
                  <th className="py-2 pr-3 font-medium">Timing hub</th>
                  <th className="py-2 pr-3 font-medium">Bunching risk</th>
                  <th className="py-2 pr-3 font-medium">Headway CV</th>
                  <th className="py-2 pr-3 font-medium">Hold instruction</th>
                  <th className="py-2 font-medium text-right">Wait saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2937]/70">
                {bunching_controls.map((bc) => (
                  <tr key={bc.route_id} className="hover:bg-[#172030]/40">
                    <td className="py-2.5 pr-3 font-medium text-white">
                      <span className="font-mono-num mr-1.5 text-[#14B8D4]">{bc.route_id}</span>
                      <span className="text-[#94A3B8]">{bc.route_name}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-[#CBD5E1]">{bc.timing_hub_name}</td>
                    <td className="font-mono-num py-2.5 pr-3">
                      <span className="text-[#FCA5A5]">{bc.bunching_risk_before_pct}%</span>
                      <span className="mx-1.5 text-[#64748B]">→</span>
                      <span className="text-[#4ADE80]">{bc.bunching_risk_after_pct}%</span>
                    </td>
                    <td className="font-mono-num py-2.5 pr-3 text-[#94A3B8]">
                      {bc.headway_cv_before} → {bc.headway_cv_after}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="font-mono-num rounded bg-[#A78BFA]/15 px-2 py-0.5 text-[11px] font-medium text-[#DDD6FE]">
                        Hold {bc.recommended_hold_sec}s
                      </span>
                    </td>
                    <td className="font-mono-num py-2.5 text-right font-medium text-[#4ADE80]">
                      -{bc.wait_time_saved_min} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* NetworkX Traffic-Aware Bypass Comparison */}
        <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4">
          <div className="mb-3">
            <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-white">
              <Route className="h-4 w-4 text-[#14B8D4]" />
              NetworkX traffic-aware bypass routing
            </h3>
            <p className="text-[11px] text-[#8C9BAE]">
              Evaluates elevated flyovers and arterial bypasses while enforcing 100% essential-stop coverage.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {route_recommendations.map((rec) => (
              <div
                key={rec.route_id}
                className={`rounded-md border p-3 ${
                  rec.recommend_bypass
                    ? "border-[#A78BFA]/50 bg-[#A78BFA]/5"
                    : "border-[#1F2937] bg-[#0A0E14]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-semibold text-white">{rec.route_id}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      rec.recommend_bypass
                        ? "bg-[#A78BFA]/20 text-[#DDD6FE]"
                        : "bg-[#172030] text-[#8C9BAE]"
                    }`}
                  >
                    {rec.recommend_bypass ? `Save ${rec.time_saved_min} min` : "Keep primary"}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-[#E2E8F0]">{rec.bypass_name}</div>
                <div className="font-mono-num mt-2 flex gap-4 text-[11px] text-[#94A3B8]">
                  <span>Primary: {rec.primary_time_min}m</span>
                  <span>Bypass: {rec.bypass_time_min}m</span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[#8C9BAE]">{rec.reason}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
