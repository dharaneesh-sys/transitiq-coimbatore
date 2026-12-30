"""Automated pytest verification for TRANSITIQ 2.0 ML & Operations Research engines."""

from __future__ import annotations

import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from data.coimbatore_network import CORRIDORS, TOTAL_FLEET
from ml.demand_forecaster import DemandForecaster
from ml.fleet_optimizer import optimize_fleet
from ml.hotspot_clustering import detect_hotspots
from ml.route_optimizer import evaluate_corridor_routes, find_commuter_routes


def test_ml_accuracy_beats_baseline() -> None:
    fc = DemandForecaster()
    models = {m["name"]: m for m in fc.metrics_payload["models"]}
    ens = models["XGBoost + LightGBM Ensemble"]
    ridge = models["Ridge Regression"]
    assert ens["r2"] > 0.90, f"Expected Ensemble R2 > 0.90, got {ens['r2']}"
    assert ens["rmse"] < ridge["rmse"], "Ensemble RMSE should beat linear Ridge baseline"
    assert len(fc.metrics_payload["feature_importance"]) > 5


def test_treeshap_attributions_present() -> None:
    fc = DemandForecaster()
    preds = fc.predict_scenario(hour=18, day_of_week=3, rain_mm=28.0, traffic_level="heavy", surge_route_id="CBE-S11", surge_pct=45.0)
    assert len(preds) == len(CORRIDORS)
    for p in preds:
        assert p["predicted_demand"] > 0
        drivers_sum = sum(d["impact"] for d in p["shap"]["drivers"])
        reconstructed = p["shap"]["base_value"] + drivers_sum
        assert abs(reconstructed - p["shap"]["prediction"]) < 1.5


def test_milp_conservation_equity_and_optimality() -> None:
    fc = DemandForecaster()
    preds = fc.predict_scenario(hour=18, day_of_week=3, rain_mm=28.0, traffic_level="heavy", surge_route_id="CBE-S11", surge_pct=45.0)
    opt = optimize_fleet(preds, equity_weight=0.65, equity_guard=True, traffic_level="heavy")
    solver = opt["solver"]
    assert solver["status"] == "OPTIMAL"
    assert solver["fleet_conserved"] is True
    assert solver["total_fleet_after"] == TOTAL_FLEET
    assert solver["milp_beats_or_matches_greedy"] is True
    for r in opt["corridors"]:
        assert r["bus_count_after"] >= r["min_bus_count"], f"Equity floor violated on {r['route_id']}"


def test_networkx_bypass_responds_to_incident() -> None:
    calm = evaluate_corridor_routes(traffic_level="low", incident="none")
    choked = evaluate_corridor_routes(traffic_level="heavy", incident="ganapathy_choke")
    s11_calm = next(r for r in calm if r["route_id"] == "CBE-S11")
    s11_choked = next(r for r in choked if r["route_id"] == "CBE-S11")
    assert s11_choked["primary_time_min"] > s11_calm["primary_time_min"]
    assert s11_choked["recommend_bypass"] is True
    assert s11_choked["essential_stops_preserved"] is True


def test_dbscan_hotspots_and_commuter_routes() -> None:
    hs = detect_hotspots(hour=18, rain_mm=20.0, surge_pct=40.0)
    assert hs["cluster_count"] >= 3
    assert hs["total_pings"] > hs["noise_pings"]

    fc = DemandForecaster()
    preds = fc.predict_scenario(hour=18, day_of_week=3, rain_mm=12.0, traffic_level="heavy", surge_route_id="CBE-S11", surge_pct=35.0)
    opt = optimize_fleet(preds, equity_weight=0.65, equity_guard=True, traffic_level="heavy")
    comm = find_commuter_routes("GPM", "CHZ", opt["corridors"], "heavy", "ganapathy_choke")
    assert len(comm) >= 1
    assert comm[0]["recommended"] is True
