import { Activity, Cpu, Map, Navigation, Wifi, WifiOff } from "lucide-react";
import type { PresetDef } from "../types/api";

export type AppTab = "command" | "optimizer" | "lab" | "commuter";

interface LayoutShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  offlineMode: boolean;
  onToggleOffline: () => void;
  latencyMs: number | null;
  presets: PresetDef[];
  activePresetId: string | null;
  onSelectPreset: (preset: PresetDef) => void;
  children: React.ReactNode;
}

const TABS: { id: AppTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: "command", label: "Command Centre", icon: Map },
  { id: "optimizer", label: "Fleet & Bunching", icon: Activity },
  { id: "lab", label: "AI/ML Model Lab", icon: Cpu },
  { id: "commuter", label: "Commuter View", icon: Navigation },
];

export function LayoutShell({
  activeTab,
  onTabChange,
  offlineMode,
  onToggleOffline,
  latencyMs,
  presets,
  activePresetId,
  onSelectPreset,
  children,
}: LayoutShellProps) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0A0E14] text-[#E8EEF5]">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#1F2937] bg-[#0D131D] px-4 py-2.5">
        {/* Brand mark & city scope */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#14B8D4]/40 bg-[#14B8D4]/10 font-display text-sm font-bold text-[#14B8D4]">
            TQ
          </div>
          <div className="leading-tight">
            <div className="font-display text-[15px] font-semibold tracking-tight text-white">
              TRANSITIQ
            </div>
            <div className="text-[11px] text-[#8C9BAE]">
              Coimbatore TNSTC depot telemetry
            </div>
          </div>
        </div>

        {/* Primary navigation tabs */}
        <nav className="flex items-center gap-1 rounded-lg border border-[#1F2937] bg-[#0A0E14] p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#172030] text-white shadow-sm ring-1 ring-[#14B8D4]/30"
                    : "text-[#8C9BAE] hover:bg-[#111722] hover:text-[#E8EEF5]"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-[#14B8D4]" : ""}`} />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right controls: presets & Offline Edge toggle */}
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1 xl:flex">
            {presets.map((preset) => {
              const isCurrent = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  onClick={() => onSelectPreset(preset)}
                  title={preset.description}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    isCurrent
                      ? "border-[#14B8D4]/60 bg-[#14B8D4]/15 text-[#7CE4F5]"
                      : "border-[#1F2937] bg-[#111722] text-[#8C9BAE] hover:border-[#334155] hover:text-white"
                  }`}
                >
                  {preset.short_label}
                </button>
              );
            })}
          </div>

          <button
            onClick={onToggleOffline}
            title="Switch between live Carto/OSM tiles and local bundled Coimbatore vector basemap"
            className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              offlineMode
                ? "border-[#22C55E]/50 bg-[#22C55E]/10 text-[#4ADE80]"
                : "border-[#14B8D4]/40 bg-[#14B8D4]/10 text-[#67E8F9]"
            }`}
          >
            {offlineMode ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
            <span>{offlineMode ? "Offline edge" : "Online OSM"}</span>
            {latencyMs !== null && (
              <span className="font-mono-num rounded bg-black/30 px-1 py-0.5 text-[10px] opacity-90">
                {latencyMs} ms
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
