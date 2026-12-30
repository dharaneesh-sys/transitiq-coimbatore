import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Clock, Navigation, Users } from "lucide-react";
import { api } from "../lib/api";
import type { CommuterOption, NetworkPayload, ScenarioInput } from "../types/api";

interface CommuterViewProps {
  network: NetworkPayload;
  scenario: ScenarioInput;
}

const QUICK_TRIPS = [
  { label: "Gandhipuram to CHIL SEZ IT Park", from: "GPM", to: "CHZ" },
  { label: "Gandhipuram to Tidel Park", from: "GPM", to: "TDP" },
  { label: "Ukkadam to Singanallur", from: "UKM", to: "SGN" },
  { label: "Ukkadam to Thudiyalur", from: "UKM", to: "TDL" },
];

export function CommuterView({ network, scenario }: CommuterViewProps) {
  const [originId, setOriginId] = useState("GPM");
  const [destinationId, setDestinationId] = useState("TDP");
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
          setError(err instanceof Error ? err.message : "Could not load bus options.");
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
    <div className="h-full overflow-y-auto bg-[#F5F7FA] p-4 lg:p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0F172A]">
            Find the least-crowded bus in Coimbatore
          </h1>
          <p className="mt-0.5 text-sm text-[#475569]">
            Pick where you are starting and where you want to go. Times and crowd levels update automatically from the AI plan.
          </p>
        </div>

        {/* Selector */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Starting stop</label>
              <select
                value={originId}
                onChange={(e) => setOriginId(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#0E7490]"
              >
                {network.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.zone})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Going to</label>
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#0E7490]"
              >
                {network.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.zone})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[#64748B]">Popular trips:</span>
            {QUICK_TRIPS.map((qt) => (
              <button
                key={qt.label}
                onClick={() => {
                  setOriginId(qt.from);
                  setDestinationId(qt.to);
                }}
                className="flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#0E7490] hover:bg-[#ECFEFF] hover:text-[#0E7490]"
              >
                {qt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Options */}
        {loading ? (
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-8 text-center text-sm text-[#64748B]">
            Checking live bus crowds and travel times…
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-6 text-center text-sm text-[#DC2626]">
            {error}
          </div>
        ) : options.length === 0 ? (
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-8 text-center text-sm text-[#64748B]">
            Please choose two different bus stops above.
          </div>
        ) : (
          <div className="space-y-3">
            {options.map((opt) => (
              <div
                key={opt.route_label}
                className={`rounded-xl border bg-white p-4 shadow-xs ${
                  opt.recommended ? "border-2 border-[#0E7490]" : "border-[#CBD5E1]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-[#0F172A]">
                        {opt.route_label}
                      </span>
                      <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
                        {opt.type === "Direct" ? "Direct bus" : "1 bus change"}
                      </span>
                      {opt.recommended && (
                        <span className="flex items-center gap-1 rounded-md bg-[#16A34A] px-2 py-0.5 text-[11px] font-semibold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          Best choice
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#475569]">{opt.reason}</p>
                  </div>
                  <div className="font-mono-num text-right">
                    <div className="text-2xl font-bold text-[#0F172A]">{opt.total_journey_min} min</div>
                    <div className="text-[11px] text-[#64748B]">total trip time</div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-5 border-t border-[#E2E8F0] pt-3 text-xs text-[#334155]">
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-[#0E7490]" />
                    Wait <strong>{opt.wait_min} min</strong> · Ride <strong>{opt.travel_min} min</strong>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-[#D97706]" />
                    <strong>{opt.load_factor_pct}% full</strong> ({opt.crowding_label})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Navigation className="h-4 w-4 text-[#7C3AED]" />
                    Bus every <strong>{opt.headway_min} min</strong>
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[11px] text-[#64748B]">
                  {opt.stops_sequence.map((stop, idx) => (
                    <span key={`${stop}-${idx}`} className="flex items-center gap-1">
                      <span>{stop}</span>
                      {idx < opt.stops_sequence.length - 1 && <ArrowRight className="h-3 w-3 text-[#94A3B8]" />}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
