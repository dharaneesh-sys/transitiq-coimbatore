import { Bus, Cpu, Map, Search, Wifi, WifiOff } from "lucide-react";

export type AppTab = "command" | "optimizer" | "lab" | "commuter";

interface LayoutShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  offlineMode: boolean;
  onToggleOffline: () => void;
  latencyMs: number | null;
  children: React.ReactNode;
}

const TABS: {
  id: AppTab;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: "command", label: "Live map", hint: "See crowds & test scenarios", icon: Map },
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
  children,
}: LayoutShellProps) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F5F7FA] text-[#0F172A]">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-3 shadow-xs">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0E7490] text-white shadow-sm">
            <Bus className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-base font-bold tracking-tight text-[#0F172A]">
              TRANSITIQ
            </div>
            <div className="text-xs text-[#64748B]">
              Coimbatore smart bus planner (TNSTC)
            </div>
          </div>
        </div>

        {/* Plain-English navigation tabs */}
        <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-1">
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
                    ? "bg-white text-[#0E7490] shadow-xs ring-1 ring-[#CBD5E1]"
                    : "text-[#475569] hover:bg-white/60 hover:text-[#0F172A]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Clear offline toggle */}
        <button
          onClick={onToggleOffline}
          title="Click to switch between live internet maps and our saved offline Coimbatore map"
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
            offlineMode
              ? "border-[#16A34A] bg-[#F0FDF4] text-[#15803D]"
              : "border-[#0E7490]/40 bg-[#ECFEFF] text-[#0E7490] hover:bg-[#CFFAFE]"
          }`}
        >
          {offlineMode ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
          <span className="text-left leading-tight">
            {offlineMode ? "Offline mode ON" : "Works offline"}
            <span className="block text-[10px] font-normal opacity-80">
              {offlineMode
                ? "Using saved city map"
                : latencyMs !== null
                  ? `Live map · ${latencyMs} ms`
                  : "Using live OSM map"}
            </span>
          </span>
        </button>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
