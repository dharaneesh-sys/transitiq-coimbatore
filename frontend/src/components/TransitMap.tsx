import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { GitBranch, MapPin, Pause, Play, Radio, Wifi, WifiOff } from "lucide-react";
import { I18N, type LangCode } from "../lib/i18n";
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
  lang: LangCode;
}

const GANDHIPURAM: [number, number] = [76.9674, 11.0183];

// Clear semantic route crowd colors (UI chrome stays 100% pure green glassmorphism)
const STATUS_COLOR: Record<string, string> = {
  underutilized: "#34D399",
  healthy: "#059669",
  "near-capacity": "#D97706",
  "over-capacity": "#DC2626",
};

const STATUS_LABEL: Record<string, string> = {
  underutilized: "Plenty of space",
  healthy: "Smooth",
  "near-capacity": "Busy",
  "over-capacity": "Overcrowded",
};

const SHORT_STOP_LABEL: Record<string, string> = {
  GPM: "Gandhipuram",
  RLY: "Railway Jct",
  TNH: "Town Hall (CMCH)",
  RCC: "Race Course",
  RSP: "R.S. Puram",
  LKM: "Lakshmi Mills",
  PSG: "PSG Tech",
  HPS: "Hopes",
  TDP: "Tidel Park",
  STR: "Airport / SITRA",
  KMC: "KMCH",
  CGR: "Chinniampalayam",
  NLM: "Neelambur",
  KMT: "Karumathampatti",
  AVN: "Avinashi",
  TPR: "Tiruppur",
  GNP: "Ganapathy",
  VLK: "Vilankurichi",
  PRZ: "Prozone",
  KLP: "Kalapatti",
  SRP: "Saravanampatti",
  CHZ: "CHIL SEZ",
  KRN: "Keeranatham",
  KVL: "Kovilpalayam",
  ANR: "Annur",
  PLM: "Puliampatti",
  SGM: "Sungam",
  RMP: "Ramanathapuram",
  SGN: "Singanallur",
  OND: "Ondipudur",
  SLR: "Sulur",
  KRM: "Karanampettai",
  PLD: "Palladam",
  SBC: "Saibaba Colony",
  KVP: "Kavundampalayam",
  GNN: "G.N. Mills",
  TDL: "Thudiyalur",
  PNP: "PNP",
  KRD: "Karamadai",
  MTP: "Mettupalayam",
  SMG: "Sirumugai",
  KLR: "Kallar",
  LWR: "Lawley Rd",
  VDV: "Vadavalli",
  MRD: "Marudamalai",
  TND: "Thondamuthur",
  SLV: "Selvapuram",
  TLP: "Telungupalayam",
  PRR: "Perur",
  ALN: "Alandurai",
  KRNJ: "Karunya / Siruvani",
  UKM: "Ukkadam",
  KNY: "Kuniyamuthur",
  KVD: "Kovaipudur",
  SDP: "Sundarapuram",
  PDN: "Podanur",
  ECH: "Eachanari",
  KNK: "Kinathukadavu",
  PLC: "Pollachi",
  MDK: "Madukkarai",
  WLY: "Walayar",
};

/** Generate a 50 km geodesic circle GeoJSON polygon centered on Gandhipuram. */
function makeRadiusCircleGeoJson(centerLngLat: [number, number], radiusKm: number): GeoJSON.FeatureCollection {
  const [lng, lat] = centerLngLat;
  const pts: [number, number][] = [];
  const earthR = 6371.0088;
  const latRad = (lat * Math.PI) / 180;
  const dLat = (radiusKm / earthR) * (180 / Math.PI);
  const dLng = (radiusKm / (earthR * Math.cos(latRad))) * (180 / Math.PI);
  for (let i = 0; i <= 96; i++) {
    const theta = (i / 96) * Math.PI * 2;
    pts.push([lng + dLng * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: { label: "50 km radius" }, geometry: { type: "LineString", coordinates: pts } }],
  };
}

/** Single high-contrast default bus icon (dark slate body + white rim + emerald windshield)
 *  so buses NEVER camouflage against green, mint, amber, or red route lines! */
function makeBusIconDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect x="8" y="2.5" width="16" height="27" rx="4.5" fill="#0F172A" stroke="#FFFFFF" stroke-width="2.4"/>
    <rect x="10.5" y="6" width="11" height="5.5" rx="1.6" fill="#34D399"/>
    <rect x="10.5" y="13.2" width="11" height="9.2" rx="1.2" fill="#E2E8F0" fill-opacity="0.3"/>
    <rect x="11" y="24.2" width="10" height="2.4" rx="1" fill="#FFFFFF" fill-opacity="0.9"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function registerBusIcons(map: MapLibreMap, onReady: () => void): void {
  const name = "bus-default";
  if (map.hasImage(name)) {
    onReady();
    return;
  }
  const img = new Image(32, 32);
  img.onload = () => {
    if (!map.hasImage(name)) map.addImage(name, img);
    onReady();
  };
  img.src = makeBusIconDataUrl();
}

interface LineArc {
  coords: [number, number][];
  cumDist: number[];
  totalDist: number;
}

function buildLineArc(coords: [number, number][]): LineArc {
  if (coords.length < 2) return { coords, cumDist: [0], totalDist: 0 };
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]);
    cumDist.push(total);
  }
  return { coords, cumDist, totalDist: total };
}

function interpolateArcWithBearing(
  arc: LineArc,
  t: number,
  dir: 1 | -1,
): { coord: [number, number]; bearing: number } {
  const { coords, cumDist, totalDist } = arc;
  if (coords.length === 0) return { coord: GANDHIPURAM, bearing: 0 };
  if (coords.length === 1 || totalDist <= 0) return { coord: coords[0], bearing: 0 };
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
  const p1 = coords[lo];
  const p2 = coords[hi];
  const coord: [number, number] = [p1[0] + (p2[0] - p1[0]) * frac, p1[1] + (p2[1] - p1[1]) * frac];
  const dx = (p2[0] - p1[0]) * dir;
  const dy = (p2[1] - p1[1]) * dir;
  const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
  return { coord, bearing };
}

function buildStyle(
  offlineMode: boolean,
  basemap: GeoJSON.FeatureCollection | null,
): maplibregl.StyleSpecification {
  const sources: Record<string, maplibregl.SourceSpecification> = {};
  const layers: maplibregl.LayerSpecification[] = [
    { id: "bg", type: "background", paint: { "background-color": "#EAF5EE" } },
  ];

  if (offlineMode) {
    sources["local-osm"] = {
      type: "geojson",
      data: basemap ?? { type: "FeatureCollection", features: [] },
      attribution: "&copy; OpenStreetMap contributors (saved offline)",
    };
    layers.push(
      {
        id: "offline-water",
        type: "fill",
        source: "local-osm",
        filter: ["==", ["get", "layer"], "water"],
        paint: { "fill-color": "#A7F3D0", "fill-opacity": 0.65 },
      },
      {
        id: "offline-roads-major",
        type: "line",
        source: "local-osm",
        filter: ["==", ["get", "layer"], "road"],
        paint: { "line-color": "#94BFA8", "line-width": 1.6, "line-opacity": 0.85 },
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
      paint: { "raster-opacity": 0.68, "raster-saturation": -0.4 },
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
  lang,
}: TransitMapProps) {
  const t = I18N[lang];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const stopMarkersRef = useRef<{ marker: maplibregl.Marker; regional: boolean; el: HTMLDivElement }[]>([]);
  const [phaseView, setPhaseView] = useState<"after" | "before">("after");
  const [showBypass, setShowBypass] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [mapReadyTick, setMapReadyTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const simTimeRef = useRef<number>(0);

  const corridorResById = useMemo(() => {
    const map: Record<string, CorridorResult> = {};
    for (const r of result?.corridors ?? []) map[r.route_id] = r;
    return map;
  }, [result]);

  const corridorArcs = useMemo(() => {
    const map: Record<string, LineArc> = {};
    for (const c of network.corridors) {
      map[c.id] = buildLineArc(network.osrm_geometries[c.id]?.primary?.coordinates ?? []);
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
          color: STATUS_COLOR[status] ?? "#059669",
          status_label: STATUS_LABEL[status] ?? status,
          load,
          buses,
          width: isSelected ? 7.2 : 4.2,
          opacity: selectedRouteId && !isSelected ? 0.25 : 0.9,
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
        properties: { route_id: rec.route_id, bypass_name: rec.bypass_name, time_saved: rec.time_saved_min },
        geometry: { type: "LineString", coordinates: geom },
      });
    }
    return { type: "FeatureCollection", features };
  }, [network, result, showBypass]);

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
          action: h.recommended_action,
        },
        geometry: { type: "Point", coordinates: [h.lng, h.lat] },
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
          geometry: { type: "LineString", coordinates: hotspots.proposed_feeder.coordinates },
        },
      ],
    };
  }, [hotspots, showHotspots]);

  const radiusCircleGeoJson = useMemo(() => makeRadiusCircleGeoJson(GANDHIPURAM, 50), []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const prevCenter = mapRef.current?.getCenter();
    const prevZoom = mapRef.current?.getZoom();

    for (const item of stopMarkersRef.current) item.marker.remove();
    stopMarkersRef.current = [];
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = new maplibregl.Map({
      container: el,
      style: buildStyle(offlineMode, offlineBasemap),
      center: prevCenter ? [prevCenter.lng, prevCenter.lat] : network.center,
      zoom: prevZoom ?? network.zoom,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const syncLabelVisibility = () => {
      const z = map.getZoom();
      for (const item of stopMarkersRef.current) {
        const lbl = item.el.querySelector(".cbe-stop-lbl") as HTMLElement | null;
        if (lbl) lbl.style.display = item.regional || z >= 11.4 ? "block" : "none";
      }
    };
    map.on("zoom", syncLabelVisibility);

    map.on("load", () => {
      registerBusIcons(map, () => setMapReadyTick((t) => t + 1));

      map.addSource("radius50", { type: "geojson", data: radiusCircleGeoJson });
      map.addSource("corridors", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("bypasses", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("feeder", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("hotspots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("buses", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

      // Crisp green dashed 50 km radius ring from Gandhipuram
      map.addLayer({
        id: "radius50-ring",
        type: "line",
        source: "radius50",
        paint: {
          "line-color": "#047857",
          "line-width": 2,
          "line-dasharray": [4, 4],
          "line-opacity": 0.5,
        },
      });
      map.addLayer({
        id: "corridors-casing",
        type: "line",
        source: "corridors",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#FFFFFF", "line-width": ["+", ["get", "width"], 3.4], "line-opacity": 0.94 },
      });
      map.addLayer({
        id: "corridors-line",
        type: "line",
        source: "corridors",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": ["get", "width"], "line-opacity": ["get", "opacity"] },
      });
      map.addLayer({
        id: "bypasses-casing",
        type: "line",
        source: "bypasses",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#FFFFFF", "line-width": 5.2, "line-opacity": 0.85 },
      });
      map.addLayer({
        id: "bypasses-line",
        type: "line",
        source: "bypasses",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#065F46", "line-width": 3.0, "line-dasharray": [2.2, 1.4], "line-opacity": 0.96 },
      });
      map.addLayer({
        id: "feeder-line",
        type: "line",
        source: "feeder",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#059669", "line-width": 2.2, "line-dasharray": [1.5, 1.5], "line-opacity": 0.85 },
      });
      map.addLayer({
        id: "hotspots-circle",
        type: "circle",
        source: "hotspots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "demand"], 60, 12, 220, 22],
          "circle-color": "#059669",
          "circle-opacity": 0.16,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#047857",
          "circle-stroke-opacity": 0.72,
        },
      });
      // Directional SVG bus icons
      map.addLayer({
        id: "buses-icon",
        type: "symbol",
        source: "buses",
        layout: {
          "icon-image": ["get", "icon"],
          "icon-size": ["interpolate", ["linear"], ["zoom"], 9, 0.45, 11, 0.65, 13, 0.88],
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });

      const regionalHubIds = new Set([
        "GPM", "MTP", "AVN", "TPR", "PLC", "PLD", "ANR", "PLM", "WLY", "KRNJ", "MRD", "SMG", "KLR", "SLR", "STR", "SGN", "UKM",
      ]);

      for (const s of network.stops) {
        const wrapper = document.createElement("div");
        wrapper.className = "flex flex-col items-center cursor-pointer select-none";
        const isCenter = s.id === "GPM";
        const isReg = regionalHubIds.has(s.id);
        const sz = isCenter ? 12 : isReg ? 9 : 6;
        wrapper.innerHTML = `
          <div style="width:${sz}px;height:${sz}px;border-radius:999px;background:${isCenter ? "#059669" : "#FFFFFF"};border:2.2px solid #047857;box-shadow:0 1px 4px rgba(6,78,59,0.28);"></div>
          <div class="cbe-stop-lbl" style="margin-top:2px;padding:1px 5px;border-radius:6px;background:rgba(255,255,255,0.78);backdrop-filter:blur(8px);color:#0B251B;font-size:10px;font-weight:${isReg ? "700" : "600"};white-space:nowrap;border:1px solid rgba(5,150,105,0.24);pointer-events:none;">
            ${SHORT_STOP_LABEL[s.id] ?? s.name}
          </div>
        `;
        wrapper.addEventListener("click", (ev) => {
          ev.stopPropagation();
          popupRef.current?.remove();
          popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "240px" })
            .setLngLat([s.lng, s.lat])
            .setHTML(
              `<div style="font-size:12px;">
                <div style="font-weight:700;color:#0B251B;">${s.name}</div>
                <div style="color:#3A5F4E;font-size:11px;margin-top:2px;">Zone: ${s.zone} (${s.id})</div>
                ${s.is_essential ? '<div style="color:#047857;font-size:11px;font-weight:600;margin-top:5px;">Protected essential stop</div>' : ""}
              </div>`,
            )
            .addTo(map);
        });
        const marker = new maplibregl.Marker({ element: wrapper, anchor: "top" })
          .setLngLat([s.lng, s.lat])
          .addTo(map);
        stopMarkersRef.current.push({ marker, regional: isReg, el: wrapper });
      }
      syncLabelVisibility();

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
              <div style="font-weight:700;color:#0B251B;">${feat?.properties?.name} <span style="color:#3A5F4E;font-weight:500;">(${rid})</span></div>
              <div style="color:#3A5F4E;font-size:11px;margin-top:2px;">${feat?.properties?.road}</div>
              <div style="display:flex;justify-content:space-between;margin-top:8px;padding-top:8px;border-top:1px solid rgba(5,150,105,0.2);font-size:12px;">
                <span><strong style="color:${feat?.properties?.color}">${feat?.properties?.status_label}</strong> (${feat?.properties?.load}%)</span>
                <span><strong>${feat?.properties?.buses}</strong> buses</span>
              </div>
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
              <div style="font-weight:700;color:#047857;">Area needing more buses (demo data)</div>
              <div style="font-weight:600;color:#0B251B;margin-top:2px;">${feat.properties?.name}</div>
              <div style="color:#3A5F4E;font-size:11px;margin-top:4px;">~${feat.properties?.demand} riders/hr · ${feat.properties?.dist} km to nearest stop</div>
              <div style="color:#3A5F4E;font-size:11px;margin-top:4px;">${feat.properties?.action}</div>
            </div>`,
          )
          .addTo(map);
      });

      map.on("click", "buses-icon", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "240px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-size:12px;">
              <div style="font-weight:700;color:#0B251B;">Bus ${feat.properties?.bus_label}</div>
              <div style="color:#3A5F4E;font-size:11px;margin-top:2px;">${feat.properties?.route_name} (${feat.properties?.route_id})</div>
              <div style="display:flex;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px solid rgba(5,150,105,0.2);font-size:11px;">
                <span>Speed: <strong>${feat.properties?.speed_kmph} km/h</strong></span>
                <span>Load: <strong>${feat.properties?.load}%</strong></span>
              </div>
              <div style="color:#3A5F4E;font-size:10px;margin-top:4px;">Simulated bus on real OSRM road</div>
            </div>`,
          )
          .addTo(map);
      });

      for (const lyr of ["corridors-line", "hotspots-circle", "buses-icon"]) {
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

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);

    return () => {
      ro.disconnect();
      popupRef.current?.remove();
      for (const item of stopMarkersRef.current) item.marker.remove();
      stopMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [offlineMode, offlineBasemap, network.center, network.zoom, network.stops, radiusCircleGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    (map.getSource("corridors") as GeoJSONSource | undefined)?.setData(corridorsGeoJson);
    (map.getSource("bypasses") as GeoJSONSource | undefined)?.setData(bypassGeoJson);
    (map.getSource("hotspots") as GeoJSONSource | undefined)?.setData(hotspotGeoJson);
    (map.getSource("feeder") as GeoJSONSource | undefined)?.setData(feederGeoJson);
  }, [corridorsGeoJson, bypassGeoJson, hotspotGeoJson, feederGeoJson, mapReadyTick]);

  // Smooth arc-length bus icon glide throttled to ~10 FPS with real road heading bearing
  useEffect(() => {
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
        const distanceKm = Math.max(network.osrm_geometries[c.id]?.primary?.distance_km ?? 20.0, 3.0);
        const res = corridorResById[c.id];
        const busCount = res ? (phaseView === "after" ? res.bus_count_after : res.bus_count_before) : c.bus_count;
        const status = res ? (phaseView === "after" ? res.status_after : res.status_before) : "healthy";
        const speedKmph = res ? res.avg_speed_kmph : 28;
        const load = res ? (phaseView === "after" ? res.load_factor_after : res.load_factor_before) : 60;
        const fracPerSec = speedKmph / 3600 / distanceKm;
        const iconName = "bus-default";
        for (let b = 0; b < busCount; b++) {
          const dir: 1 | -1 = b % 2 === 0 ? 1 : -1;
          const raw = (simSec * fracPerSec + b / busCount + cIdx * 0.11) % 1;
          const t = dir === 1 ? raw : 1 - raw;
          const { coord, bearing } = interpolateArcWithBearing(arc, t, dir);
          features.push({
            type: "Feature",
            properties: {
              icon: iconName,
              bearing,
              bus_label: `#${b + 1} (${dir === 1 ? "outbound" : "return"})`,
              route_id: c.id,
              route_name: c.short_name,
              speed_kmph: speedKmph,
              load,
            },
            geometry: { type: "Point", coordinates: coord },
          });
        }
      });
      src.setData({ type: "FeatureCollection", features });
    };

    drawBuses();
    if (!isPlaying) return;
    const TICK_MS = 100;
    const id = window.setInterval(() => {
      simTimeRef.current += (TICK_MS / 1000) * speedMultiplier;
      drawBuses();
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [network, corridorArcs, corridorResById, phaseView, mapReadyTick, isPlaying, speedMultiplier]);

  return (
    <div className="glass-card relative h-full w-full overflow-hidden rounded-2xl">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left frosted green glass controls */}
      <div className="pointer-events-auto absolute left-3 right-14 top-3 flex flex-wrap items-center gap-2">
        <div className="glass-panel flex items-center gap-1 rounded-xl p-1">
          <button
            onClick={() => setPhaseView("before")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              phaseView === "before" ? "bg-red-600 text-white shadow-sm" : "text-[#3A5F4E] hover:bg-white/60"
            }`}
          >
            {t.currentProblem}
          </button>
          <button
            onClick={() => setPhaseView("after")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              phaseView === "after" ? "bg-emerald-600 text-white shadow-sm" : "text-[#3A5F4E] hover:bg-white/60"
            }`}
          >
            {t.afterAiFix}
          </button>
        </div>

        <button
          onClick={() => setShowBypass((v) => !v)}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md transition-colors ${
            showBypass
              ? "border-emerald-700 bg-emerald-600 text-white"
              : "border-white/70 bg-white/60 text-[#3A5F4E]"
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          {t.fastBypasses}
        </button>

        <button
          onClick={() => setShowHotspots((v) => !v)}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md transition-colors ${
            showHotspots
              ? "border-emerald-600 bg-emerald-500/20 text-emerald-900"
              : "border-white/70 bg-white/60 text-[#3A5F4E]"
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          {t.areasMissingBuses}
        </button>

        <span className="glass-panel hidden rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 sm:inline-flex">
          {t.radius50}
        </span>
      </div>

      {/* Bus speed & refresh frosted bar */}
      <div className="glass-panel pointer-events-auto absolute bottom-14 left-3 flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-1.5 text-[11px]">
        <button
          onClick={() => setIsPlaying((v) => !v)}
          className="flex items-center gap-1 rounded-lg bg-emerald-600/15 px-2 py-1 font-semibold text-emerald-900 hover:bg-emerald-600/25"
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {isPlaying ? t.pauseBuses : t.playBuses}
        </button>

        <div className="flex items-center gap-1">
          <span className="text-[#3A5F4E]">{t.busSpeed}</span>
          {[
            { v: 1, label: "1× Real" },
            { v: 5, label: "5×" },
            { v: 10, label: "10×" },
          ].map((s) => (
            <button
              key={s.v}
              onClick={() => setSpeedMultiplier(s.v)}
              className={`rounded-md px-1.5 py-0.5 font-semibold transition-colors ${
                speedMultiplier === s.v
                  ? "bg-emerald-600 text-white"
                  : "bg-white/65 text-[#3A5F4E] hover:bg-emerald-500/10"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <span className="h-3.5 w-px bg-emerald-700/25" />

        <div className="flex items-center gap-1.5">
          <Radio className={`h-3 w-3 ${refreshIntervalSec > 0 ? "text-emerald-600" : "text-emerald-900/40"}`} />
          <span className="text-[#3A5F4E]">{t.refresh}</span>
          <select
            value={refreshIntervalSec}
            onChange={(e) => onRefreshIntervalChange(Number(e.target.value))}
            className="rounded-md border border-emerald-600/25 bg-white/75 px-1.5 py-0.5 text-[11px] font-semibold text-[#0B251B] outline-none"
          >
            <option value={0}>{t.onChange}</option>
            <option value={10}>10s</option>
            <option value={30}>30s</option>
            <option value={60}>60s</option>
          </select>
        </div>

        <button
          onClick={onSyncToNow}
          className="rounded-md border border-emerald-600/30 bg-white/65 px-2 py-0.5 font-semibold text-emerald-900 hover:bg-emerald-500/15"
        >
          {t.syncToNow}
        </button>
      </div>

      {/* Bottom-left frosted legend */}
      <div className="glass-panel pointer-events-auto absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-xl px-3 py-1.5 text-[11px] font-medium text-[#3A5F4E]">
        <span className="flex items-center gap-1.5 text-[#0B251B]">
          {offlineMode ? <WifiOff className="h-3.5 w-3.5 text-emerald-700" /> : <Wifi className="h-3.5 w-3.5 text-emerald-600" />}
          {offlineMode ? t.savedOffline : t.liveOsm}
        </span>
        <span className="h-3.5 w-px bg-emerald-700/25" />
        {[
          { label: t.smooth, color: "#059669" },
          { label: t.spare, color: "#34D399" },
          { label: t.busy, color: "#D97706" },
          { label: t.overcrowded, color: "#DC2626" },
          { label: t.ring50, color: "#047857" },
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
