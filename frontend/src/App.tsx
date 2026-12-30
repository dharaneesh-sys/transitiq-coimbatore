import { useCallback, useEffect, useRef, useState } from "react";
import { CommuterView } from "./components/CommuterView";
import { FleetOptimizerView } from "./components/FleetOptimizerView";
import { KpiStrip, StoryBanner } from "./components/KpiStrip";
import { LayoutShell, type AppTab } from "./components/LayoutShell";
import { ModelLabView } from "./components/ModelLabView";
import { ScenarioDrawer } from "./components/ScenarioDrawer";
import { TransitMap } from "./components/TransitMap";
import { api } from "./lib/api";
import type {
  ForecastPoint,
  HotspotsPayload,
  MlMetricsPayload,
  NetworkPayload,
  PresetDef,
  ScenarioInput,
  SimulationResult,
} from "./types/api";

const DEFAULT_SCENARIO: ScenarioInput = {
  hour: 18,
  day_of_week: 3,
  rain_mm: 28,
  traffic_level: "heavy",
  incident: "ganapathy_choke",
  surge_route_id: "CBE-S11",
  surge_pct: 45,
  equity_weight: 0.65,
  equity_guard: true,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("command");
  const [offlineMode, setOfflineMode] = useState(false);
  const [network, setNetwork] = useState<NetworkPayload | null>(null);
  const [offlineBasemap, setOfflineBasemap] = useState<GeoJSON.FeatureCollection | null>(null);
  const [scenario, setScenario] = useState<ScenarioInput>(DEFAULT_SCENARIO);
  const [activePresetId, setActivePresetId] = useState<string | null>("sathy_monsoon");
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [mlMetrics, setMlMetrics] = useState<MlMetricsPayload | null>(null);
  const [hotspots, setHotspots] = useState<HotspotsPayload | null>(null);
  const [forecastRouteId, setForecastRouteId] = useState("CBE-S11");
  const [forecast24h, setForecast24h] = useState<ForecastPoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState<number>(0); // 0 = manual/auto-on-change
  const simAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);

  const runSimulation = useCallback(async (input: ScenarioInput) => {
    // Cancel any stale in-flight request so rapid slider changes never stall or overwrite newer data
    simAbortRef.current?.abort();
    const controller = new AbortController();
    simAbortRef.current = controller;

    setRunning(true);
    setError(null);
    try {
      const [{ data, latencyMs: ms }, hs] = await Promise.all([
        api.simulate(input, controller.signal),
        api.getHotspots(
          { hour: input.hour, rain_mm: input.rain_mm, surge_pct: input.surge_pct },
          controller.signal,
        ),
      ]);
      if (controller.signal.aborted) return;
      setResult(data);
      setLatencyMs(ms);
      setHotspots(hs);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Could not reach backend server.");
    } finally {
      if (!controller.signal.aborted) {
        setRunning(false);
      }
    }
  }, []);

  useEffect(() => {
    Promise.all([api.getNetwork(), api.getOfflineBasemap(), api.getMlMetrics()])
      .then(([net, basemap, metrics]) => {
        setNetwork(net);
        setOfflineBasemap(basemap);
        setMlMetrics(metrics);
        return runSimulation(DEFAULT_SCENARIO);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not connect to backend (:8000).");
      });
  }, [runSimulation]);

  useEffect(() => {
    if (!network) return;
    api
      .getForecast24h({
        route_id: forecastRouteId,
        day_of_week: scenario.day_of_week,
        rain_mm: scenario.rain_mm,
        traffic_level: scenario.traffic_level,
        surge_pct: scenario.surge_route_id === forecastRouteId ? scenario.surge_pct : 0,
      })
      .then((res) => setForecast24h(res.points))
      .catch(() => {});
  }, [
    network,
    forecastRouteId,
    scenario.day_of_week,
    scenario.rain_mm,
    scenario.traffic_level,
    scenario.surge_route_id,
    scenario.surge_pct,
  ]);

  // Optional live polling interval controlled by user on the map (10s / 30s / 60s)
  useEffect(() => {
    if (!network || refreshIntervalSec <= 0) return;
    const id = window.setInterval(() => {
      void runSimulation(scenario);
    }, refreshIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [network, refreshIntervalSec, scenario, runSimulation]);

  const handleScenarioChange = (patch: Partial<ScenarioInput>) => {
    setActivePresetId(null);
    setScenario((prev) => {
      const next = { ...prev, ...patch };
      // Smooth debounced auto-update so every slider/dropdown responds without needing an extra click
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = window.setTimeout(() => {
        void runSimulation(next);
      }, 220);
      return next;
    });
  };

  const handleSyncToNow = () => {
    const now = new Date();
    const jsDay = now.getDay(); // 0=Sun..6=Sat
    const dayOfWeek = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
    const hour = now.getHours();
    const isPeak = (hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 20);
    handleScenarioChange({
      hour,
      day_of_week: dayOfWeek,
      traffic_level: isPeak ? "heavy" : "moderate",
      rain_mm: 0,
      incident: isPeak ? "ganapathy_choke" : "none",
    });
  };

  const handleSelectPreset = (preset: PresetDef) => {
    const next: ScenarioInput = {
      hour: preset.hour,
      day_of_week: preset.day_of_week,
      rain_mm: preset.rain_mm,
      traffic_level: preset.traffic_level,
      incident: preset.incident,
      surge_route_id: preset.surge_route_id,
      surge_pct: preset.surge_pct,
      equity_weight: preset.equity_weight,
      equity_guard: preset.equity_guard,
    };
    setActivePresetId(preset.id);
    setScenario(next);
    setForecastRouteId(preset.surge_route_id);
    void runSimulation(next);
  };

  const handleReset = () => {
    const morning = network?.presets.find((p) => p.id === "morning_peak");
    if (morning) {
      handleSelectPreset(morning);
    } else {
      setScenario(DEFAULT_SCENARIO);
      void runSimulation(DEFAULT_SCENARIO);
    }
  };

  const handleRetrain = async () => {
    const res = await api.retrainModels();
    setMlMetrics(res.metrics);
    await runSimulation(scenario);
  };

  if (error && !network) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#F5F7FA] p-6 text-center text-[#0F172A]">
        <div className="max-w-md rounded-xl border border-[#FCA5A5] bg-white p-6 shadow-sm">
          <h1 className="font-display text-lg font-bold">Backend server is not running</h1>
          <p className="mt-2 text-sm text-[#475569]">{error}</p>
          <p className="font-mono-num mt-3 rounded-lg bg-[#F1F5F9] p-2.5 text-xs text-[#0E7490]">
            ./start.sh
          </p>
        </div>
      </div>
    );
  }

  if (!network) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F5F7FA] text-sm font-medium text-[#475569]">
        Loading Coimbatore bus map and AI models…
      </div>
    );
  }

  return (
    <LayoutShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      offlineMode={offlineMode}
      onToggleOffline={() => setOfflineMode((v) => !v)}
      latencyMs={latencyMs}
    >
      {activeTab === "command" && (
        <div className="flex h-full w-full flex-col overflow-hidden lg:flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4">
            {error && (
              <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}
            {result && <StoryBanner result={result} />}
            <div className="min-h-0 flex-1">
              <TransitMap
                network={network}
                result={result}
                hotspots={hotspots}
                offlineBasemap={offlineBasemap}
                offlineMode={offlineMode}
                selectedRouteId={selectedRouteId}
                refreshIntervalSec={refreshIntervalSec}
                onRefreshIntervalChange={setRefreshIntervalSec}
                onSyncToNow={handleSyncToNow}
                onSelectRoute={(rid) => {
                  setSelectedRouteId(rid);
                  setForecastRouteId(rid);
                }}
              />
            </div>
            {result && <KpiStrip result={result} />}
          </div>
          <ScenarioDrawer
            scenario={scenario}
            corridors={network.corridors}
            incidents={network.incidents}
            presets={network.presets}
            activePresetId={activePresetId}
            running={running}
            onChange={handleScenarioChange}
            onSelectPreset={handleSelectPreset}
            onRun={() => void runSimulation(scenario)}
            onReset={handleReset}
          />
        </div>
      )}

      {activeTab === "optimizer" &&
        (result ? (
          <FleetOptimizerView result={result} />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-sm text-[#64748B]">
            {error ?? "Preparing bus plan…"}
          </div>
        ))}

      {activeTab === "lab" && (
        <ModelLabView
          metrics={mlMetrics}
          simulation={result}
          forecast24h={forecast24h}
          forecastRouteId={forecastRouteId}
          onForecastRouteChange={setForecastRouteId}
          hotspots={hotspots}
          onRetrain={handleRetrain}
        />
      )}

      {activeTab === "commuter" && <CommuterView network={network} scenario={scenario} />}
    </LayoutShell>
  );
}
