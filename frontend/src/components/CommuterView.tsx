import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Navigation, Users } from "lucide-react";
import { api } from "../lib/api";
import type { CommuterOption, NetworkPayload, ScenarioInput } from "../types/api";

interface CommuterViewProps {
  network: NetworkPayload;
  scenario: ScenarioInput;
}

const QUICK_TRIPS = [
  { label: "Gandhipuram → CHIL SEZ", from: "GPM", to: "CHZ" },
  { label: "Gandhipuram → Tidel Park", from: "GPM", to: "TDP" },
  { label: "Ukkadam → Singanallur", from: "UKM", to: "SGN" },
  { label: "Ukkadam → Thudiyalur", from: "UKM", to: "TDL" },
];

export function CommuterView({ network, scenario }: CommuterViewProps) {
  const [originId, setOriginId] = useState("GPM");
  const [destinationId, setDestinationId] = useState("CHZ");
  const [options, setOptions] = useState<CommuterOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .recommendCommuter({ ...scenario, origin_id: originId, destination_id: destinationId })
      .then((res) => {
        if (active) setOptions(res.options);
      })
      .catch((err) => {
        if (active) {
          setOptions([]);
          setError(err instanceof Error ? err.message : "Unable to load route options");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [originId, destinationId, scenario]);

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Coimbatore commuter companion
          </h2>
          <p className="text-xs text-[#8C9BAE]">
            Uses live post-MILP crowding levels, headways, and NetworkX traffic weights to suggest less-crowded rides.
          </p>
        </div>

        {/* Selector card */}
        <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8C9BAE]">Origin stop</label>
              <select
                value={originId}
                onChange={(e) => setOriginId(e.target.value)}
                className="w-full rounded-md border border-[#1F2937] bg-[#0A0E14] px-3 py-2 text-sm text-white outline-none focus:border-[#14B8D4]"
              >
                {network.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#8C9BAE]">Destination stop</label>
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="w-full rounded-md border border-[#1F2937] bg-[#0A0E14] px-3 py-2 text-sm text-white outline-none focus:border-[#14B8D4]"
              >
                {network.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {QUICK_TRIPS.map((qt) => (
              <button
                key={qt.label}
                onClick={() => {
                  setOriginId(qt.from);
                  setDestinationId(qt.to);
                }}
                className="rounded-md border border-[#1F2937] bg-[#0A0E14] px-2.5 py-1 text-[11px] text-[#94A3B8] transition-colors hover:border-[#14B8D4]/50 hover:text-white"
              >
                {qt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Route options */}
        {loading ? (
          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-6 text-center text-xs text-[#8C9BAE]">
            Calculating live route crowding & headways…
          </div>
        ) : error ? (
          <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-6 text-center text-xs text-[#FCA5A5]">
            {error}
          </div>
        ) : options.length === 0 ? (
          <div className="rounded-lg border border-[#1F2937] bg-[#111722] p-6 text-center text-xs text-[#8C9BAE]">
            Select two different Coimbatore stops to view live TNSTC options.
          </div>
        ) : (
          <div className="space-y-3">
            {options.map((opt) => (
              <div
                key={opt.route_label}
                className={`rounded-lg border p-4 ${
                  opt.recommended
                    ? "border-[#14B8D4]/60 bg-[#14B8D4]/5"
                    : "border-[#1F2937] bg-[#111722]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-semibold text-white">{opt.route_label}</span>
                      <span className="rounded bg-[#172030] px-2 py-0.5 text-[10px] font-medium text-[#CBD5E1]">
                        {opt.type}
                      </span>
                      {opt.recommended && (
                        <span className="flex items-center gap-1 rounded bg-[#22C55E]/15 px-2 py-0.5 text-[10px] font-medium text-[#4ADE80]">
                          <CheckCircle2 className="h-3 w-3" />
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#8C9BAE]">{opt.reason}</p>
                  </div>
                  <div className="font-mono-num text-right">
                    <div className="text-xl font-semibold text-white">{opt.total_journey_min} min</div>
                    <div className="text-[10px] text-[#64748B]">total est. door-to-door</div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[#1F2937] pt-3 text-xs">
                  <span className="flex items-center gap-1.5 text-[#CBD5E1]">
                    <Clock className="h-3.5 w-3.5 text-[#14B8D4]" />
                    Wait <strong className="font-mono-num">{opt.wait_min}m</strong> · Ride{" "}
                    <strong className="font-mono-num">{opt.travel_min}m</strong>
                  </span>
                  <span className="flex items-center gap-1.5 text-[#CBD5E1]">
                    <Users className="h-3.5 w-3.5 text-[#F59E0B]" />
                    <strong className="font-mono-num">{opt.load_factor_pct}%</strong> · {opt.crowding_label}
                  </span>
                  <span className="flex items-center gap-1.5 text-[#CBD5E1]">
                    <Navigation className="h-3.5 w-3.5 text-[#A78BFA]" />
                    Headway <strong className="font-mono-num">{opt.headway_min}m</strong>
                  </span>
                </div>

                <div className="mt-2.5 text-[11px] text-[#64748B]">
                  Stops: {opt.stops_sequence.join(" → ")}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
