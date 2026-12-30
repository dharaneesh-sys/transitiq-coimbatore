import { useCallback, useEffect, useState } from "react";
import { CommuterView } from "./components/CommuterView";
import { FleetOptimizerView } from "./components/FleetOptimizerView";
import { KpiStrip } from "./components/KpiStrip";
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

  const runSimulation = useCallback(async (input: ScenarioInput) => {
    setRunning(true);
    setError(null);
    try {
      const [{ data, latencyMs: ms }, hs] = await Promise.all([
        api.simulate(input),
        api.getHotspots({ hour: input.hour, rain_mm: input.rain_mm, surge_pct: input.surge_pct }),
      ]);
      setResult(data);
      setLatencyMs(ms);
      setHotspots(hs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backend API unreachable");
    } finally {
      setRunning(false);
    }
  }, []);

  // Initial bootstrap: load network, offline basemap, metrics & initial scenario
  useEffect(() => {
    Promise.all([api.getNetwork(), api.getOfflineBasemap(), api.getMlMetrics()])
      .then(([net, basemap, metrics]) => {
        setNetwork(net);
        setOfflineBasemap(basemap);
        setMlMetrics(metrics);
        return runSimulation(DEFAULT_SCENARIO);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to connect to TRANSITIQ backend (:8000)");
      });
  }, [runSimulation]);

  // Refresh 24h ML curve whenever corridor or scenario changes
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
  }, [network, forecastRouteId, scenario.day_of_week, scenario.rain_mm, scenario.traffic_level, scenario.surge_route_id, scenario.surge_pct]);

  const handleScenarioChange = (patch: Partial<ScenarioInput>) => {
    setActivePresetId(null);
    setScenario((prev) => ({ ...prev, ...patch }));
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
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0A0E14] p-6 text-center text-[#E8EEF5]">
        <div className="max-w-md rounded-lg border border-[#EF4444]/40 bg-[#111722] p-6">
          <h1 className="font-display text-lg font-semibold text-white">TRANSITIQ backend offline</h1>
          <p className="mt-2 text-xs text-[#94A3B8]">{error}</p>
          <p className="font-mono-num mt-3 rounded bg-[#0A0E14] p-2 text-[11px] text-[#14B8D4]">
            uvicorn api.main:app --port 8000
          </p>
        </div>
      </div>
    );
  }

  if (!network) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#0A0E14] text-sm text-[#8C9BAE]">
        Initializing Coimbatore TNSTC telemetry & ML artifacts…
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
      presets={network.presets}
      activePresetId={activePresetId}
      onSelectPreset={handleSelectPreset}
    >
      {activeTab === "command" && (
        <div className="flex h-full w-full flex-col overflow-hidden lg:flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-3">
            {error && (
              <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
                {error}
              </div>
            )}
            {result && <KpiStrip result={result} compact />}
            <div className="min-h-0 flex-1">
              <TransitMap
                network={network}
                result={result}
                hotspots={hotspots}
                offlineBasemap={offlineBasemap}
                offlineMode={offlineMode}
                selectedRouteId={selectedRouteId}
                onSelectRoute={(rid) => {
                  setSelectedRouteId(rid);
                  setForecastRouteId(rid);
                }}
              />
            </div>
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
          <div className="flex h-full items-center justify-center p-6 text-xs text-[#8C9BAE]">
            {error ?? "Running initial MILP fleet optimization…"}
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
