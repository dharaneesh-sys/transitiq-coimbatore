"""TRANSITIQ 2.0 FastAPI Backend — Smart Public Transportation Control & Passenger Information API."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from api.live_feeds import get_live_conditions
from api.schemas import HotspotsRequest, PassengerRequest, SimulateRequest
from data.coimbatore_network import CORRIDORS, CRISIS_PRESETS, INCIDENTS, STOPS, TOTAL_FLEET
from ml.demand_forecaster import DemandForecaster
from ml.fleet_optimizer import optimize_fleet
from ml.hotspot_clustering import detect_hotspots
from ml.route_optimizer import evaluate_corridor_routes, find_commuter_routes

app = FastAPI(
    title="TRANSITIQ 2.0 — Intelligent Mobility Network API",
    version="2.1.0",
    description=(
        "Public transportation network management and passenger journey-planning API on a Coimbatore-inspired "
        "bus network. Combines synthetic demand telemetry, XGBoost+LightGBM forecasting with exact ensemble "
        "TreeSHAP, SciPy HiGHS MILP fleet optimization, Monte Carlo headway simulation, haversine DBSCAN "
        "hotspot analysis, and NetworkX corridor routing."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

forecaster = DemandForecaster()
OSRM_PATH = BACKEND_ROOT / "data" / "osrm_geometries.json"
BASEMAP_PATH = BACKEND_ROOT / "data" / "coimbatore_offline_basemap.geojson"

DATA_PROVENANCE: Dict[str, Any] = {
    "simulation_mode": True,
    "summary_badge": "Simulation Mode · Real OSM Geography + Synthetic Telemetry",
    "layers": [
        {
            "category": "Geographic reference",
            "status": "Real open data",
            "detail": "50 km radius Coimbatore OpenStreetMap highways & lakes plus OSRM road-snapped geometries for all 19 corridors.",
        },
        {
            "category": "Network configuration",
            "status": "Curated model",
            "detail": f"Full Coimbatore-inspired {len(CORRIDORS)}-corridor, {len(STOPS)}-stop, {TOTAL_FLEET}-bus network configuration (not an official TNSTC schedule feed).",
        },
        {
            "category": "Live weather & traffic",
            "status": "Live API feeds",
            "detail": "Live Coimbatore weather via Open-Meteo (keyless). Live road speeds via TomTom Traffic Flow API when TOMTOM_API_KEY is configured (never mocked).",
        },
        {
            "category": "Passenger & traffic telemetry",
            "status": "Synthetic dataset",
            "detail": "Deterministic 90-day hourly ridership & speed corpus (12,960 rows) plus scenario parameters.",
        },
        {
            "category": "Vehicle markers",
            "status": "Simulated positions",
            "detail": "Animated along OSRM road geometries at scenario speeds — not live GPS AVL transponders.",
        },
        {
            "category": "Forecasts & optimization",
            "status": "Live computation",
            "detail": "Real XGBoost+LightGBM inference, exact ensemble TreeSHAP, HiGHS MILP allocation, and Monte Carlo headway simulation.",
        },
        {
            "category": "Environmental & financial figures",
            "status": "Modelled estimates",
            "detail": "Calculated from overload & wait-time deltas using disclosed planning assumptions — not measured savings.",
        },
    ],
}


def _load_osrm_geometries() -> Dict[str, Any]:
    if OSRM_PATH.exists():
        return json.loads(OSRM_PATH.read_text())
    return {}


def _build_action_queue(
    req: SimulateRequest,
    opt: Dict[str, Any],
    routes: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Derive structured operational recommendations directly from live backend results."""
    actions: List[Dict[str, Any]] = []
    solver = opt["solver"]
    val = solver["validation"]
    inc_info = INCIDENTS.get(req.incident, INCIDENTS["none"])

    # 1. Overcrowding & fleet transfer recommendations
    for tr in opt["bus_transfers"]:
        actions.append({
            "id": f"transfer-{tr['from_route_id']}-{tr['to_route_id']}",
            "severity": "critical" if tr["receiver_load_before_pct"] > 110 else "high",
            "category": "Fleet Reallocation",
            "title": f"Reallocate {tr['buses']} bus{'es' if tr['buses'] > 1 else ''} from {tr['from_route_id']} to {tr['to_route_id']}",
            "detected": f"{tr['to_route_name']} ({tr['to_route_id']}) projected at {tr['receiver_load_before_pct']:.0f}% capacity.",
            "data_trigger": f"Ensemble demand forecast under {req.traffic_level} traffic, {req.rain_mm:.0f} mm/hr rain, +{req.surge_pct:.0f}% surge.",
            "suggested_action": f"Shift {tr['buses']} bus{'es' if tr['buses'] > 1 else ''} from {tr['from_route_name']} ({tr['from_route_id']}).",
            "expected_impact": (
                f"Reduces {tr['to_route_id']} load from {tr['receiver_load_before_pct']:.0f}% to {tr['receiver_load_after_pct']:.0f}%; "
                f"donor stays at {tr['donor_load_after_pct']:.0f}%."
            ),
            "constraints_satisfied": bool(tr["equity_protected"] and val["fleet_conserved"]),
        })

    # 2. Residual overcrowding alert when total fleet is saturated
    for c in opt["corridors"]:
        if c["load_factor_after"] > 100.0:
            actions.append({
                "id": f"overload-{c['route_id']}",
                "severity": "critical",
                "category": "Capacity Alert",
                "title": f"{c['route_id']} remains at {c['load_factor_after']:.0f}% after optimal reallocation",
                "detected": f"{c['excess_after']} passengers exceed seated+standing capacity ({c['capacity_after']} pax/hr).",
                "data_trigger": f"Forecast demand of {c['predicted_demand']} pax/hr with {TOTAL_FLEET}-bus network ceiling and donor safety cap (90%).",
                "suggested_action": "Deploy standby depot reserve or short-turn trips on peak segment.",
                "expected_impact": f"Each reserve bus adds {int(c['capacity_after'] / max(c['bus_count_after'], 1))} pax/hr capacity.",
                "constraints_satisfied": bool(val["all_constraints_ok"]),
            })

    # 3. High-traffic incident & bypass recommendations
    for rec in routes:
        if rec["recommend_bypass"]:
            actions.append({
                "id": f"bypass-{rec['route_id']}",
                "severity": "high" if rec["incident_delay_min"] > 0 else "medium",
                "category": "Corridor Routing",
                "title": f"Activate {rec['bypass_name']} on {rec['route_id']}",
                "detected": (
                    f"Standard {rec['road_name']} alignment takes {rec['primary_time_min']} min"
                    + (f" (+{rec['incident_delay_min']} min from {inc_info['label']})." if rec["incident_delay_min"] > 0 else ".")
                ),
                "data_trigger": f"NetworkX corridor cost evaluation under {req.traffic_level} traffic ({inc_info['label']}).",
                "suggested_action": f"Divert {rec['route_id']} trips onto {rec['bypass_name']}.",
                "expected_impact": f"Saves {rec['time_saved_min']} min per trip while preserving all {len(rec['required_essential_stops'])} essential stops.",
                "constraints_satisfied": bool(rec["essential_stops_preserved"]),
            })

    # 4. Headway holding control for high bunching corridors (only recommend when holding improves stability)
    for hw in opt["bunching_controls"]:
        improves = hw["bunching_pct_after"] < hw["bunching_pct_before"] or hw["wait_time_saved_min"] > 0
        if hw["bunching_pct_before"] >= 18.0 and hw["recommended_hold_sec"] >= 10 and improves:
            actions.append({
                "id": f"holding-{hw['route_id']}",
                "severity": "medium",
                "category": "Schedule Stability",
                "title": f"Apply {hw['recommended_hold_sec']}s threshold holding at {hw['timing_hub_name']} ({hw['route_id']})",
                "detected": f"Simulated bunching share is {hw['bunching_pct_before']}% (headway CV {hw['headway_cv_before']}).",
                "data_trigger": f"16-replication Monte Carlo peak simulation with travel-time CV {hw['travel_time_cv']}.",
                "suggested_action": f"Hold early departures at {hw['timing_hub_name']} up to {hw['max_hold_sec']}s max.",
                "expected_impact": (
                    f"Bunching {hw['bunching_pct_before']}% → {hw['bunching_pct_after']}%; "
                    f"expected wait {hw['wait_before_min']}m → {hw['wait_after_min']}m."
                ),
                "constraints_satisfied": True,
            })

    # 5. Service-equity warning if user disabled equity guard or solver relaxed bounds
    if not req.equity_guard or solver["constraints_relaxed"]:
        actions.append({
            "id": "equity-warning",
            "severity": "warning",
            "category": "Service Equity",
            "title": (
                "Minimum-service equity safeguard is disabled"
                if not req.equity_guard
                else "Donor-safety threshold relaxed under extreme demand"
            ),
            "detected": (
                "Essential hospital and outer-ward corridors may drop to 1 bus/hr."
                if not req.equity_guard
                else (solver["relaxation_note"] or "Donor load exceeded 90% threshold.")
            ),
            "data_trigger": f"Equity guard = {req.equity_guard}, equity weight = {req.equity_weight:.2f}, solver status = {solver['status']}.",
            "suggested_action": "Re-enable Equity Safeguard to protect CMCH Hospital, Sundarapuram, and Thudiyalur service floors.",
            "expected_impact": "Guarantees baseline accessibility across lower-density civic corridors.",
            "constraints_satisfied": bool(val["all_constraints_ok"]),
        })

    return actions


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "city": "Coimbatore (curated TNSTC-inspired network)",
        "simulation_mode": True,
        "offline_ready": BASEMAP_PATH.exists() and OSRM_PATH.exists(),
        "models_loaded": forecaster.xgb_model is not None and forecaster.lgbm_model is not None,
        "dataset_rows": forecaster.metrics_payload.get("dataset_rows", 0),
        "dataset_kind": "synthetic",
        "total_fleet": TOTAL_FLEET,
        "corridor_count": len(CORRIDORS),
        "stop_count": len(STOPS),
    }


@app.get("/api/network")
def get_network() -> Dict[str, Any]:
    return {
        "city": "Coimbatore (50 km radius)",
        "network_label": f"50 km radius Coimbatore regional bus network ({len(CORRIDORS)} routes, {len(STOPS)} stops, {TOTAL_FLEET} buses)",
        "center": [76.9674, 11.0183],
        "zoom": 9.8,
        "stops": STOPS,
        "corridors": CORRIDORS,
        "incidents": list(INCIDENTS.values()),
        "presets": CRISIS_PRESETS,
        "osrm_geometries": _load_osrm_geometries(),
        "total_fleet": TOTAL_FLEET,
        "provenance": DATA_PROVENANCE,
    }


@app.get("/api/live/conditions")
def live_conditions(force: bool = Query(default=False)) -> Dict[str, Any]:
    return get_live_conditions(force=force)


@app.get("/api/map/offline-basemap")
def get_offline_basemap() -> JSONResponse:
    if BASEMAP_PATH.exists():
        return JSONResponse(content=json.loads(BASEMAP_PATH.read_text()))
    return JSONResponse(content={"type": "FeatureCollection", "features": []})


@app.post("/api/simulate")
def simulate(req: SimulateRequest) -> Dict[str, Any]:
    predictions = forecaster.predict_scenario(
        hour=req.hour,
        day_of_week=req.day_of_week,
        rain_mm=req.rain_mm,
        traffic_level=req.traffic_level,
        surge_route_id=req.surge_route_id,
        surge_pct=req.surge_pct,
    )
    opt = optimize_fleet(
        predictions=predictions,
        equity_weight=req.equity_weight,
        equity_guard=req.equity_guard,
        traffic_level=req.traffic_level,
    )
    routes = evaluate_corridor_routes(
        traffic_level=req.traffic_level,
        incident=req.incident,
    )
    actions = _build_action_queue(req, opt, routes)
    return {
        "scenario": req.model_dump(),
        "provenance": DATA_PROVENANCE,
        **opt,
        "route_recommendations": routes,
        "action_queue": actions,
    }


@app.get("/api/forecast/24h")
def forecast_24h(
    route_id: str = Query(default="CBE-S11"),
    day_of_week: int = Query(default=3, ge=0, le=6),
    rain_mm: float = Query(default=12.0, ge=0.0, le=60.0),
    traffic_level: str = Query(default="moderate"),
    surge_pct: float = Query(default=0.0, ge=0.0, le=80.0),
) -> Dict[str, Any]:
    curve = forecaster.predict_24h_curve(
        route_id=route_id,
        day_of_week=day_of_week,
        rain_mm=rain_mm,
        traffic_level=traffic_level,
        surge_pct=surge_pct,
    )
    return {
        "route_id": route_id,
        "dataset_kind": "synthetic",
        "interval_method": forecaster.metrics_payload.get("interval", {}).get("method", ""),
        "points": curve,
    }


@app.get("/api/ml/metrics")
def ml_metrics() -> Dict[str, Any]:
    return forecaster.metrics_payload


@app.post("/api/ml/retrain")
def ml_retrain() -> Dict[str, Any]:
    metrics = forecaster.train()
    return {"status": "retrained", "metrics": metrics}


@app.post("/api/ml/hotspots")
def ml_hotspots(req: HotspotsRequest) -> Dict[str, Any]:
    return detect_hotspots(hour=req.hour, rain_mm=req.rain_mm, surge_pct=req.surge_pct)


@app.post("/api/passenger/recommend")
def passenger_recommend(req: PassengerRequest) -> Dict[str, Any]:
    predictions = forecaster.predict_scenario(
        hour=req.hour,
        day_of_week=req.day_of_week,
        rain_mm=req.rain_mm,
        traffic_level=req.traffic_level,
        surge_route_id=req.surge_route_id,
        surge_pct=req.surge_pct,
    )
    opt = optimize_fleet(
        predictions=predictions,
        equity_weight=req.equity_weight,
        equity_guard=req.equity_guard,
        traffic_level=req.traffic_level,
    )
    options = find_commuter_routes(
        origin_id=req.origin_id,
        destination_id=req.destination_id,
        corridor_results=opt["corridors"],
        traffic_level=req.traffic_level,
        incident=req.incident,
    )
    return {
        "origin_id": req.origin_id,
        "destination_id": req.destination_id,
        "disclaimer": (
            "Arrival, waiting-time, and crowding figures are scenario-based planning estimates on a "
            "Coimbatore-inspired bus network, not live GPS arrivals or ticketed occupancy."
        ),
        "options": options,
    }
