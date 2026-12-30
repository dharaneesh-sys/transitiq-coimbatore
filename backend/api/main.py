"""TRANSITIQ 2.0 FastAPI Backend — Coimbatore Offline Edge AI Transit Optimizer."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from api.schemas import HotspotsRequest, PassengerRequest, SimulateRequest
from data.coimbatore_network import CORRIDORS, CRISIS_PRESETS, INCIDENTS, STOPS, TOTAL_FLEET
from ml.demand_forecaster import DemandForecaster
from ml.fleet_optimizer import optimize_fleet
from ml.hotspot_clustering import detect_hotspots
from ml.route_optimizer import evaluate_corridor_routes, find_commuter_routes

app = FastAPI(
    title="TRANSITIQ 2.0 — Coimbatore Edge AI API",
    version="2.0.0",
    description="Real XGBoost/LightGBM demand forecasting, TreeSHAP XAI, SciPy HiGHS MILP optimization, DBSCAN hotspots & NetworkX routing for Coimbatore TNSTC corridors.",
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


def _load_osrm_geometries() -> Dict[str, Any]:
    if OSRM_PATH.exists():
        return json.loads(OSRM_PATH.read_text())
    return {}


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "city": "Coimbatore (TNSTC)",
        "offline_ready": BASEMAP_PATH.exists() and OSRM_PATH.exists(),
        "models_loaded": forecaster.xgb_model is not None and forecaster.lgbm_model is not None,
        "dataset_rows": forecaster.metrics_payload.get("dataset_rows", 0),
        "total_fleet": TOTAL_FLEET,
        "corridor_count": len(CORRIDORS),
        "stop_count": len(STOPS),
    }


@app.get("/api/network")
def get_network() -> Dict[str, Any]:
    return {
        "city": "Coimbatore",
        "operator": "TNSTC (Coimbatore Division)",
        "center": [76.985, 11.022],
        "zoom": 11.75,
        "stops": STOPS,
        "corridors": CORRIDORS,
        "incidents": list(INCIDENTS.values()),
        "presets": CRISIS_PRESETS,
        "osrm_geometries": _load_osrm_geometries(),
        "total_fleet": TOTAL_FLEET,
    }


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
    return {
        "scenario": req.model_dump(),
        **opt,
        "route_recommendations": routes,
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
    return {"route_id": route_id, "points": curve}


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
        "options": options,
    }
