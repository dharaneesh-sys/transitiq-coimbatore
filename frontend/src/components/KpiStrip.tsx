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
    },
    {
      icon: Clock,
      label: "Average wait time",
      value: `${a.avg_wait_min} min`,
      note: waitSaved > 0 ? `Saves ${waitSaved} min (was ${b.avg_wait_min})` : "Steady spacing",
    },
    {
      icon: Repeat,
      label: "Buses reused",
      value: `${busesMoved} moved`,
      note: `${a.total_buses} buses · 0 new bought`,
    },
    {
      icon: Leaf,
      label: "Pollution avoided",
      value: `${roi.co2_saved_kg_day} kg`,
      note: `CO₂/day · ₹${roi.annual_savings_inr_lakhs}L/yr`,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div key={c.label} className="glass-card flex items-start gap-3 rounded-xl px-3.5 py-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#3A5F4E]">{c.label}</div>
              <div className="font-mono-num text-lg font-bold tracking-tight text-emerald-800">
                {c.value}
              </div>
              <div className="truncate text-[11px] text-[#3A5F4E]">{c.note}</div>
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
      : "All 19 routes within 50 km of Gandhipuram have comfortable space right now.";

  return (
    <div className="glass-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5">
      <div className="flex items-start gap-2.5 text-sm text-[#0B251B]">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <p className="leading-snug">
          <span className="font-semibold text-emerald-800">What the AI did: </span>
          {headline}
          {bypasses.length > 0 && (
            <span className="text-[#3A5F4E]">
              {" "}
              It also found {bypasses.length} faster bypass {bypasses.length === 1 ? "road" : "roads"} to skip traffic jams.
            </span>
          )}
        </p>
      </div>
      <span className="font-mono-num shrink-0 rounded-lg border border-emerald-600/25 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
        Solved in {result.solver.solve_time_ms} ms ({result.solver.status})
      </span>
    </div>
  );
}
