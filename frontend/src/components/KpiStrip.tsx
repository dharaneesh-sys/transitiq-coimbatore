import type { SimulationResult } from "../types/api";

interface KpiStripProps {
  result: SimulationResult;
  compact?: boolean;
}

export function KpiStrip({ result, compact = false }: KpiStripProps) {
  const b = result.before_metrics;
  const a = result.after_metrics;
  const s = result.solver;
  const roi = result.carbon_roi;

  const cards = [
    {
      label: "Forecast demand",
      value: a.total_predicted_passengers.toLocaleString(),
      sub: `${a.network_load_factor}% network load`,
      tone: "text-white",
    },
    {
      label: "Over-capacity routes",
      value: `${b.over_capacity_count} → ${a.over_capacity_count}`,
      sub: a.total_excess_passengers === 0 ? "All routes cleared" : `${a.total_excess_passengers} excess pax`,
      tone: a.over_capacity_count === 0 ? "text-[#4ADE80]" : "text-[#F59E0B]",
    },
    {
      label: "Avg passenger wait",
      value: `${b.avg_wait_min} → ${a.avg_wait_min}m`,
      sub: `${Math.max(0, Number((b.avg_wait_min - a.avg_wait_min).toFixed(1)))}m saved`,
      tone: "text-[#14B8D4]",
    },
    {
      label: "Bunching risk",
      value: `${b.avg_bunching_risk_pct}% → ${a.avg_bunching_risk_pct}%`,
      sub: "Anti-bunching active",
      tone: "text-[#A78BFA]",
    },
    {
      label: "Fleet conserved",
      value: `${a.total_buses}/${b.total_buses}`,
      sub: `${s.status} · ${s.solve_time_ms} ms`,
      tone: s.fleet_conserved ? "text-[#4ADE80]" : "text-[#EF4444]",
    },
    {
      label: "Daily CO₂ avoided",
      value: `${roi.co2_saved_kg_day} kg`,
      sub: `₹${roi.annual_savings_inr_lakhs}L/yr est. ROI`,
      tone: "text-[#2DD4BF]",
    },
  ];

  return (
    <div
      className={`grid gap-2 ${
        compact ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
      }`}
    >
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-lg border border-[#1F2937] bg-[#111722]/95 px-3 py-2.5 backdrop-blur"
        >
          <div className="text-[11px] text-[#8C9BAE]">{card.label}</div>
          <div className={`font-mono-num mt-0.5 text-base font-semibold tracking-tight ${card.tone}`}>
            {card.value}
          </div>
          <div className="font-mono-num mt-0.5 truncate text-[10px] text-[#64748B]">{card.sub}</div>
        </div>
      ))}
    </div>
  );
}
