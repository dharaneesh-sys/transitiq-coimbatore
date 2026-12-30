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
    name: c.short_name,
    "Before AI": c.load_factor_before,
    "After AI": c.load_factor_after,
  }));

  return (
    <div className="h-full overflow-y-auto bg-[#F5F7FA] p-4 lg:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Page intro */}
        <div>
          <h1 className="font-display text-xl font-bold text-[#0F172A]">
            Bus redistribution plan (MILP optimizer)
          </h1>
          <p className="mt-0.5 text-sm text-[#475569]">
            Shows which spare buses are moved to crowded roads, how we prevent buses from clumping together, and faster bypass roads — without buying a single new bus.
          </p>
        </div>

        {/* Summary cards */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[#64748B]">Math optimizer vs simple rule</div>
              <span className="font-mono-num rounded-md bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-semibold text-[#15803D]">
                {solver.status} · {solver.solve_time_ms} ms
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-4">
              <div>
                <div className="text-[11px] text-[#64748B]">AI plan (MILP)</div>
                <div className="font-mono-num text-2xl font-bold text-[#16A34A]">
                  {solver.milp_total_overload}
                </div>
                <div className="text-[10px] text-[#475569]">riders still over capacity</div>
              </div>
              <div className="h-10 w-px bg-[#E2E8F0]" />
              <div>
                <div className="text-[11px] text-[#64748B]">Simple greedy rule</div>
                <div className="font-mono-num text-2xl font-bold text-[#D97706]">
                  {solver.greedy_total_overload}
                </div>
                <div className="text-[10px] text-[#475569]">riders still over capacity</div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
              <Leaf className="h-4 w-4 text-[#16A34A]" />
              Cleaner air today
            </div>
            <div className="font-mono-num mt-2 text-2xl font-bold text-[#15803D]">
              {carbon_roi.co2_saved_kg_day} kg CO₂
            </div>
            <div className="mt-1 text-xs text-[#475569]">
              Saves about {carbon_roi.fuel_saved_liters_day} L of diesel fuel per day
            </div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
              <Timer className="h-4 w-4 text-[#0E7490]" />
              Estimated yearly savings
            </div>
            <div className="font-mono-num mt-2 text-2xl font-bold text-[#0F172A]">
              ₹{carbon_roi.annual_savings_inr_lakhs} Lakhs/yr
            </div>
            <div className="mt-1 text-xs text-[#475569]">
              {carbon_roi.passenger_hours_saved_day} passenger-hours saved every day
            </div>
          </div>
        </div>

        {/* Before / After Chart + Bus Transfers */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-7">
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              How full each bus road is (load factor %)
            </h2>
            <p className="mb-3 text-xs text-[#64748B]">
              Below 85% is comfortable. Above 100% means passengers are left behind at stops.
            </p>
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" stroke="#475569" tick={{ fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={45} />
                  <YAxis stroke="#475569" tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #CBD5E1",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "#0F172A",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <ReferenceLine y={100} stroke="#DC2626" strokeDasharray="4 4" label={{ value: "100% Full", position: "insideTopRight", fill: "#DC2626", fontSize: 10 }} />
                  <ReferenceLine y={85} stroke="#16A34A" strokeDasharray="4 4" label={{ value: "85% Target", position: "insideBottomRight", fill: "#15803D", fontSize: 10 }} />
                  <Bar dataKey="Before AI" fill="#DC2626" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="After AI" fill="#0E7490" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-5">
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Exact buses to move ({solver.total_fleet_after} total conserved)
            </h2>
            <p className="mb-3 text-xs text-[#64748B]">
              Taken only from routes that still keep their minimum required buses.
            </p>
            {bus_transfers.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-xs text-[#15803D]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                No bus moves needed — every route already has enough buses.
              </div>
            ) : (
              <div className="space-y-2.5">
                {bus_transfers.map((tr, idx) => (
                  <div
                    key={`${tr.from_route_id}-${tr.to_route_id}-${idx}`}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                        <span>{tr.from_route_name}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
                        <span className="text-[#0E7490]">{tr.to_route_name}</span>
                      </div>
                      <span className="font-mono-num shrink-0 rounded-md bg-[#ECFEFF] px-2 py-0.5 text-[11px] font-bold text-[#0E7490] ring-1 ring-[#0E7490]/20">
                        +{tr.buses} {tr.buses === 1 ? "bus" : "buses"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#475569]">{tr.reason}</p>
                    {tr.equity_protected && (
                      <div className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-[#15803D]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Minimum service protected (equity guard)
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Anti-bunching table */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <Clock className="h-4 w-4 text-[#7C3AED]" />
            Stop buses from clumping together (anti-bunching control)
          </h2>
          <p className="mb-3 text-xs text-[#64748B]">
            In heavy traffic, two buses arrive together and riders wait twice as long. Holding a bus briefly at key stops spaces them evenly again.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2 pr-3">Bus road</th>
                  <th className="py-2 pr-3">Stop to hold briefly</th>
                  <th className="py-2 pr-3">Clumping risk (before → after)</th>
                  <th className="py-2 pr-3">Driver instruction</th>
                  <th className="py-2 text-right">Wait saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {bunching_controls.map((bc) => (
                  <tr key={bc.route_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 pr-3 font-semibold text-[#0F172A]">
                      {bc.route_name}{" "}
                      <span className="font-mono-num text-[11px] font-normal text-[#64748B]">({bc.route_id})</span>
                    </td>
                    <td className="py-2.5 pr-3 text-[#334155]">{bc.timing_hub_name}</td>
                    <td className="font-mono-num py-2.5 pr-3">
                      <span className="text-[#DC2626]">{bc.bunching_risk_before_pct}%</span>
                      <span className="mx-1.5 text-[#94A3B8]">→</span>
                      <span className="font-semibold text-[#16A34A]">{bc.bunching_risk_after_pct}%</span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="font-mono-num rounded-md bg-[#F5F3FF] px-2 py-0.5 text-[11px] font-semibold text-[#6D28D9]">
                        Pause {bc.recommended_hold_sec} sec
                      </span>
                    </td>
                    <td className="font-mono-num py-2.5 text-right font-semibold text-[#15803D]">
                      {bc.wait_time_saved_min > 0 ? `-${bc.wait_time_saved_min} min` : "0 min"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Faster bypass roads */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <Route className="h-4 w-4 text-[#0E7490]" />
            Faster bypass roads (NetworkX routing)
          </h2>
          <p className="mb-3 text-xs text-[#64748B]">
            Checks flyovers and side arterials to skip traffic jams while still stopping at every essential hub (hospitals, colleges, IT parks).
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {route_recommendations.map((rec) => (
              <div
                key={rec.route_id}
                className={`rounded-lg border p-3.5 ${
                  rec.recommend_bypass
                    ? "border-[#7C3AED]/40 bg-[#F5F3FF]"
                    : "border-[#E2E8F0] bg-[#F8FAFC]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">{rec.route_name}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      rec.recommend_bypass
                        ? "bg-[#7C3AED] text-white"
                        : "bg-[#E2E8F0] text-[#475569]"
                    }`}
                  >
                    {rec.recommend_bypass ? `Save ${rec.time_saved_min} min` : "Keep normal road"}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-[#334155]">{rec.bypass_name}</div>
                <div className="font-mono-num mt-2 flex gap-4 text-[11px] text-[#475569]">
                  <span>Normal: {rec.primary_time_min} min</span>
                  <span>Bypass: {rec.bypass_time_min} min</span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[#64748B]">{rec.reason}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
