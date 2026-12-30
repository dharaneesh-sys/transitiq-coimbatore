import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Leaf,
  Route,
  ShieldCheck,
  Timer,
} from "lucide-react";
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
  const [showAssumptions, setShowAssumptions] = useState(false);
  const { solver, corridors, bus_transfers, bunching_controls, route_recommendations, carbon_roi, headway_model } =
    result;
  const val = solver.validation;

  const chartData = corridors.map((c) => ({
    name: c.short_name,
    "Before AI": c.load_factor_before,
    "After AI": c.load_factor_after,
  }));

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0F172A]">
            Bus redistribution plan (MILP optimizer)
          </h1>
          <p className="mt-0.5 text-sm text-[#3A5F4E]">
            Shows which spare buses are moved across all 19 routes within 50 km of Gandhipuram — without buying a single new bus.
          </p>
        </div>

        {solver.constraints_relaxed && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div>
              <strong>Note:</strong> {solver.relaxation_note} Result status is <code>{solver.status}</code>.
            </div>
          </div>
        )}

        {/* Top 3 clean summary cards */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#64748B]">Math optimizer vs simple rule</div>
              <span
                className={`font-mono-num rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  solver.status === "OPTIMAL" && val.all_constraints_ok
                    ? "bg-[#F0FDF4] text-[#15803D]"
                    : "bg-[#FFFBEB] text-[#B45309]"
                }`}
              >
                {solver.status} · {solver.solve_time_ms} ms
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-4">
              <div>
                <div className="text-[11px] text-[#64748B]">AI plan (MILP)</div>
                <div className="font-mono-num text-2xl font-bold text-[#16A34A]">{solver.milp_total_overload}</div>
                <div className="text-[10px] text-[#475569]">riders over capacity</div>
              </div>
              <div className="h-10 w-px bg-[#E2E8F0]" />
              <div>
                <div className="text-[11px] text-[#64748B]">Simple greedy rule</div>
                <div className="font-mono-num text-2xl font-bold text-[#D97706]">{solver.greedy_total_overload}</div>
                <div className="text-[10px] text-[#475569]">riders over capacity</div>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
              <span className={val.fleet_conserved ? "text-emerald-700" : "text-red-600"}>
                {val.fleet_conserved ? `✓ Same ${solver.total_fleet_after} buses` : "⚠ Fleet mismatch"}
              </span>
              <span className={val.min_service_ok ? "text-[#15803D]" : "text-[#D97706]"}>
                {val.min_service_ok ? "✓ Min buses kept" : "⚠ Floor relaxed"}
              </span>
              <span className={val.donor_safety_ok ? "text-[#15803D]" : "text-[#D97706]"}>
                {val.donor_safety_ok ? "✓ Donors ≤90%" : "⚠ Donor relaxed"}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
              <Leaf className="h-4 w-4 text-[#16A34A]" />
              Estimated cleaner air today
            </div>
            <div className="font-mono-num mt-2 text-2xl font-bold text-[#15803D]">
              {carbon_roi.co2_saved_kg_day} kg CO₂
            </div>
            <div className="mt-1 text-xs text-[#475569]">
              ~{carbon_roi.fuel_saved_liters_day} L diesel-equivalent estimate
            </div>
            <div className="mt-2 text-[10px] text-[#64748B]">Modelled estimate · click below for assumptions</div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
              <Timer className="h-4 w-4 text-[#0E7490]" />
              Estimated yearly value
            </div>
            <div className="font-mono-num mt-2 text-2xl font-bold text-[#0F172A]">
              ₹{carbon_roi.annual_savings_inr_lakhs} Lakhs/yr
            </div>
            <div className="mt-1 text-xs text-[#475569]">
              ~{carbon_roi.passenger_hours_saved_day} passenger-hours saved/day
            </div>
            <div className="mt-2 text-[10px] text-[#64748B]">Modelled estimate · not audited savings</div>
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
                  <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", fontSize: "12px" }} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <ReferenceLine y={100} stroke="#DC2626" strokeDasharray="4 4" label={{ value: "100% Full", position: "insideTopLeft", fill: "#DC2626", fontSize: 10 }} />
                  <ReferenceLine y={85} stroke="#16A34A" strokeDasharray="4 4" label={{ value: "85% Target", position: "insideTopRight", fill: "#15803D", fontSize: 10 }} />
                  <Bar dataKey="Before AI" fill="#DC2626" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="After AI" fill="#059669" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs lg:col-span-5">
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Exact buses to move ({solver.total_fleet_after} total conserved)
            </h2>
            <p className="mb-3 text-xs text-[#64748B]">
              Taken only from roads that keep their minimum required buses and stay below 90% load.
            </p>
            {bus_transfers.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-xs text-[#15803D]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                No bus moves needed — every route already has enough buses.
              </div>
            ) : (
              <div className="space-y-2.5">
                {bus_transfers.map((tr, idx) => (
                  <div key={`${tr.from_route_id}-${tr.to_route_id}-${idx}`} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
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
                        Minimum service & donor safety verified
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Anti-bunching simulation table */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Clock className="h-4 w-4 text-[#7C3AED]" />
                Stop buses from clumping together (headway simulation)
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Simulated peak-hour loop (16 runs, not trained ML): briefly holding early buses at key stops spaces them more evenly.
              </p>
            </div>
            <span className="rounded-md bg-[#F5F3FF] px-2 py-0.5 text-[10px] font-semibold text-[#6D28D9]">
              {headway_model.kind}
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2 pr-3">Bus road</th>
                  <th className="py-2 pr-3">Stop to hold briefly</th>
                  <th className="py-2 pr-3">Clumping share (before → after)</th>
                  <th className="py-2 pr-3">Average hold</th>
                  <th className="py-2 text-right">Expected wait</th>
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
                      <span className="text-[#64748B]">{bc.bunching_pct_before}%</span>
                      <span className="mx-1.5 text-[#94A3B8]">→</span>
                      <span className={`font-semibold ${bc.bunching_pct_after <= bc.bunching_pct_before ? "text-[#16A34A]" : "text-[#D97706]"}`}>
                        {bc.bunching_pct_after}%
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="font-mono-num rounded-md bg-[#F5F3FF] px-2 py-0.5 text-[11px] font-semibold text-[#6D28D9]">
                        Pause ~{bc.recommended_hold_sec}s (max {bc.max_hold_sec}s)
                      </span>
                    </td>
                    <td className="font-mono-num py-2.5 text-right font-semibold">
                      <span className="text-[#64748B]">{bc.wait_before_min}m</span>
                      <span className="mx-1 text-[#94A3B8]">→</span>
                      <span className={bc.wait_after_min <= bc.wait_before_min ? "text-[#15803D]" : "text-[#D97706]"}>
                        {bc.wait_after_min}m
                      </span>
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
            Faster bypass roads (NetworkX routing check)
          </h2>
          <p className="mb-3 text-xs text-[#64748B]">
            Compares each normal road with its flyover/side-road bypass while making sure essential stops (hospitals, colleges, IT parks) are never skipped.
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {route_recommendations.map((rec) => (
              <div
                key={rec.route_id}
                className={`rounded-lg border p-3.5 ${
                  rec.recommend_bypass ? "border-[#7C3AED]/40 bg-[#F5F3FF]" : "border-[#E2E8F0] bg-[#F8FAFC]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">{rec.route_name}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      rec.recommend_bypass ? "bg-[#7C3AED] text-white" : "bg-[#E2E8F0] text-[#475569]"
                    }`}
                  >
                    {rec.recommend_bypass ? `Save ${rec.time_saved_min} min` : "Keep normal road"}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-[#334155]">{rec.selected_alignment}</div>
                <div className="font-mono-num mt-2 flex gap-4 text-[11px] text-[#475569]">
                  <span>Normal: {rec.primary_time_min} min</span>
                  <span>Bypass: {rec.bypass_time_min} min</span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[#64748B]">{rec.reason}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Collapsible assumptions disclosure (keeps Sustainability clean without extra tabs!) */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white shadow-xs">
          <button
            onClick={() => setShowAssumptions((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
          >
            <span>How CO₂ & yearly savings are estimated (assumptions & formulas)</span>
            {showAssumptions ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showAssumptions && (
            <div className="space-y-3 border-t border-[#E2E8F0] px-4 py-3 text-xs">
              <ul className="space-y-1 rounded-lg bg-[#F8FAFC] p-3 font-mono-num text-[11px] text-[#0E7490]">
                {carbon_roi.formulas.map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
              <div className="grid gap-2 sm:grid-cols-2">
                {carbon_roi.assumptions.map((a) => (
                  <div key={a.key} className="rounded-lg border border-[#E2E8F0] p-2.5">
                    <div className="flex justify-between font-semibold text-[#0F172A]">
                      <span>{a.label}</span>
                      <span className="font-mono-num text-[#0E7490]">
                        {a.value} {a.unit}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">{a.note}</p>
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
