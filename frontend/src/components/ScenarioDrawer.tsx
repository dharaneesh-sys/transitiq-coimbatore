import { CloudRain, Play, RotateCcw, Shield, ShieldOff, SlidersHorizontal, Zap } from "lucide-react";
import type { CorridorDef, IncidentDef, PresetDef, ScenarioInput, TrafficLevel } from "../types/api";

interface ScenarioDrawerProps {
  scenario: ScenarioInput;
  corridors: CorridorDef[];
  incidents: IncidentDef[];
  presets: PresetDef[];
  activePresetId: string | null;
  running: boolean;
  onChange: (patch: Partial<ScenarioInput>) => void;
  onSelectPreset: (preset: PresetDef) => void;
  onRun: () => void;
  onReset: () => void;
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ScenarioDrawer({
  scenario,
  corridors,
  incidents,
  presets,
  activePresetId,
  running,
  onChange,
  onSelectPreset,
  onRun,
  onReset,
}: ScenarioDrawerProps) {
  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-[#1F2937] bg-[#0D131D] lg:w-[320px]">
      <div className="flex items-center justify-between border-b border-[#1F2937] px-4 py-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[#14B8D4]" />
          <h2 className="font-display text-sm font-semibold text-white">Scenario controls</h2>
        </div>
        <button
          onClick={onReset}
          className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#8C9BAE] transition-colors hover:bg-[#172030] hover:text-white"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Mobile/tablet presets */}
        <div className="space-y-1.5 xl:hidden">
          <label className="text-[11px] font-medium text-[#8C9BAE]">Coimbatore crisis presets</label>
          <div className="grid grid-cols-2 gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                onClick={() => onSelectPreset(p)}
                className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                  activePresetId === p.id
                    ? "border-[#14B8D4]/60 bg-[#14B8D4]/15 text-[#7CE4F5]"
                    : "border-[#1F2937] bg-[#111722] text-[#8C9BAE] hover:text-white"
                }`}
              >
                {p.short_label}
              </button>
            ))}
          </div>
        </div>

        {/* Time & Day */}
        <div className="space-y-2 rounded-lg border border-[#1F2937] bg-[#111722] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">Simulation hour</span>
            <span className="font-mono-num text-xs font-semibold text-[#14B8D4]">
              {String(scenario.hour).padStart(2, "0")}:00 · {DAY_LABELS[scenario.day_of_week]}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={23}
            value={scenario.hour}
            onChange={(e) => onChange({ hour: Number(e.target.value) })}
            className="telemetry-slider"
          />
          <div className="grid grid-cols-7 gap-1 pt-1">
            {DAY_LABELS.map((d, idx) => (
              <button
                key={d}
                onClick={() => onChange({ day_of_week: idx })}
                className={`rounded py-1 text-[10px] font-medium transition-colors ${
                  scenario.day_of_week === idx
                    ? "bg-[#14B8D4] text-[#0A0E14]"
                    : "bg-[#0A0E14] text-[#8C9BAE] hover:text-white"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        {/* Monsoon rainfall */}
        <div className="space-y-2 rounded-lg border border-[#1F2937] bg-[#111722] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
              <CloudRain className="h-3.5 w-3.5 text-[#38BDF8]" />
              Monsoon rainfall
            </span>
            <span className="font-mono-num text-xs font-semibold text-white">
              {scenario.rain_mm} mm/hr
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={45}
            step={1}
            value={scenario.rain_mm}
            onChange={(e) => onChange({ rain_mm: Number(e.target.value) })}
            className="telemetry-slider"
          />
          <p className="text-[10px] text-[#64748B]">
            Heavy rain shifts two-wheeler commuters onto TNSTC buses and slows Sathy Rd.
          </p>
        </div>

        {/* Traffic condition & bottleneck incident */}
        <div className="space-y-2.5 rounded-lg border border-[#1F2937] bg-[#111722] p-3">
          <div className="text-xs font-medium text-[#CBD5E1]">Arterial traffic state</div>
          <div className="grid grid-cols-3 gap-1">
            {(["low", "moderate", "heavy"] as TrafficLevel[]).map((lvl) => (
              <button
                key={lvl}
                onClick={() => onChange({ traffic_level: lvl })}
                className={`rounded-md py-1.5 text-xs font-medium capitalize transition-colors ${
                  scenario.traffic_level === lvl
                    ? lvl === "heavy"
                      ? "bg-[#EF4444]/20 text-[#FCA5A5] ring-1 ring-[#EF4444]/50"
                      : lvl === "moderate"
                        ? "bg-[#F59E0B]/20 text-[#FCD34D] ring-1 ring-[#F59E0B]/50"
                        : "bg-[#22C55E]/20 text-[#86EFAC] ring-1 ring-[#22C55E]/50"
                    : "bg-[#0A0E14] text-[#8C9BAE] hover:text-white"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <div className="pt-1">
            <label className="mb-1 block text-[11px] text-[#8C9BAE]">Choke-point incident</label>
            <select
              value={scenario.incident}
              onChange={(e) => onChange({ incident: e.target.value })}
              className="w-full rounded-md border border-[#1F2937] bg-[#0A0E14] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#14B8D4]"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Event / Shift Demand Surge */}
        <div className="space-y-2.5 rounded-lg border border-[#1F2937] bg-[#111722] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
              <Zap className="h-3.5 w-3.5 text-[#F59E0B]" />
              Demand surge corridor
            </span>
            <span className="font-mono-num text-xs font-semibold text-[#F59E0B]">
              +{scenario.surge_pct}%
            </span>
          </div>
          <select
            value={scenario.surge_route_id}
            onChange={(e) => onChange({ surge_route_id: e.target.value })}
            className="w-full rounded-md border border-[#1F2937] bg-[#0A0E14] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#14B8D4]"
          >
            {corridors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {c.short_name}
              </option>
            ))}
          </select>
          <input
            type="range"
            min={0}
            max={80}
            step={5}
            value={scenario.surge_pct}
            onChange={(e) => onChange({ surge_pct: Number(e.target.value) })}
            className="telemetry-slider"
          />
        </div>

        {/* Equity Guard & Weighting */}
        <div className="space-y-2.5 rounded-lg border border-[#1F2937] bg-[#111722] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">Equity safeguard</span>
            <button
              onClick={() => onChange({ equity_guard: !scenario.equity_guard })}
              className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                scenario.equity_guard
                  ? "bg-[#22C55E]/15 text-[#4ADE80] ring-1 ring-[#22C55E]/40"
                  : "bg-[#EF4444]/15 text-[#FCA5A5] ring-1 ring-[#EF4444]/40"
              }`}
            >
              {scenario.equity_guard ? <Shield className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
              {scenario.equity_guard ? "Protected" : "Relaxed"}
            </button>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-[#8C9BAE]">
              <span>Efficiency priority</span>
              <span className="font-mono-num text-white">{Math.round(scenario.equity_weight * 100)}% equity</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={scenario.equity_weight}
              onChange={(e) => onChange({ equity_weight: Number(e.target.value) })}
              className="telemetry-slider"
            />
          </div>
          <p className="text-[10px] text-[#64748B]">
            Protects minimum bus frequency on CMCH Hospital, Sundarapuram, and Thudiyalur wards.
          </p>
        </div>
      </div>

      {/* Primary Action */}
      <div className="border-t border-[#1F2937] p-4">
        <button
          onClick={onRun}
          disabled={running}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#14B8D4] px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-[#22CBE6] disabled:opacity-60"
        >
          <Play className="h-4 w-4 fill-current" />
          {running ? "Running ML + MILP…" : "Run AI optimization"}
        </button>
      </div>
    </aside>
  );
}
