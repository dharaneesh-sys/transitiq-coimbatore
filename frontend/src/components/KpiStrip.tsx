import { CheckCircle2, Clock, Leaf, Repeat, Users } from "lucide-react";
import type { SimulationResult } from "../types/api";

interface KpiStripProps {
  result: SimulationResult;
}

export function KpiStrip({ result }: KpiStripProps) {
  const b = result.before_metrics;
  const a = result.after_metrics;
  const roi = result.carbon_roi;
  const waitSaved = Math.max(0, Number((b.avg_wait_min - a.avg_wait_min).toFixed(1)));
  const busesMoved = result.bus_transfers.reduce((sum, t) => sum + t.buses, 0);

  const cards = [
    {
      icon: Users,
      label: "Overcrowded roads",
      value: `${b.over_capacity_count} → ${a.over_capacity_count}`,
      note:
        a.over_capacity_count === 0
          ? "Every road fits its riders"
          : `${a.total_excess_passengers} riders still waiting`,
      accent: a.over_capacity_count === 0 ? "text-[#16A34A]" : "text-[#D97706]",
      bg: a.over_capacity_count === 0 ? "bg-[#F0FDF4]" : "bg-[#FFFBEB]",
    },
    {
      icon: Clock,
      label: "Average wait time",
      value: `${a.avg_wait_min} min`,
      note: waitSaved > 0 ? `Saves ${waitSaved} min (was ${b.avg_wait_min})` : "Steady spacing",
      accent: "text-[#0E7490]",
      bg: "bg-[#ECFEFF]",
    },
    {
      icon: Repeat,
      label: "Buses reused",
      value: `${busesMoved} moved`,
      note: `${a.total_buses} buses · 0 new bought`,
      accent: "text-[#7C3AED]",
      bg: "bg-[#F5F3FF]",
    },
    {
      icon: Leaf,
      label: "Pollution avoided",
      value: `${roi.co2_saved_kg_day} kg`,
      note: `CO₂/day · ₹${roi.annual_savings_inr_lakhs}L/yr`,
      accent: "text-[#15803D]",
      bg: "bg-[#F0FDF4]",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-3 shadow-xs"
          >
            <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${c.bg} ${c.accent}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#64748B]">{c.label}</div>
              <div className={`font-mono-num text-lg font-bold tracking-tight ${c.accent}`}>
                {c.value}
              </div>
              <div className="truncate text-[11px] text-[#475569]">{c.note}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** One-sentence plain-English takeaway banner so anyone understands the screen in 3 seconds. */
export function StoryBanner({ result }: { result: SimulationResult }) {
  const worst = [...result.corridors].sort((x, y) => y.load_factor_before - x.load_factor_before)[0];
  const moved = result.bus_transfers.reduce((sum, t) => sum + t.buses, 0);
  const waitSaved = Math.max(0, Number((result.before_metrics.avg_wait_min - result.after_metrics.avg_wait_min).toFixed(1)));
  const bypasses = result.route_recommendations.filter((r) => r.recommend_bypass);

  const headline =
    moved > 0 && worst
      ? `${worst.short_name} (${worst.road_name}) was ${Math.round(worst.load_factor_before)}% full — our AI moved ${moved} spare ${moved === 1 ? "bus" : "buses"} to bring it down to ${Math.round(worst.load_factor_after)}% and cut wait times by ${waitSaved} min.`
      : "All Coimbatore bus routes have comfortable space right now — no extra buses need to be moved.";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0E7490]/25 bg-[#ECFEFF] px-4 py-2.5">
      <div className="flex items-start gap-2.5 text-sm text-[#0F172A]">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7490]" />
        <p className="leading-snug">
          <span className="font-semibold">What the AI did: </span>
          {headline}
          {bypasses.length > 0 && (
            <span className="text-[#475569]">
              {" "}
              It also found {bypasses.length} faster bypass {bypasses.length === 1 ? "road" : "roads"} to skip traffic jams.
            </span>
          )}
        </p>
      </div>
      <span className="font-mono-num shrink-0 rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0E7490] ring-1 ring-[#0E7490]/20">
        Solved in {result.solver.solve_time_ms} ms ({result.solver.status})
      </span>
    </div>
  );
}
