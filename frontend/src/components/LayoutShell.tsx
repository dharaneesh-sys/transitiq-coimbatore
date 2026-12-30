import { Bus, Cpu, Map, Search, Wifi, WifiOff } from "lucide-react";

export type AppTab = "command" | "optimizer" | "lab" | "commuter";

interface LayoutShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  offlineMode: boolean;
  onToggleOffline: () => void;
  latencyMs: number | null;
  weatherBadge?: string | null;
  trafficLive?: boolean;
  children: React.ReactNode;
}

const TABS: {
  id: AppTab;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: "command", label: "Live map", hint: "50 km Coimbatore bus network", icon: Map },
  { id: "optimizer", label: "Bus plan (MILP)", hint: "Where buses move & why", icon: Bus },
  { id: "lab", label: "How AI works", hint: "Accuracy & proof (ML)", icon: Cpu },
  { id: "commuter", label: "Find a bus", hint: "For everyday riders", icon: Search },
];

export function LayoutShell({
  activeTab,
  onTabChange,
  offlineMode,
  onToggleOffline,
  latencyMs,
  weatherBadge,
  trafficLive,
  children,
}: LayoutShellProps) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden text-[#0B251B]">
      <header className="glass-panel z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-emerald-600/20 px-5 py-3">
        {/* Brand — solid emerald green, zero gradients */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <Bus className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-base font-bold tracking-tight text-[#0B251B]">
              TRANSITIQ
            </div>
            <div className="text-xs text-[#3A5F4E]">
              Coimbatore 50 km smart bus planner
            </div>
          </div>
        </div>

        {/* Frosted tab switcher — solid green active state */}
        <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-emerald-600/20 bg-white/45 p-1 backdrop-blur-md">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                title={tab.hint}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                  active
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-[#3A5F4E] hover:bg-emerald-500/10 hover:text-emerald-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Live status pills & offline toggle — pure green glass */}
        <div className="flex items-center gap-2">
          {weatherBadge && (
            <span
              title="Live Coimbatore weather from Open-Meteo (free, no key)"
              className="hidden rounded-lg border border-emerald-600/25 bg-white/55 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 backdrop-blur xl:inline-flex"
            >
              {weatherBadge}
            </span>
          )}
          <span
            title={
              trafficLive
                ? "Real-time road speeds streaming from TomTom Traffic Flow API"
                : "TomTom live traffic key not configured — add TOMTOM_API_KEY in backend/.env for real road speeds"
            }
            className="hidden rounded-lg border border-emerald-600/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 backdrop-blur xl:inline-flex"
          >
            {trafficLive ? "Live traffic ON" : "Traffic key needed"}
          </span>
          <button
            onClick={onToggleOffline}
            title="Switch between live internet maps and our saved offline Coimbatore map"
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur transition-colors ${
              offlineMode
                ? "border-emerald-700 bg-emerald-600 text-white"
                : "border-emerald-600/35 bg-white/60 text-emerald-900 hover:bg-emerald-500/10"
            }`}
          >
            {offlineMode ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
            <span className="text-left leading-tight">
              {offlineMode ? "Offline mode ON" : "Works offline"}
              <span className="block text-[10px] font-normal opacity-85">
                {offlineMode
                  ? "Using saved 50 km map"
                  : latencyMs !== null
                    ? `Live map · ${latencyMs} ms`
                    : "Using live OSM map"}
              </span>
            </span>
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
