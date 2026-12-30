import { useState } from "react";
import { ChevronDown, ChevronUp, CloudRain, Play, Radio, RotateCcw, Shield, ShieldOff, Sparkles, Zap } from "lucide-react";
import type { LiveConditionsPayload } from "../lib/api";
import { I18N, type LangCode } from "../lib/i18n";
import type { CorridorDef, IncidentDef, PresetDef, ScenarioInput, TrafficLevel } from "../types/api";

interface ScenarioDrawerProps {
  scenario: ScenarioInput;
  corridors: CorridorDef[];
  incidents: IncidentDef[];
  presets: PresetDef[];
  activePresetId: string | null;
  running: boolean;
  liveConditions: LiveConditionsPayload | null;
  onApplyLive: () => void;
  onChange: (patch: Partial<ScenarioInput>) => void;
  onSelectPreset: (preset: PresetDef) => void;
  onRun: () => void;
  onReset: () => void;
  lang: LangCode;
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
    title: "Avinashi – Tiruppur surge",
    sub: "5:45 PM · Highway + Airport rush · +50%",
  },
  ukkadam_hospital: {
    title: "Pollachi / Ukkadam + CMCH",
    sub: "7:00 PM · South hub busy · Hospital protected",
  },
};

export function ScenarioDrawer({
  scenario,
  corridors,
  incidents,
  presets,
  activePresetId,
  running,
  liveConditions,
  onApplyLive,
  onChange,
  onSelectPreset,
  onRun,
  onReset,
  lang,
}: ScenarioDrawerProps) {
  const t = I18N[lang];
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <aside className="glass-panel flex h-full w-full shrink-0 flex-col border-l border-emerald-600/20 lg:w-[335px]">
      <div className="flex items-center justify-between border-b border-emerald-600/15 px-4 py-3">
        <div>
          <h2 className="font-display text-sm font-bold text-[#0B251B]">{t.trySituation}</h2>
          <p className="text-[11px] text-[#3A5F4E]">{t.radiusMeta}</p>
        </div>
        <button
          onClick={onReset}
          title="Return to normal morning traffic"
          className="flex items-center gap-1 rounded-lg border border-emerald-600/25 bg-white/60 px-2.5 py-1 text-[11px] font-medium text-emerald-900 transition-colors hover:bg-emerald-500/15"
        >
          <RotateCcw className="h-3 w-3" />
          {t.reset}
        </button>
      </div>

      <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
        {/* Live Coimbatore feed card */}
        {liveConditions && (
          <div className="glass-card rounded-xl p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <Radio className="h-3.5 w-3.5 text-emerald-600" />
                {t.liveFeeds}
              </div>
              <button
                onClick={onApplyLive}
                className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
              >
                {t.useLiveNow}
              </button>
            </div>
            <div className="mt-1.5 text-[11px] text-[#0B251B]">
              <strong>{t.weatherLabel}</strong>{" "}
              {liveConditions.weather.live
                ? `${liveConditions.weather.temp_c}°C · ${liveConditions.weather.condition} · ${liveConditions.weather.rain_mm} mm`
                : liveConditions.weather.condition}
            </div>
            <div className="mt-1 text-[11px] text-[#3A5F4E]">
              <strong>{t.trafficLabel}</strong>{" "}
              {liveConditions.traffic.live ? (
                <span className="font-semibold text-emerald-800">
                  Live · {liveConditions.traffic.avg_speed_kmph} km/h avg ({liveConditions.traffic.congestion_pct}% slow)
                </span>
              ) : (
                <span>
                  Add <code>TOMTOM_API_KEY</code> in <code>backend/.env</code> (no mock traffic used).
                </span>
              )}
            </div>
          </div>
        )}

        {/* Presets */}
        <div className="space-y-2">
          {presets.map((p) => {
            const isCurrent = activePresetId === p.id;
            const presetMap: Record<string, { title: string; sub: string }> = {
              morning_peak: { title: t.presetMorning, sub: t.presetMorningSub },
              sathy_monsoon: { title: t.presetMonsoon, sub: t.presetMonsoonSub },
              avinashi_tidel: { title: t.presetAvinashi, sub: t.presetAvinashiSub },
              ukkadam_hospital: { title: t.presetUkkadam, sub: t.presetUkkadamSub },
            };
            const friendly = presetMap[p.id] ?? FRIENDLY_PRESET_NAME[p.id] ?? { title: p.short_label, sub: p.description };
            return (
              <button
                key={p.id}
                onClick={() => onSelectPreset(p)}
                className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left backdrop-blur transition-all ${
                  isCurrent
                    ? "border-emerald-600 bg-emerald-600/12 shadow-sm"
                    : "border-emerald-600/15 bg-white/50 hover:border-emerald-500/45 hover:bg-white/75"
                }`}
              >
                <Sparkles
                  className={`mt-0.5 h-4 w-4 shrink-0 ${isCurrent ? "text-emerald-700" : "text-emerald-500"}`}
                />
                <div>
                  <div className={`text-xs font-semibold ${isCurrent ? "text-emerald-900" : "text-[#0B251B]"}`}>
                    {friendly.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#3A5F4E]">{friendly.sub}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Essential controls */}
        <div className="glass-card space-y-3 rounded-xl p-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0B251B]">{t.extraCrowd}</span>
              <span className="font-mono-num font-bold text-emerald-700">+{scenario.surge_pct}%</span>
            </div>
            <select
              value={scenario.surge_route_id}
              onChange={(e) => onChange({ surge_route_id: e.target.value })}
              className="w-full rounded-lg border border-emerald-600/25 bg-white/75 px-2.5 py-2 text-xs text-[#0B251B] outline-none focus:border-emerald-600"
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

          <div className="space-y-1.5 border-t border-emerald-600/15 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[#0B251B]">
                <CloudRain className="h-3.5 w-3.5 text-emerald-600" />
                {t.rainfall}
              </span>
              <span className="font-mono-num font-semibold text-[#0B251B]">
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

          <div className="space-y-1.5 border-t border-emerald-600/15 pt-3">
            <div className="text-xs font-semibold text-[#0B251B]">{t.roadTraffic}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "low", label: t.light },
                  { id: "moderate", label: t.normal },
                  { id: "heavy", label: t.heavy },
                ] as { id: TrafficLevel; label: string }[]
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  onClick={() => onChange({ traffic_level: lvl.id })}
                  className={`rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                    scenario.traffic_level === lvl.id
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-emerald-600/20 bg-white/60 text-[#3A5F4E] hover:bg-emerald-500/10"
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible fine-tuning */}
        <div className="glass-card rounded-xl">
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[#3A5F4E] hover:text-emerald-900"
          >
            <span>{t.moreControls}</span>
            {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showAdvanced && (
            <div className="space-y-3 border-t border-emerald-600/15 px-3.5 py-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0B251B]">{t.timeOfDay}</span>
                  <span className="font-mono-num font-semibold text-emerald-700">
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
                          ? "bg-emerald-600 text-white"
                          : "bg-white/60 text-[#3A5F4E] hover:bg-emerald-500/10"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 border-t border-emerald-600/15 pt-3">
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#0B251B]">
                  <Zap className="h-3.5 w-3.5 text-emerald-600" />
                  {t.jamLocation}
                </label>
                <select
                  value={scenario.incident}
                  onChange={(e) => onChange({ incident: e.target.value })}
                  className="w-full rounded-lg border border-emerald-600/25 bg-white/75 px-2.5 py-1.5 text-xs text-[#0B251B] outline-none focus:border-emerald-600"
                >
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 border-t border-emerald-600/15 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#0B251B]">{t.protectEssential}</span>
                  <button
                    onClick={() => onChange({ equity_guard: !scenario.equity_guard })}
                    className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      scenario.equity_guard
                        ? "bg-emerald-600/15 text-emerald-900 ring-1 ring-emerald-600/40"
                        : "bg-red-50 text-red-700 ring-1 ring-red-400"
                    }`}
                  >
                    {scenario.equity_guard ? <Shield className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                    {scenario.equity_guard ? t.onLabel : t.offLabel}
                  </button>
                </div>
                <p className="text-[11px] text-[#3A5F4E]">
                  Keeps minimum buses running on hospital (CMCH) and regional rural routes.
                </p>
                <div className="flex justify-between text-[11px] text-[#3A5F4E]">
                  <span>Focus on busy roads</span>
                  <span className="font-mono-num font-semibold text-[#0B251B]">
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

      {/* Main action button — solid emerald green, NO gradient */}
      <div className="border-t border-emerald-600/15 bg-white/40 p-4 backdrop-blur">
        <button
          onClick={onRun}
          disabled={running}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
        >
          <Play className="h-4 w-4 fill-current" />
          {running ? t.updatingPlan : t.applyPlan}
        </button>
      </div>
    </aside>
  );
}
