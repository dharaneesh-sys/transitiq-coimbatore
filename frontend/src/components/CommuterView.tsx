import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import { AlertCircle, ArrowLeftRight, CheckCircle2, Clock, Info, MapPin, Navigation, Users } from "lucide-react";
import { api } from "../lib/api";
import { I18N, type LangCode } from "../lib/i18n";
import type { CommuterOption, NetworkPayload, ScenarioInput, StopDef } from "../types/api";

interface CommuterViewProps {
  network: NetworkPayload;
  scenario: ScenarioInput;
  offlineMode: boolean;
  offlineBasemap: GeoJSON.FeatureCollection | null;
  lang: LangCode;
}

const QUICK_TRIPS = [
  { label: "Gandhipuram to Mettupalayam", from: "GPM", to: "MTP" },
  { label: "Gandhipuram to Avinashi", from: "GPM", to: "AVN" },
  { label: "Gandhipuram to Marudamalai", from: "GPM", to: "MRD" },
  { label: "Gandhipuram to Pollachi", from: "GPM", to: "PLC" },
];

function shortStopName(name: string): string {
  return name
    .replace(" Central Bus Stand", "")
    .replace(" Bus Stand", "")
    .replace(" / CMCH Hospital", " (CMCH)")
    .replace(" Junction", " Jct")
    .split("/")[0]
    .trim();
}

function crowdingClass(label: string) {
  if (label === "Seats available") return "bg-[#ECFDF5] text-[#047857]";
  if (label === "Standing room") return "bg-[#FFFBEB] text-[#B45309]";
  return "bg-[#FEF2F2] text-[#B91C1C]";
}

function buildPassengerStyle(
  offlineMode: boolean,
  basemap: GeoJSON.FeatureCollection | null,
): maplibregl.StyleSpecification {
  if (offlineMode) {
    return {
      version: 8,
      sources: {
        "local-osm": { type: "geojson", data: basemap ?? { type: "FeatureCollection", features: [] } },
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "#EEF2F6" } },
        { id: "water", type: "fill", source: "local-osm", filter: ["==", ["get", "layer"], "water"], paint: { "fill-color": "#BAE6FD" } },
        { id: "roads-sec", type: "line", source: "local-osm", filter: ["all", ["==", ["get", "layer"], "road"], ["==", ["get", "highway"], "secondary"]], paint: { "line-color": "#CBD5E1", "line-width": 1.2 } },
        { id: "roads-maj", type: "line", source: "local-osm", filter: ["all", ["==", ["get", "layer"], "road"], ["!=", ["get", "highway"], "secondary"]], paint: { "line-color": "#94A3B8", "line-width": 2.0 } },
      ],
    };
  }
  return {
    version: 8,
    sources: {
      osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "&copy; OpenStreetMap contributors" },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#EEF2F6" } },
      { id: "osm-layer", type: "raster", source: "osm", paint: { "raster-opacity": 0.8, "raster-saturation": -0.25 } },
    ],
  };
}

export function CommuterView({ network, scenario, offlineMode, offlineBasemap, lang }: CommuterViewProps) {
  const t = I18N[lang];
  const [originId, setOriginId] = useState("GPM");
  const [destinationId, setDestinationId] = useState("TDP");
  const [options, setOptions] = useState<CommuterOption[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [disclaimer, setDisclaimer] = useState(
    "Waiting times, ride times, and crowding levels are planning estimates for this Coimbatore-inspired network, not live GPS bus arrivals.",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [mapTick, setMapTick] = useState(0);

  const stopById = useMemo(() => {
    const m: Record<string, StopDef> = {};
    for (const s of network.stops) m[s.id] = s;
    return m;
  }, [network.stops]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .recommendCommuter({ ...scenario, origin_id: originId, destination_id: destinationId })
      .then((res) => {
        if (!active) return;
        setOptions(res.options);
        setSelectedIdx(0);
        if (res.disclaimer) setDisclaimer(res.disclaimer);
      })
      .catch((err) => {
        if (!active) return;
        setOptions([]);
        setError(err instanceof Error ? err.message : "Could not load bus options.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [originId, destinationId, scenario]);

  const selectedOption = options[selectedIdx] ?? options[0] ?? null;

  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    for (const mk of markersRef.current) mk.remove();
    markersRef.current = [];
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = new maplibregl.Map({
      container: el,
      style: buildPassengerStyle(offlineMode, offlineBasemap),
      center: network.center,
      zoom: 11.5,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      map.addSource("legs", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "legs-casing", type: "line", source: "legs", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#FFFFFF", "line-width": 10, "line-opacity": 0.96 } });
      map.addLayer({ id: "legs-line-primary", type: "line", source: "legs", filter: ["==", ["get", "legIdx"], 0], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#059669", "line-width": 5.5, "line-opacity": 0.96 } });
      map.addLayer({ id: "legs-line-transfer", type: "line", source: "legs", filter: [">", ["get", "legIdx"], 0], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#065F46", "line-width": 5.5, "line-dasharray": [2.2, 1.4], "line-opacity": 0.96 } });
      mapRef.current = map;
      setMapTick((t) => t + 1);
    });
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      for (const mk of markersRef.current) mk.remove();
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [offlineMode, offlineBasemap, network.center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("legs") as GeoJSONSource | undefined;
    if (!src) return;
    for (const mk of markersRef.current) mk.remove();
    markersRef.current = [];

    if (!selectedOption) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    src.setData({
      type: "FeatureCollection",
      features: selectedOption.legs.map((leg, idx) => ({
        type: "Feature",
        properties: { legIdx: idx, color: idx === 0 ? "#059669" : "#065F46" },
        geometry: { type: "LineString", coordinates: leg.geometry },
      })),
    });

    const bounds = new maplibregl.LngLatBounds();
    for (const leg of selectedOption.legs) for (const pt of leg.geometry) bounds.extend(pt);

    const seq = selectedOption.stop_ids_sequence ?? [];
    seq.forEach((sid, idx) => {
      const s = stopById[sid];
      if (!s) return;
      bounds.extend([s.lng, s.lat]);
      const isStart = idx === 0;
      const isEnd = idx === seq.length - 1;
      const isTransfer = sid === selectedOption.transfer_stop_id;
      const el = document.createElement("div");
      const label = shortStopName(s.name);
      if (isStart || isEnd || isTransfer) {
        const bg = isStart ? "#059669" : isEnd ? "#047857" : "#065F46";
        const tag = isStart ? t.startTag : isEnd ? t.endTag : t.changeTag;
        el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;"><div style="padding:3px 8px;border-radius:999px;background:${bg};color:#fff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 3px 10px rgba(6,78,59,0.28);border:1.5px solid rgba(255,255,255,0.9);">${tag}: ${label}</div><div style="width:12px;height:12px;margin-top:3px;border-radius:999px;background:${bg};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.25);"></div></div>`;
      } else {
        el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;"><div style="padding:1px 5px;border-radius:5px;background:rgba(255,255,255,0.88);backdrop-filter:blur(6px);color:#0B251B;font-size:9.5px;font-weight:600;white-space:nowrap;border:1px solid rgba(5,150,105,0.28);margin-bottom:2px;">${label}</div><div style="width:8px;height:8px;border-radius:999px;background:#fff;border:2.2px solid #059669;box-shadow:0 1px 3px rgba(0,0,0,0.18);"></div></div>`;
      }
      markersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([s.lng, s.lat])
          .addTo(map),
      );
    });
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: { top: 72, bottom: 52, left: 115, right: 120 }, maxZoom: 13.4, duration: 420 });
    }
  }, [selectedOption, stopById, mapTick]);

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 lg:flex-row lg:overflow-hidden lg:p-5">
      {/* Left journey search & options */}
      <div className="w-full shrink-0 space-y-4 lg:h-full lg:w-[460px] lg:overflow-y-auto lg:pr-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0B251B]">
            {t.findTitle}
          </h1>
          <p className="mt-0.5 text-sm text-[#3A5F4E]">
            {t.findSubtitle}
          </p>
        </div>

        <div className="glass-card rounded-xl p-4">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0B251B]">{t.startingStop}</label>
              <select
                value={originId}
                onChange={(e) => setOriginId(e.target.value)}
                className="w-full rounded-lg border border-emerald-600/25 bg-white/80 px-3 py-2 text-sm text-[#0B251B] outline-none focus:border-emerald-600"
              >
                {network.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.zone})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-center">
              <button
                onClick={() => {
                  setOriginId(destinationId);
                  setDestinationId(originId);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-600/25 bg-white/70 px-3 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-500/15"
              >
                <ArrowLeftRight className="h-3 w-3" /> {t.swapStops}
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0B251B]">{t.goingTo}</label>
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="w-full rounded-lg border border-emerald-600/25 bg-white/80 px-3 py-2 text-sm text-[#0B251B] outline-none focus:border-emerald-600"
              >
                {network.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.zone})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {QUICK_TRIPS.map((qt) => (
              <button
                key={qt.label}
                onClick={() => {
                  setOriginId(qt.from);
                  setDestinationId(qt.to);
                }}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:border-[#0E7490] hover:bg-[#ECFEFF] hover:text-[#0E7490]"
              >
                {qt.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="glass-card rounded-xl p-6 text-center text-sm text-[#3A5F4E]">
            {t.checkingRoutes}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700">{error}</div>
        ) : options.length === 0 ? (
          <div className="glass-card rounded-xl p-6 text-center text-sm text-[#3A5F4E]">
            {t.chooseDifferent}
          </div>
        ) : (
          <div className="space-y-3">
            {options.map((opt, idx) => (
              <div
                key={opt.route_label}
                onClick={() => setSelectedIdx(idx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setSelectedIdx(idx);
                }}
                className={`glass-card cursor-pointer rounded-xl p-4 transition-all ${
                  idx === selectedIdx ? "ring-2 ring-emerald-600" : "hover:ring-1 hover:ring-emerald-400"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {opt.recommended && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                          <CheckCircle2 className="h-3 w-3" /> {t.bestChoice}
                        </span>
                      )}
                      <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                        {opt.type === "Direct" ? t.directBus : t.oneChange}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${crowdingClass(opt.crowding_label)}`}>
                        {opt.crowding_label === "Seats available"
                          ? t.seatsAvailable
                          : opt.crowding_label === "Standing room"
                            ? t.standingRoom
                            : t.veryCrowded}
                      </span>
                    </div>
                    <div className="font-display mt-1.5 text-sm font-bold text-[#0B251B]">{opt.route_label}</div>
                    <p className="mt-0.5 text-xs text-[#3A5F4E]">{opt.reason}</p>
                  </div>
                  <div className="font-mono-num shrink-0 text-right">
                    <div className="text-xl font-bold text-[#0B251B]">{Math.round(opt.total_journey_min)} min</div>
                    <div className="text-[10px] text-[#3A5F4E]">{opt.distance_km} km</div>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-3 border-t border-emerald-600/15 pt-2.5 text-xs text-[#0B251B]">
                  <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-emerald-600" />{t.wait} <strong>{opt.wait_min}m</strong></span>
                  <span className="flex items-center gap-1"><Navigation className="h-3.5 w-3.5 text-emerald-600" />{t.ride} <strong>{opt.travel_min}m</strong></span>
                  <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-emerald-700" />{t.every} <strong>{opt.headway_min}m</strong></span>
                </div>

                {opt.service_advisory && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-950">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    {opt.service_advisory}
                  </div>
                )}

                <div className="mt-2.5 space-y-1 rounded-lg bg-white/60 p-2.5 text-[11px] text-[#3A5F4E]">
                  {opt.legs.map((leg, lIdx) => (
                    <div key={`${leg.route_id}-${lIdx}`}>
                      {lIdx > 0 && (
                        <div className="my-1 flex items-center gap-1 font-semibold text-emerald-800">
                          <MapPin className="h-3 w-3" /> {t.changeAt} {shortStopName(leg.board_stop_name)} ({t.walkNote})
                        </div>
                      )}
                      <div>
                        <strong className="text-[#0B251B]">{leg.route_id}</strong> ({shortStopName(leg.board_stop_name)} → {shortStopName(leg.alight_stop_name)}, {leg.stop_count} {leg.stop_count === 1 ? t.stopSingular : t.stopPlural}, {leg.ride_min} min)
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="glass-card flex items-start gap-2 rounded-xl p-3 text-[11px] text-[#3A5F4E]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <p>{lang === "en" ? disclaimer : t.disclaimerNote}</p>
        </div>
      </div>

      {/* Right simple route map */}
      <div className="mt-4 h-[360px] w-full shrink-0 overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#EEF2F6] shadow-xs lg:mt-0 lg:h-full lg:flex-1">
        <div ref={mapElRef} className="h-full w-full" />
      </div>
    </div>
  );
}
