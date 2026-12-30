import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { GitBranch, MapPin, Pause, Play, Radio, Wifi, WifiOff } from "lucide-react";
import type {
  CorridorResult,
  HotspotsPayload,
  NetworkPayload,
  SimulationResult,
} from "../types/api";

interface TransitMapProps {
  network: NetworkPayload;
  result: SimulationResult | null;
  hotspots: HotspotsPayload | null;
  offlineBasemap: GeoJSON.FeatureCollection | null;
  offlineMode: boolean;
  selectedRouteId: string | null;
  refreshIntervalSec: number;
  onRefreshIntervalChange: (sec: number) => void;
  onSyncToNow: () => void;
  onSelectRoute: (routeId: string) => void;
}

const STATUS_COLOR: Record<string, string> = {
  underutilized: "#0284C7",
  healthy: "#16A34A",
  "near-capacity": "#D97706",
  "over-capacity": "#DC2626",
};

const STATUS_LABEL: Record<string, string> = {
  underutilized: "Plenty of space",
  healthy: "Smooth",
  "near-capacity": "Getting busy",
  "over-capacity": "Overcrowded",
};

// Short friendly names shown directly on the map alongside full popups
const SHORT_STOP_LABEL: Record<string, string> = {
  GPM: "Gandhipuram",
  UKM: "Ukkadam",
  SGN: "Singanallur",
  TNH: "Town Hall (CMCH)",
  RSP: "R.S. Puram",
  SBC: "Saibaba Colony",
  KVP: "Kavundampalayam",
  TDL: "Thudiyalur",
  LKM: "Lakshmi Mills",
  PSG: "PSG Tech",
  HPS: "Hopes",
  TDP: "Tidel Park",
  STR: "SITRA / Airport",
  KMC: "KMCH",
  GNP: "Ganapathy",
  PRZ: "Prozone Mall",
  SRP: "Saravanampatti",
  CHZ: "CHIL SEZ",
  SGM: "Sungam",
  RMP: "Ramanathapuram",
  OND: "Ondipudur",
  SDP: "Sundarapuram",
};

interface LineArc {
  coords: [number, number][];
  cumDist: number[];
  totalDist: number;
}

function buildLineArc(coords: [number, number][]): LineArc {
  if (coords.length < 2) {
    return { coords, cumDist: [0], totalDist: 0 };
  }
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    total += Math.hypot(dx, dy);
    cumDist.push(total);
  }
  return { coords, cumDist, totalDist: total };
}

function interpolateArc(arc: LineArc, t: number): [number, number] {
  const { coords, cumDist, totalDist } = arc;
  if (coords.length === 0) return [76.985, 11.022];
  if (coords.length === 1 || totalDist <= 0) return coords[0];
  const target = Math.max(0, Math.min(1, t)) * totalDist;
  let lo = 0;
  let hi = cumDist.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid] <= target) lo = mid;
    else hi = mid;
  }
  const segLen = cumDist[hi] - cumDist[lo];
  const frac = segLen > 0 ? (target - cumDist[lo]) / segLen : 0;
  const a = coords[lo];
  const b = coords[hi];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

function buildStyle(
  offlineMode: boolean,
  basemap: GeoJSON.FeatureCollection | null,
): maplibregl.StyleSpecification {
  const sources: Record<string, maplibregl.SourceSpecification> = {};
  const layers: maplibregl.LayerSpecification[] = [
    {
      id: "bg",
      type: "background",
      paint: { "background-color": "#EEF2F6" },
    },
  ];

  if (offlineMode) {
    sources["local-osm"] = {
      type: "geojson",
      data: basemap ?? { type: "FeatureCollection", features: [] },
    };
    layers.push(
      {
        id: "offline-water",
        type: "fill",
        source: "local-osm",
        filter: ["==", ["get", "layer"], "water"],
        paint: { "fill-color": "#BAE6FD", "fill-opacity": 0.9 },
      },
      {
        id: "offline-roads-secondary",
        type: "line",
        source: "local-osm",
        filter: ["all", ["==", ["get", "layer"], "road"], ["==", ["get", "highway"], "secondary"]],
        paint: { "line-color": "#CBD5E1", "line-width": 1.2, "line-opacity": 0.85 },
      },
      {
        id: "offline-roads-major",
        type: "line",
        source: "local-osm",
        filter: ["all", ["==", ["get", "layer"], "road"], ["!=", ["get", "highway"], "secondary"]],
        paint: { "line-color": "#94A3B8", "line-width": 2.0, "line-opacity": 0.9 },
      },
    );
  } else {
    sources["osm-live"] = {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap contributors",
    };
    layers.push({
      id: "osm-live-layer",
      type: "raster",
      source: "osm-live",
      minzoom: 0,
      maxzoom: 19,
      paint: {
        "raster-opacity": 0.72,
        "raster-saturation": -0.35,
      },
    });
  }

  return { version: 8, sources, layers };
}

export function TransitMap({
  network,
  result,
  hotspots,
  offlineBasemap,
  offlineMode,
  selectedRouteId,
  refreshIntervalSec,
  onRefreshIntervalChange,
  onSyncToNow,
  onSelectRoute,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [phaseView, setPhaseView] = useState<"after" | "before">("after");
  const [showBypass, setShowBypass] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [mapReadyTick, setMapReadyTick] = useState(0);
  // Real-time bus movement state (default 1x = real-world km/h along actual OSRM distance!)
  const [isPlaying, setIsPlaying] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const simTimeRef = useRef<number>(0);

  const corridorResById = useMemo(() => {
    const map: Record<string, CorridorResult> = {};
    for (const r of result?.corridors ?? []) map[r.route_id] = r;
    return map;
  }, [result]);

  // Precompute arc-length tables so buses glide at constant speed (no vertex-index jitter)
  const corridorArcs = useMemo(() => {
    const map: Record<string, LineArc> = {};
    for (const c of network.corridors) {
      const coords = network.osrm_geometries[c.id]?.primary?.coordinates ?? [];
      map[c.id] = buildLineArc(coords);
    }
    return map;
  }, [network]);

  const corridorsGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    for (const c of network.corridors) {
      const geom = network.osrm_geometries[c.id]?.primary?.coordinates ?? [];
      if (geom.length < 2) continue;
      const res = corridorResById[c.id];
      const status = res ? (phaseView === "after" ? res.status_after : res.status_before) : "healthy";
      const load = res ? (phaseView === "after" ? res.load_factor_after : res.load_factor_before) : 60;
      const buses = res ? (phaseView === "after" ? res.bus_count_after : res.bus_count_before) : c.bus_count;
      const isSelected = selectedRouteId === c.id;
      features.push({
        type: "Feature",
        properties: {
          route_id: c.id,
          name: c.short_name,
          road: c.road_name,
          color: STATUS_COLOR[status] ?? c.color,
          status_label: STATUS_LABEL[status] ?? status,
          load,
          buses,
          width: isSelected ? 8 : 5.2,
          opacity: selectedRouteId && !isSelected ? 0.35 : 0.92,
        },
        geometry: { type: "LineString", coordinates: geom },
      });
    }
    return { type: "FeatureCollection", features };
  }, [network, corridorResById, phaseView, selectedRouteId]);

  const bypassGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!showBypass || !result) return { type: "FeatureCollection", features: [] };
    const features: GeoJSON.Feature[] = [];
    for (const rec of result.route_recommendations) {
      if (!rec.recommend_bypass) continue;
      const geom = network.osrm_geometries[rec.route_id]?.bypass?.coordinates ?? [];
      if (geom.length < 2) continue;
      features.push({
        type: "Feature",
        properties: {
          route_id: rec.route_id,
          bypass_name: rec.bypass_name,
          time_saved: rec.time_saved_min,
        },
        geometry: { type: "LineString", coordinates: geom },
      });
    }
    return { type: "FeatureCollection", features };
  }, [network, result, showBypass]);

  const stopsGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    return {
      type: "FeatureCollection",
      features: network.stops.map((s) => ({
        type: "Feature",
        properties: {
          id: s.id,
          label: SHORT_STOP_LABEL[s.id] ?? s.name,
          name: s.name,
          zone: s.zone,
          is_essential: s.is_essential,
          equity_tag: s.equity_tag ?? "",
        },
        geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      })),
    };
  }, [network.stops]);

  const hotspotGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!showHotspots || !hotspots) return { type: "FeatureCollection", features: [] };
    return {
      type: "FeatureCollection",
      features: hotspots.clusters.map((h) => ({
        type: "Feature",
        properties: {
          name: h.name,
          demand: h.estimated_hourly_demand,
          dist: h.distance_to_stop_km,
          underserved: h.underserved,
          action: h.recommended_action,
        },
        geometry: { type: "Point", coordinates: [h.lng, h.lat] },
      })),
    };
  }, [hotspots, showHotspots]);

  useEffect(() => {
    if (!containerRef.current) return;
    const prevCenter = mapRef.current?.getCenter();
    const prevZoom = mapRef.current?.getZoom();

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(offlineMode, offlineBasemap),
      center: prevCenter ? [prevCenter.lng, prevCenter.lat] : network.center,
      zoom: prevZoom ?? network.zoom,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    map.on("load", () => {
      map.addSource("corridors", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("bypasses", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("hotspots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("stops", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("buses", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

      // White casing under corridor lines for crisp daylight contrast
      map.addLayer({
        id: "corridors-casing",
        type: "line",
        source: "corridors",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#FFFFFF",
          "line-width": ["+", ["get", "width"], 3.5],
          "line-opacity": 0.9,
        },
      });

      map.addLayer({
        id: "corridors-line",
        type: "line",
        source: "corridors",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
        },
      });

      map.addLayer({
        id: "bypasses-line",
        type: "line",
        source: "bypasses",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#7C3AED",
          "line-width": 3.5,
          "line-dasharray": [2, 1.5],
          "line-opacity": 0.95,
        },
      });

      map.addLayer({
        id: "hotspots-circle",
        type: "circle",
        source: "hotspots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "demand"], 60, 14, 220, 24],
          "circle-color": "#E11D48",
          "circle-opacity": 0.16,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#E11D48",
          "circle-stroke-opacity": 0.75,
        },
      });

      map.addLayer({
        id: "stops-circle",
        type: "circle",
        source: "stops",
        paint: {
          "circle-radius": ["case", ["get", "is_essential"], 6, 4.2],
          "circle-color": "#FFFFFF",
          "circle-stroke-width": 2.2,
          "circle-stroke-color": [
            "match",
            ["get", "equity_tag"],
            "hospital", "#16A34A",
            "it", "#0E7490",
            "college", "#D97706",
            "#334155",
          ],
        },
      });

      // Plain common stop names directly on map
      map.addLayer({
        id: "stops-label",
        type: "symbol",
        source: "stops",
        minzoom: 10.5,
        layout: {
          "text-field": ["get", "label"],
          "text-size": 11,
          "text-offset": [0, 1.15],
          "text-anchor": "top",
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#0F172A",
          "text-halo-color": "#FFFFFF",
          "text-halo-width": 1.8,
        },
      });

      map.addLayer({
        id: "buses-dot",
        type: "circle",
        source: "buses",
        paint: {
          "circle-radius": 5.5,
          "circle-color": ["get", "color"],
          "circle-stroke-width": 2.2,
          "circle-stroke-color": "#FFFFFF",
        },
      });

      map.on("click", "corridors-line", (e) => {
        const feat = e.features?.[0];
        const rid = feat?.properties?.route_id;
        if (!rid) return;
        onSelectRoute(rid);
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-size:12px;">
              <div style="font-weight:700;color:#0F172A;">${feat?.properties?.name} <span style="color:#64748B;font-weight:500;">(${rid})</span></div>
              <div style="color:#475569;font-size:11px;margin-top:2px;">${feat?.properties?.road}</div>
              <div style="display:flex;justify-content:space-between;margin-top:8px;padding-top:8px;border-top:1px solid #E2E8F0;font-size:12px;">
                <span><strong style="color:${feat?.properties?.color}">${feat?.properties?.status_label}</strong> (${feat?.properties?.load}%)</span>
                <span><strong>${feat?.properties?.buses}</strong> buses</span>
              </div>
            </div>`,
          )
          .addTo(map);
      });

      map.on("click", "stops-circle", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "240px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-size:12px;">
              <div style="font-weight:700;color:#0F172A;">${feat.properties?.name}</div>
              <div style="color:#64748B;font-size:11px;margin-top:2px;">Area: ${feat.properties?.zone} (${feat.properties?.id})</div>
              ${feat.properties?.is_essential ? '<div style="color:#15803D;font-size:11px;font-weight:600;margin-top:5px;">Protected essential stop</div>' : ""}
            </div>`,
          )
          .addTo(map);
      });

      map.on("click", "hotspots-circle", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-size:12px;">
              <div style="font-weight:700;color:#E11D48;">Area needing more buses</div>
              <div style="font-weight:600;color:#0F172A;margin-top:2px;">${feat.properties?.name}</div>
              <div style="color:#475569;font-size:11px;margin-top:4px;">~${feat.properties?.demand} riders/hr · ${feat.properties?.dist} km to nearest stop</div>
              <div style="color:#64748B;font-size:11px;margin-top:4px;">${feat.properties?.action}</div>
            </div>`,
          )
          .addTo(map);
      });

      map.on("click", "buses-dot", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "240px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-size:12px;">
              <div style="font-weight:700;color:#0F172A;">Bus ${feat.properties?.bus_label}</div>
              <div style="color:#475569;font-size:11px;margin-top:2px;">${feat.properties?.route_name} (${feat.properties?.route_id})</div>
              <div style="display:flex;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px solid #E2E8F0;font-size:11px;">
                <span>Speed: <strong>${feat.properties?.speed_kmph} km/h</strong></span>
                <span>Load: <strong>${feat.properties?.load}%</strong></span>
              </div>
              <div style="color:#64748B;font-size:10px;margin-top:4px;">Moving at ${feat.properties?.mult}× pace along real road</div>
            </div>`,
          )
          .addTo(map);
      });

      for (const lyr of ["corridors-line", "stops-circle", "hotspots-circle", "buses-dot"]) {
        map.on("mouseenter", lyr, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", lyr, () => {
          map.getCanvas().style.cursor = "";
        });
      }

      mapRef.current = map;
      setMapReadyTick((t) => t + 1);
    });

    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [offlineMode, offlineBasemap, network.center, network.zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    (map.getSource("corridors") as GeoJSONSource | undefined)?.setData(corridorsGeoJson);
    (map.getSource("bypasses") as GeoJSONSource | undefined)?.setData(bypassGeoJson);
    (map.getSource("stops") as GeoJSONSource | undefined)?.setData(stopsGeoJson);
    (map.getSource("hotspots") as GeoJSONSource | undefined)?.setData(hotspotGeoJson);
  }, [corridorsGeoJson, bypassGeoJson, stopsGeoJson, hotspotGeoJson, mapReadyTick]);

  // Buttery-smooth arc-length bus glide (~30 FPS via rAF delta-time)
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    let lastRender = 0;

    const drawBuses = () => {
      const map = mapRef.current;
      if (!map) return;
      const src = map.getSource("buses") as GeoJSONSource | undefined;
      if (!src) return;

      const simSec = simTimeRef.current;
      const features: GeoJSON.Feature[] = [];
      network.corridors.forEach((c, cIdx) => {
        const arc = corridorArcs[c.id];
        if (!arc || arc.coords.length < 2) return;
        const distanceKm = Math.max(network.osrm_geometries[c.id]?.primary?.distance_km ?? 12.0, 2.0);
        const res = corridorResById[c.id];
        const busCount = res ? (phaseView === "after" ? res.bus_count_after : res.bus_count_before) : c.bus_count;
        const status = res ? (phaseView === "after" ? res.status_after : res.status_before) : "healthy";
        const speedKmph = res ? res.avg_speed_kmph : 22;
        const load = res ? (phaseView === "after" ? res.load_factor_after : res.load_factor_before) : 60;
        const fracPerSec = (speedKmph / 3600) / distanceKm;
        for (let b = 0; b < busCount; b++) {
          const dir = b % 2 === 0 ? 1 : -1;
          const raw = (simSec * fracPerSec + b / busCount + cIdx * 0.17) % 1;
          const t = dir === 1 ? raw : 1 - raw;
          features.push({
            type: "Feature",
            properties: {
              color: STATUS_COLOR[status] ?? c.color,
              bus_label: `#${b + 1} (${dir === 1 ? "outbound" : "return"})`,
              route_id: c.id,
              route_name: c.short_name,
              speed_kmph: speedKmph,
              load,
              mult: speedMultiplier,
            },
            geometry: { type: "Point", coordinates: interpolateArc(arc, t) },
          });
        }
      });
      src.setData({ type: "FeatureCollection", features });
    };

    drawBuses();
    if (!isPlaying) return;

    const frame = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;
      simTimeRef.current += dt * speedMultiplier;
      if (now - lastRender >= 33) {
        lastRender = now;
        drawBuses();
      }
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [network, corridorArcs, corridorResById, phaseView, mapReadyTick, isPlaying, speedMultiplier]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#EEF2F6] shadow-xs">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left clear map view buttons */}
      <div className="pointer-events-auto absolute left-3 top-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white/95 p-1 shadow-sm backdrop-blur">
          <button
            onClick={() => setPhaseView("before")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              phaseView === "before"
                ? "bg-[#DC2626] text-white"
                : "text-[#475569] hover:bg-[#F1F5F9]"
            }`}
          >
            Current problem
          </button>
          <button
            onClick={() => setPhaseView("after")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              phaseView === "after"
                ? "bg-[#16A34A] text-white"
                : "text-[#475569] hover:bg-[#F1F5F9]"
            }`}
          >
            After AI fix
          </button>
        </div>

        <button
          onClick={() => setShowBypass((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur transition-colors ${
            showBypass
              ? "border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]"
              : "border-[#CBD5E1] bg-white/90 text-[#475569]"
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          Fast bypass roads
        </button>

        <button
          onClick={() => setShowHotspots((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur transition-colors ${
            showHotspots
              ? "border-[#E11D48] bg-[#FFF1F2] text-[#BE123C]"
              : "border-[#CBD5E1] bg-white/90 text-[#475569]"
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          Areas missing buses
        </button>
      </div>

      {/* Top-right below zoom: Real-time playback & refresh interval bar */}
      <div className="pointer-events-auto absolute bottom-14 left-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white/95 px-2.5 py-1.5 text-[11px] shadow-sm backdrop-blur">
        <button
          onClick={() => setIsPlaying((v) => !v)}
          title={isPlaying ? "Pause moving bus dots" : "Resume moving bus dots"}
          className="flex items-center gap-1 rounded-md bg-[#F1F5F9] px-2 py-1 font-semibold text-[#0F172A] hover:bg-[#E2E8F0]"
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {isPlaying ? "Pause buses" : "Play buses"}
        </button>

        <div className="flex items-center gap-1">
          <span className="text-[#64748B]">Bus speed:</span>
          {[
            { v: 1, label: "1× Real" },
            { v: 5, label: "5×" },
            { v: 10, label: "10×" },
          ].map((s) => (
            <button
              key={s.v}
              onClick={() => setSpeedMultiplier(s.v)}
              className={`rounded px-1.5 py-0.5 font-semibold transition-colors ${
                speedMultiplier === s.v
                  ? "bg-[#0E7490] text-white"
                  : "bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <span className="h-3.5 w-px bg-[#CBD5E1]" />

        <div className="flex items-center gap-1.5">
          <Radio className={`h-3 w-3 ${refreshIntervalSec > 0 ? "text-[#16A34A]" : "text-[#94A3B8]"}`} />
          <span className="text-[#64748B]">Auto-refresh:</span>
          <select
            value={refreshIntervalSec}
            onChange={(e) => onRefreshIntervalChange(Number(e.target.value))}
            className="rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#0F172A] outline-none"
          >
            <option value={0}>On change</option>
            <option value={10}>Every 10s</option>
            <option value={30}>Every 30s</option>
            <option value={60}>Every 60s</option>
          </select>
        </div>

        <button
          onClick={onSyncToNow}
          title="Set simulation clock to your current real local time"
          className="rounded-md border border-[#0E7490]/30 bg-[#ECFEFF] px-2 py-0.5 font-semibold text-[#0E7490] hover:bg-[#CFFAFE]"
        >
          Sync to now
        </button>
      </div>

      {/* Bottom-left plain English color legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-lg border border-[#CBD5E1] bg-white/95 px-3 py-2 text-[11px] font-medium text-[#334155] shadow-sm backdrop-blur">
        <span className="flex items-center gap-1.5 text-[#0F172A]">
          {offlineMode ? (
            <WifiOff className="h-3.5 w-3.5 text-[#16A34A]" />
          ) : (
            <Wifi className="h-3.5 w-3.5 text-[#0E7490]" />
          )}
          {offlineMode ? "Saved offline map" : "Live OpenStreetMap"}
        </span>
        <span className="h-3.5 w-px bg-[#CBD5E1]" />
        <span className="flex items-center gap-1.5 text-[#0F172A]">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-white bg-[#0E7490] ring-1 ring-[#0E7490]/50" />
          Moving dots = buses (click one)
        </span>
        <span className="h-3.5 w-px bg-[#CBD5E1]" />
        {[
          { label: "Smooth", color: "#16A34A" },
          { label: "Busy", color: "#D97706" },
          { label: "Overcrowded", color: "#DC2626" },
          { label: "Spare", color: "#0284C7" },
          { label: "Bypass road", color: "#7C3AED" },
        ].map((item) => (
          <span key={item.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
