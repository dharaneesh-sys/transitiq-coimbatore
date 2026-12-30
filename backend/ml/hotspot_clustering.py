"""Unsupervised ML: DBSCAN Spatial Underserved Demand Hotspot Discovery for Coimbatore."""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from sklearn.cluster import DBSCAN

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.coimbatore_network import STOPS

# Realistic fringe commuter zones around Coimbatore not directly served by trunk terminals
HOTSPOT_SEEDS = [
    {"name": "Vilankurichi – IT Backgate", "lat": 11.0620, "lng": 77.0180, "anchor_stop": "SRP", "weight": 1.25},
    {"name": "Codissia – Civil Aerodrome Belt", "lat": 11.0445, "lng": 77.0285, "anchor_stop": "TDP", "weight": 1.15},
    {"name": "Kuniyamuthur – South Ward", "lat": 10.9675, "lng": 76.9525, "anchor_stop": "UKM", "weight": 1.05},
    {"name": "Vadavalli – West Residential", "lat": 11.0255, "lng": 76.9215, "anchor_stop": "RSP", "weight": 0.95},
    {"name": "Kurumbapalayam – KCT Campus", "lat": 11.0845, "lng": 77.0125, "anchor_stop": "CHZ", "weight": 1.20},
]


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def detect_hotspots(hour: int, rain_mm: float, surge_pct: float) -> Dict[str, Any]:
    """Run scikit-learn DBSCAN on deterministic scenario-modulated commuter GPS pings."""
    rng = np.random.default_rng(101 + hour + int(rain_mm))
    is_peak = 1.35 if (7 <= hour <= 10 or 17 <= hour <= 20) else 0.85
    rain_mult = 1.0 + min(0.45, rain_mm / 60.0)
    surge_mult = 1.0 + min(0.40, surge_pct / 120.0)

    points: List[List[float]] = []
    for seed in HOTSPOT_SEEDS:
        n_pts = int(round(28 * seed["weight"] * is_peak * rain_mult * surge_mult))
        lats = rng.normal(seed["lat"], 0.0038, n_pts)
        lngs = rng.normal(seed["lng"], 0.0040, n_pts)
        for la, ln in zip(lats, lngs):
            points.append([float(la), float(ln)])

    # Add sparse background noise pings across Coimbatore so DBSCAN genuinely separates clusters vs noise
    noise_lats = rng.uniform(10.96, 11.09, 30)
    noise_lngs = rng.uniform(76.92, 77.05, 30)
    for la, ln in zip(noise_lats, noise_lngs):
        points.append([float(la), float(ln)])

    arr = np.array(points)
    clustering = DBSCAN(eps=0.0085, min_samples=12).fit(arr)
    labels = clustering.labels_

    clusters: List[Dict[str, Any]] = []
    unique_labels = sorted(lbl for lbl in set(labels) if lbl != -1)
    for lbl in unique_labels:
        pts = arr[labels == lbl]
        c_lat = float(pts[:, 0].mean())
        c_lng = float(pts[:, 1].mean())
        # Nearest existing stop & distance
        nearest = min(STOPS, key=lambda s: _haversine_km(c_lat, c_lng, s["lat"], s["lng"]))
        dist_km = _haversine_km(c_lat, c_lng, nearest["lat"], nearest["lng"])
        # Match human-readable zone name
        seed_match = min(HOTSPOT_SEEDS, key=lambda sd: _haversine_km(c_lat, c_lng, sd["lat"], sd["lng"]))
        est_demand = int(len(pts) * 3.4)
        clusters.append({
            "cluster_id": int(lbl),
            "name": seed_match["name"],
            "lat": round(c_lat, 5),
            "lng": round(c_lng, 5),
            "ping_count": int(len(pts)),
            "estimated_hourly_demand": est_demand,
            "nearest_stop_id": nearest["id"],
            "nearest_stop_name": nearest["name"],
            "distance_to_stop_km": round(dist_km, 2),
            "underserved": dist_km >= 1.1,
            "recommended_action": (
                f"Deploy electric micro-feeder loop linking {seed_match['name']} → {nearest['name']} ({dist_km:.1f} km)."
                if dist_km >= 1.1
                else f"Increase stop-bay frequency at {nearest['name']} during peak window."
            ),
        })

    clusters.sort(key=lambda c: (c["underserved"], c["estimated_hourly_demand"]), reverse=True)
    # AI-proposed express feeder connecting top 2 underserved clusters + nearest hub
    top_under = [c for c in clusters if c["underserved"]][:3]
    proposed_feeder_coords = []
    if len(top_under) >= 2:
        for c in top_under:
            proposed_feeder_coords.append([c["lng"], c["lat"]])
            nearest = next(s for s in STOPS if s["id"] == c["nearest_stop_id"])
            proposed_feeder_coords.append([nearest["lng"], nearest["lat"]])

    return {
        "algorithm": "scikit-learn DBSCAN",
        "eps_degrees": 0.0085,
        "min_samples": 12,
        "total_pings": int(len(arr)),
        "noise_pings": int(np.sum(labels == -1)),
        "cluster_count": len(clusters),
        "clusters": clusters,
        "proposed_feeder": {
            "name": "AI-X1 Coimbatore Tech–Fringe Express Feeder",
            "coordinates": proposed_feeder_coords,
            "estimated_daily_capture": int(sum(c["estimated_hourly_demand"] for c in top_under) * 3.2),
        },
    }
