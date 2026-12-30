import { useState } from "react";
import { ChevronDown, ChevronUp, CloudRain, Play, RotateCcw, Shield, ShieldOff, Sparkles, Zap } from "lucide-react";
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

const FRIENDLY_PRESET_NAME: Record<string, { title: string; sub: string }> = {
  morning_peak: {
    title: "Normal morning",
    sub: "8:30 AM · Clear weather · Moderate traffic",
  },
  sathy_monsoon: {
    title: "Heavy rain + IT rush",
    sub: "6:30 PM · Sathy Rd jammed · +45% crowd",
  },
  avinashi_tidel: {
    title: "College + Tidel Park rush",
    sub: "5:45 PM · Avinashi Rd busy · +50% crowd",
  },
  ukkadam_hospital: {
    title: "Weekend market + Hospital",
    sub: "7:00 PM · Ukkadam busy · CMCH protected",
  },
};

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
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-[#E2E8F0] bg-white lg:w-[330px]">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
        <div>
          <h2 className="font-display text-sm font-bold text-[#0F172A]">Try a real situation</h2>
          <p className="text-[11px] text-[#64748B]">Click any button below to test the AI live</p>
        </div>
        <button
          onClick={onReset}
          title="Return to normal morning traffic"
          className="flex items-center gap-1 rounded-md border border-[#E2E8F0] px-2.5 py-1 text-[11px] font-medium text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Step 1: One-click easy situations */}
        <div className="space-y-2">
          {presets.map((p) => {
            const isCurrent = activePresetId === p.id;
            const friendly = FRIENDLY_PRESET_NAME[p.id] ?? { title: p.short_label, sub: p.description };
            return (
              <button
                key={p.id}
                onClick={() => onSelectPreset(p)}
                className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                  isCurrent
                    ? "border-[#0E7490] bg-[#ECFEFF] shadow-xs"
                    : "border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#94A3B8] hover:bg-white"
                }`}
              >
                <Sparkles
                  className={`mt-0.5 h-4 w-4 shrink-0 ${isCurrent ? "text-[#0E7490]" : "text-[#94A3B8]"}`}
                />
                <div>
                  <div className={`text-xs font-semibold ${isCurrent ? "text-[#0E7490]" : "text-[#0F172A]"}`}>
                    {friendly.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#64748B]">{friendly.sub}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Step 2: Essential simple controls */}
        <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0F172A]">Extra crowd on a road</span>
              <span className="font-mono-num font-bold text-[#D97706]">+{scenario.surge_pct}%</span>
            </div>
            <select
              value={scenario.surge_route_id}
              onChange={(e) => onChange({ surge_route_id: e.target.value })}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#0E7490]"
            >
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short_name} ({c.id})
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
              className="clean-slider"
            />
          </div>

          <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <CloudRain className="h-3.5 w-3.5 text-[#0284C7]" />
                Rainfall
              </span>
              <span className="font-mono-num font-semibold text-[#0F172A]">
                {scenario.rain_mm === 0 ? "Dry" : `${scenario.rain_mm} mm/hr`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={45}
              step={1}
              value={scenario.rain_mm}
              onChange={(e) => onChange({ rain_mm: Number(e.target.value) })}
              className="clean-slider"
            />
          </div>

          <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
            <div className="text-xs font-semibold text-[#0F172A]">Road traffic</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "low", label: "Light" },
                  { id: "moderate", label: "Normal" },
                  { id: "heavy", label: "Heavy" },
                ] as { id: TrafficLevel; label: string }[]
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  onClick={() => onChange({ traffic_level: lvl.id })}
                  className={`rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                    scenario.traffic_level === lvl.id
                      ? lvl.id === "heavy"
                        ? "border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]"
                        : lvl.id === "moderate"
                          ? "border-[#D97706] bg-[#FFFBEB] text-[#B45309]"
                          : "border-[#16A34A] bg-[#F0FDF4] text-[#15803D]"
                      : "border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]"
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible fine-tuning so judges aren't overwhelmed */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white">
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
          >
            <span>More controls (time, jams & fairness)</span>
            {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showAdvanced && (
            <div className="space-y-3 border-t border-[#E2E8F0] px-3.5 py-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F172A]">Time of day</span>
                  <span className="font-mono-num font-semibold text-[#0E7490]">
                    {String(scenario.hour).padStart(2, "0")}:00 · {DAY_LABELS[scenario.day_of_week]}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={23}
                  value={scenario.hour}
                  onChange={(e) => onChange({ hour: Number(e.target.value) })}
                  className="clean-slider"
                />
                <div className="grid grid-cols-7 gap-1 pt-1">
                  {DAY_LABELS.map((d, idx) => (
                    <button
                      key={d}
                      onClick={() => onChange({ day_of_week: idx })}
                      className={`rounded py-1 text-[10px] font-semibold ${
                        scenario.day_of_week === idx
                          ? "bg-[#0E7490] text-white"
                          : "bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#0F172A]">
                  <Zap className="h-3.5 w-3.5 text-[#D97706]" />
                  Traffic jam location
                </label>
                <select
                  value={scenario.incident}
                  onChange={(e) => onChange({ incident: e.target.value })}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0E7490]"
                >
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#0F172A]">Protect essential routes</span>
                  <button
                    onClick={() => onChange({ equity_guard: !scenario.equity_guard })}
                    className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      scenario.equity_guard
                        ? "bg-[#F0FDF4] text-[#15803D] ring-1 ring-[#16A34A]/40"
                        : "bg-[#FEF2F2] text-[#DC2626] ring-1 ring-[#DC2626]/40"
                    }`}
                  >
                    {scenario.equity_guard ? <Shield className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                    {scenario.equity_guard ? "On" : "Off"}
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Keeps minimum buses running on hospital (CMCH) and outer-area routes (equity guard).
                </p>
                <div className="flex justify-between text-[11px] text-[#475569]">
                  <span>Focus on busy roads</span>
                  <span className="font-mono-num font-semibold text-[#0F172A]">
                    {Math.round(scenario.equity_weight * 100)}% fairness
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={scenario.equity_weight}
                  onChange={(e) => onChange({ equity_weight: Number(e.target.value) })}
                  className="clean-slider"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main action button */}
      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <button
          onClick={onRun}
          disabled={running}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E7490] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0C6178] disabled:opacity-60"
        >
          <Play className="h-4 w-4 fill-current" />
          {running ? "Updating plan…" : "Apply AI plan"}
        </button>
      </div>
    </aside>
  );
}
