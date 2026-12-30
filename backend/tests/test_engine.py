"""Comprehensive pytest verification for TRANSITIQ 2.0 ML, OR, Headway, Routing, Hotspot & API layers."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from api.main import app
from data.coimbatore_network import CORRIDORS, CRISIS_PRESETS, TOTAL_FLEET
from ml.demand_forecaster import DemandForecaster
from ml.fleet_optimizer import DONOR_SAFE_LOAD, optimize_fleet, simulate_headways
from ml.hotspot_clustering import detect_hotspots
from ml.route_optimizer import evaluate_corridor_routes, find_commuter_routes

client = TestClient(app)


def test_ml_evaluation_and_training_inference_consistency() -> None:
    fc = DemandForecaster()
    assert fc.metrics_payload["dataset_kind"] == "synthetic"
    assert "not evidence of real-world" in fc.metrics_payload["evaluation_context"]

    models = {m["name"]: m for m in fc.metrics_payload["models"]}
    ens = models["XGBoost + LightGBM ensemble"]
    ridge = models["Ridge regression"]
    assert ens["r2"] > 0.90
    assert ens["rmse"] < ridge["rmse"]

    # Verify inference lag features come from realized synthetic history (positive, finite, consistent)
    row = fc.build_feature_row(0, hour=18, day_of_week=3, rain_mm=10.0, traffic_level="heavy", event_intensity=0.5)
    assert row["lag_1h_demand"] > 0
    assert row["lag_24h_demand"] > 0
    assert row["lag_168h_demand"] > 0
    assert abs(row["rolling_3h_mean"] - row["lag_1h_demand"]) < 180.0

    # Verify split-conformal 90% intervals bracket predictions properly
    curve = fc.predict_24h_curve("CBE-S11", day_of_week=3, rain_mm=12.0, traffic_level="heavy", surge_pct=45.0)
    assert len(curve) == 24
    for pt in curve:
        assert pt["lower_90"] <= pt["predicted"] <= pt["upper_90"]
        assert pt["band"] == pt["upper_90"] - pt["lower_90"]


def test_exact_ensemble_treeshap_and_post_model_accounting() -> None:
    fc = DemandForecaster()
    # Test both in-range surge (40%) and beyond-training-range surge (75%)
    for surge in (0.0, 40.0, 75.0):
        preds = fc.predict_scenario(
            hour=18, day_of_week=3, rain_mm=25.0, traffic_level="heavy", surge_route_id="CBE-S11", surge_pct=surge
        )
        assert len(preds) == len(CORRIDORS)
        for p in preds:
            shap = p["shap"]
            assert "Weighted ensemble" in shap["explained_model"]
            model_sum = sum(d["impact"] for d in shap["drivers"] if d["kind"] == "model")
            total_sum = sum(d["impact"] for d in shap["drivers"])
            assert abs((shap["base_value"] + model_sum) - shap["model_output"]) < 0.6
            assert abs((shap["base_value"] + total_sum) - shap["prediction"]) < 0.6


def test_milp_presets_traffic_equity_and_donor_safety() -> None:
    fc = DemandForecaster()
    # Test all 4 crisis presets
    for preset in CRISIS_PRESETS:
        preds = fc.predict_scenario(
            hour=preset["hour"],
            day_of_week=preset["day_of_week"],
            rain_mm=preset["rain_mm"],
            traffic_level=preset["traffic_level"],
            surge_route_id=preset["surge_route_id"],
            surge_pct=preset["surge_pct"],
        )
        opt = optimize_fleet(
            preds,
            equity_weight=preset["equity_weight"],
            equity_guard=preset["equity_guard"],
            traffic_level=preset["traffic_level"],
        )
        sv = opt["solver"]
        assert sv["fleet_conserved"] is True
        assert sv["total_fleet_after"] == TOTAL_FLEET
        assert sv["validation"]["min_service_ok"] is True
        assert sv["validation"]["donor_safety_ok"] is True
        if not sv["constraints_relaxed"]:
            assert sv["status"] == "OPTIMAL"

    # Test low / moderate / heavy traffic and equity ON vs OFF + extreme surge (80%)
    for traffic in ("low", "moderate", "heavy"):
        for eq_guard in (True, False):
            preds = fc.predict_scenario(
                hour=18, day_of_week=3, rain_mm=35.0, traffic_level=traffic, surge_route_id="CBE-95", surge_pct=80.0
            )
            opt = optimize_fleet(preds, equity_weight=0.7, equity_guard=eq_guard, traffic_level=traffic)
            sv = opt["solver"]
            assert sv["total_fleet_after"] == TOTAL_FLEET
            for r in opt["corridors"]:
                expected_min = next(c["min_bus_count"] for c in CORRIDORS if c["id"] == r["route_id"]) if eq_guard else 1
                assert r["bus_count_after"] >= expected_min
                # Overloaded corridors must never donate buses when donor_safety_ok is True
                if sv["validation"]["donor_safety_ok"] and r["bus_count_after"] < r["bus_count_before"]:
                    assert r["load_factor_after"] <= DONOR_SAFE_LOAD * 100.0 + 0.2


def test_monte_carlo_headway_simulation() -> None:
    uncontrolled = simulate_headways(
        n_buses=6, round_trip_min=64.0, travel_cv=0.45, load_ratio=1.2, holding=False, seed=42
    )
    controlled = simulate_headways(
        n_buses=6, round_trip_min=64.0, travel_cv=0.45, load_ratio=1.2, holding=True, seed=42
    )
    assert controlled["headway_cv"] < uncontrolled["headway_cv"]
    assert controlled["expected_wait_min"] <= uncontrolled["expected_wait_min"]
    assert controlled["mean_hold_sec"] > 0


def test_haversine_dbscan_and_osm_road_feeder() -> None:
    hs = detect_hotspots(hour=18, rain_mm=24.0, surge_pct=45.0)
    assert hs["is_synthetic"] is True
    assert hs["distance_metric"] == "haversine (great-circle km)"
    assert hs["cluster_count"] >= 3
    assert hs["total_pings"] > hs["noise_pings"]
    assert len(hs["proposed_feeder"]["coordinates"]) > 4
    assert hs["proposed_feeder"]["length_km"] > 1.0


def test_networkx_routing_and_api_endpoints() -> None:
    calm = evaluate_corridor_routes("low", "none")
    choked = evaluate_corridor_routes("heavy", "ganapathy_choke")
    s11_calm = next(r for r in calm if r["route_id"] == "CBE-S11")
    s11_choked = next(r for r in choked if r["route_id"] == "CBE-S11")
    assert s11_choked["primary_time_min"] > s11_calm["primary_time_min"]
    assert s11_choked["recommend_bypass"] is True
    assert s11_choked["essential_stops_preserved"] is True
    assert len(s11_choked["graph_discovered_path"]["stops"]) >= 2

    # Full FastAPI integration tests
    assert client.get("/api/health").status_code == 200
    net = client.get("/api/network").json()
    assert net["provenance"]["simulation_mode"] is True
    assert client.get("/api/map/offline-basemap").status_code == 200
    sim_resp = client.post("/api/simulate", json={})
    assert sim_resp.status_code == 200
    sim = sim_resp.json()
    assert len(sim["action_queue"]) >= 1
    assert sim["carbon_roi"]["is_estimate"] is True
    assert len(sim["carbon_roi"]["assumptions"]) >= 6

    fc_resp = client.get("/api/forecast/24h?route_id=CBE-S11")
    assert fc_resp.status_code == 200
    assert client.get("/api/ml/metrics").status_code == 200
    assert client.post("/api/ml/hotspots", json={}).status_code == 200

    pax = client.post("/api/passenger/recommend", json={"origin_id": "GPM", "destination_id": "TDP"}).json()
    assert "scenario-based planning estimates" in pax["disclaimer"]
    assert len(pax["options"]) >= 1
    assert len(pax["options"][0]["legs"][0]["geometry"]) >= 2
