import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type Map as MapLibreMap, type GeoJSONSource } from "maplibre-gl";
import { Layers, Radio, Sparkles } from "lucide-react";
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
  onSelectRoute: (routeId: string) => void;
}

const STATUS_COLOR: Record<string, string> = {
  underutilized: "#38BDF8",
  healthy: "#22C55E",
  "near-capacity": "#F59E0B",
  "over-capacity": "#EF4444",
};

function interpolateLine(coords: [number, number][], t: number): [number, number] {
  if (coords.length === 0) return [76.985, 11.022];
  if (coords.length === 1) return coords[0];
  const clamped = Math.max(0, Math.min(1, t));
  const idxFloat = clamped * (coords.length - 1);
  const idx = Math.floor(idxFloat);
  const nextIdx = Math.min(coords.length - 1, idx + 1);
  const frac = idxFloat - idx;
  const a = coords[idx];
  const b = coords[nextIdx];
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
      paint: { "background-color": offlineMode ? "#080D14" : "#0A0E14" },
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
        paint: {
          "fill-color": "#0F2A3F",
          "fill-opacity": 0.9,
        },
      },
      {
        id: "offline-roads-secondary",
        type: "line",
        source: "local-osm",
        filter: ["all", ["==", ["get", "layer"], "road"], ["==", ["get", "highway"], "secondary"]],
        paint: {
          "line-color": "#1E2A3A",
          "line-width": 1.1,
          "line-opacity": 0.75,
        },
      },
      {
        id: "offline-roads-major",
        type: "line",
        source: "local-osm",
        filter: ["all", ["==", ["get", "layer"], "road"], ["!=", ["get", "highway"], "secondary"]],
        paint: {
          "line-color": "#2B3B52",
          "line-width": 1.9,
          "line-opacity": 0.9,
        },
      },
    );
  } else {
    sources["osm-live"] = {
      type: "raster",
      tiles: [
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      ],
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
        "raster-opacity": 0.42,
        "raster-saturation": -0.82,
        "raster-brightness-max": 0.48,
        "raster-brightness-min": 0.04,
        "raster-contrast": 0.28,
      },
    });
  }

  return {
    version: 8,
    sources,
    layers,
  };
}

export function TransitMap({
  network,
  result,
  hotspots,
  offlineBasemap,
  offlineMode,
  selectedRouteId,
  onSelectRoute,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [phaseView, setPhaseView] = useState<"after" | "before">("after");
  const [showBypass, setShowBypass] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [mapReadyTick, setMapReadyTick] = useState(0);

  const corridorResById = useMemo(() => {
    const map: Record<string, CorridorResult> = {};
    for (const r of result?.corridors ?? []) map[r.route_id] = r;
    return map;
  }, [result]);

  // Build GeoJSON for corridors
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
          load,
          buses,
          status,
          width: isSelected ? 7 : 4.2,
          opacity: selectedRouteId && !isSelected ? 0.35 : 0.92,
        },
        geometry: {
          type: "LineString",
          coordinates: geom,
        },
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
        geometry: {
          type: "LineString",
          coordinates: geom,
        },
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
          name: s.name,
          zone: s.zone,
          is_essential: s.is_essential,
          equity_tag: s.equity_tag ?? "",
        },
        geometry: {
          type: "Point",
          coordinates: [s.lng, s.lat],
        },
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
        geometry: {
          type: "Point",
          coordinates: [h.lng, h.lat],
        },
      })),
    };
  }, [hotspots, showHotspots]);

  const feederGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!showHotspots || !hotspots || hotspots.proposed_feeder.coordinates.length < 2) {
      return { type: "FeatureCollection", features: [] };
    }
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { name: hotspots.proposed_feeder.name },
          geometry: {
            type: "LineString",
            coordinates: hotspots.proposed_feeder.coordinates,
          },
        },
      ],
    };
  }, [hotspots, showHotspots]);

  // Initialize / switch style on offlineMode toggle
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
      map.addSource("feeder", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("hotspots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("stops", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("buses", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

      // Corridor glow halo
      map.addLayer({
        id: "corridors-halo",
        type: "line",
        source: "corridors",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["+", ["get", "width"], 8],
          "line-opacity": 0.28,
        },
      });

      // Corridor primary line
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

      // AI Bypass dashed overlay
      map.addLayer({
        id: "bypasses-line",
        type: "line",
        source: "bypasses",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#A78BFA",
          "line-width": 3,
          "line-dasharray": [2, 2],
          "line-opacity": 0.9,
        },
      });

      // DBSCAN proposed express feeder
      map.addLayer({
        id: "feeder-line",
        type: "line",
        source: "feeder",
        paint: {
          "line-color": "#F472B6",
          "line-width": 2,
          "line-dasharray": [1.5, 2],
          "line-opacity": 0.7,
        },
      });

      // DBSCAN hotspot pulses
      map.addLayer({
        id: "hotspots-circle",
        type: "circle",
        source: "hotspots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "demand"], 60, 12, 220, 22],
          "circle-color": ["case", ["get", "underserved"], "#F43F5E", "#F59E0B"],
          "circle-opacity": 0.22,
          "circle-stroke-width": 1.5,
          "circle-stroke-color": ["case", ["get", "underserved"], "#FB7185", "#FCD34D"],
          "circle-stroke-opacity": 0.75,
        },
      });

      // Real Coimbatore stops
      map.addLayer({
        id: "stops-circle",
        type: "circle",
        source: "stops",
        paint: {
          "circle-radius": ["case", ["get", "is_essential"], 5.2, 3.6],
          "circle-color": [
            "match",
            ["get", "equity_tag"],
            "hospital", "#4ADE80",
            "it", "#14B8D4",
            "college", "#F59E0B",
            "#E2E8F0",
          ],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#0A0E14",
        },
      });

      // Stop labels at readable zoom
      map.addLayer({
        id: "stops-label",
        type: "symbol",
        source: "stops",
        minzoom: 11.4,
        layout: {
          "text-field": ["get", "id"],
          "text-size": 9.5,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#CBD5E1",
          "text-halo-color": "#0A0E14",
          "text-halo-width": 1.2,
        },
      });

      // Animated bus markers
      map.addLayer({
        id: "buses-dot",
        type: "circle",
        source: "buses",
        paint: {
          "circle-radius": 4.8,
          "circle-color": "#FFFFFF",
          "circle-stroke-width": 2.4,
          "circle-stroke-color": ["get", "color"],
        },
      });

      // Interactions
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
              <div style="font-weight:600;color:#fff;">${rid} · ${feat?.properties?.name}</div>
              <div style="color:#94A3B8;font-size:11px;margin-top:2px;">${feat?.properties?.road}</div>
              <div style="display:flex;justify-content:space-between;margin-top:8px;font-family:'IBM Plex Mono',monospace;font-size:11px;">
                <span>Load: <strong style="color:${feat?.properties?.color}">${feat?.properties?.load}%</strong></span>
                <span>Buses: <strong style="color:#fff">${feat?.properties?.buses}</strong></span>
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
              <div style="font-weight:600;color:#fff;">${feat.properties?.name}</div>
              <div style="color:#94A3B8;font-size:11px;margin-top:2px;">Stop ${feat.properties?.id} · ${feat.properties?.zone}</div>
              ${feat.properties?.is_essential ? '<div style="color:#4ADE80;font-size:10px;margin-top:4px;">Essential hub (protected by routing constraints)</div>' : ""}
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
              <div style="font-weight:600;color:#FB7185;">DBSCAN Hotspot: ${feat.properties?.name}</div>
              <div style="color:#CBD5E1;font-size:11px;margin-top:4px;">Est. ${feat.properties?.demand} pax/hr · ${feat.properties?.dist} km from nearest stop</div>
              <div style="color:#94A3B8;font-size:10px;margin-top:4px;">${feat.properties?.action}</div>
            </div>`,
          )
          .addTo(map);
      });

      for (const lyr of ["corridors-line", "stops-circle", "hotspots-circle"]) {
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

  // Sync GeoJSON sources when data/filters change (do not block on pending raster tiles)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    (map.getSource("corridors") as GeoJSONSource | undefined)?.setData(corridorsGeoJson);
    (map.getSource("bypasses") as GeoJSONSource | undefined)?.setData(bypassGeoJson);
    (map.getSource("stops") as GeoJSONSource | undefined)?.setData(stopsGeoJson);
    (map.getSource("hotspots") as GeoJSONSource | undefined)?.setData(hotspotGeoJson);
    (map.getSource("feeder") as GeoJSONSource | undefined)?.setData(feederGeoJson);
  }, [corridorsGeoJson, bypassGeoJson, stopsGeoJson, hotspotGeoJson, feederGeoJson, mapReadyTick]);

  // Smooth animated bus markers along real OSRM road polylines
  useEffect(() => {
    let rafId = 0;
    const animate = (now: number) => {
      const map = mapRef.current;
      if (map) {
        const src = map.getSource("buses") as GeoJSONSource | undefined;
        if (src) {
          const features: GeoJSON.Feature[] = [];
          const sec = now / 1000;
          network.corridors.forEach((c, cIdx) => {
            const coords = network.osrm_geometries[c.id]?.primary?.coordinates ?? [];
            if (coords.length < 2) return;
            const res = corridorResById[c.id];
            const busCount = res ? (phaseView === "after" ? res.bus_count_after : res.bus_count_before) : c.bus_count;
            const status = res ? (phaseView === "after" ? res.status_after : res.status_before) : "healthy";
            const speed = 0.022 + (res ? res.avg_speed_kmph / 1200 : 0.015);
            for (let b = 0; b < busCount; b++) {
              const dir = b % 2 === 0 ? 1 : -1;
              const raw = (sec * speed + b / busCount + cIdx * 0.17) % 1;
              const t = dir === 1 ? raw : 1 - raw;
              features.push({
                type: "Feature",
                properties: {
                  color: STATUS_COLOR[status] ?? c.color,
                  route_id: c.id,
                },
                geometry: {
                  type: "Point",
                  coordinates: interpolateLine(coords, t),
                },
              });
            }
          });
          src.setData({ type: "FeatureCollection", features });
        }
      }
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [network, corridorResById, phaseView, mapReadyTick]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-[#1F2937] bg-[#080D14]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left floating map mode badge & Before/After switch */}
      <div className="pointer-events-auto absolute left-3 top-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-md border border-[#1F2937] bg-[#0D131D]/90 p-1 backdrop-blur">
          <button
            onClick={() => setPhaseView("before")}
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              phaseView === "before"
                ? "bg-[#EF4444]/20 text-[#FCA5A5] ring-1 ring-[#EF4444]/40"
                : "text-[#8C9BAE] hover:text-white"
            }`}
          >
            Before MILP
          </button>
          <button
            onClick={() => setPhaseView("after")}
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              phaseView === "after"
                ? "bg-[#22C55E]/20 text-[#86EFAC] ring-1 ring-[#22C55E]/40"
                : "text-[#8C9BAE] hover:text-white"
            }`}
          >
            After MILP
          </button>
        </div>

        <button
          onClick={() => setShowBypass((v) => !v)}
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur transition-colors ${
            showBypass
              ? "border-[#A78BFA]/50 bg-[#A78BFA]/15 text-[#DDD6FE]"
              : "border-[#1F2937] bg-[#0D131D]/85 text-[#8C9BAE]"
          }`}
        >
          <Layers className="h-3 w-3" />
          AI bypasses
        </button>

        <button
          onClick={() => setShowHotspots((v) => !v)}
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur transition-colors ${
            showHotspots
              ? "border-[#F43F5E]/50 bg-[#F43F5E]/15 text-[#FDA4AF]"
              : "border-[#1F2937] bg-[#0D131D]/85 text-[#8C9BAE]"
          }`}
        >
          <Sparkles className="h-3 w-3" />
          DBSCAN hotspots
        </button>
      </div>

      {/* Bottom-left compact status legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-md border border-[#1F2937] bg-[#0D131D]/90 px-3 py-2 text-[11px] backdrop-blur">
        <span className="flex items-center gap-1.5 text-[#CBD5E1]">
          <Radio className={`h-3 w-3 ${offlineMode ? "text-[#4ADE80]" : "text-[#14B8D4]"}`} />
          {offlineMode ? "Local OSM vector cache (offline-safe)" : "OpenStreetMap live + OSRM roads"}
        </span>
        <span className="h-3 w-px bg-[#1F2937]" />
        {[
          { label: "Healthy", color: "#22C55E" },
          { label: "Near cap", color: "#F59E0B" },
          { label: "Over cap", color: "#EF4444" },
          { label: "Spare", color: "#38BDF8" },
          { label: "Bypass", color: "#A78BFA" },
        ].map((item) => (
          <span key={item.label} className="flex items-center gap-1.5 text-[#8C9BAE]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
