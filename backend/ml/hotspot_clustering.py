"""Unsupervised spatial clustering (DBSCAN with spherical haversine metric) on synthetic commuter pings,
with offline OSM road-network routing for the proposed AI-X1 feeder loop.

All commuter demand pings are SYNTHETIC (sampled around curated fringe demand seeds + uniform noise) and
do not represent real GPS traces from Coimbatore residents.
"""

from __future__ import annotations

import json
import math
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Tuple

import networkx as nx
import numpy as np
from sklearn.cluster import DBSCAN

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from data.coimbatore_network import STOPS

EARTH_RADIUS_KM = 6371.0088
EPS_KM = 0.95
MIN_SAMPLES = 12
BASEMAP_PATH = BACKEND_ROOT / "data" / "coimbatore_offline_basemap.geojson"

# Curated fringe demand zones outside trunk terminal walk-catchments (synthetic seed specification)
HOTSPOT_SEEDS = [
    {
        "name": "Vilankurichi – IT Backgate",
        "lat": 11.0620,
        "lng": 77.0180,
        "anchor_stop": "SRP",
        "weight": 1.25,
        "land_use": "IT offices & residential apartments east of Sathy Rd",
    },
    {
        "name": "Codissia – Civil Aerodrome Belt",
        "lat": 11.0445,
        "lng": 77.0285,
        "anchor_stop": "TDP",
        "weight": 1.15,
        "land_use": "Trade fair complex & industrial corridor north of Avinashi Rd",
    },
    {
        "name": "Kuniyamuthur – South Ward",
        "lat": 10.9675,
        "lng": 76.9525,
        "anchor_stop": "UKM",
        "weight": 1.05,
        "land_use": "Dense residential & college belt south-west of Ukkadam",
    },
    {
        "name": "Vadavalli – West Residential",
        "lat": 11.0255,
        "lng": 76.9215,
        "anchor_stop": "RSP",
        "weight": 0.95,
        "land_use": "Western residential foothills beyond R.S. Puram",
    },
    {
        "name": "Kurumbapalayam – KCT Campus",
        "lat": 11.0845,
        "lng": 77.0125,
        "anchor_stop": "CHZ",
        "weight": 1.20,
        "land_use": "Engineering campus & hostel cluster east of CHIL SEZ",
    },
]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


@lru_cache(maxsize=1)
def _build_osm_road_graph() -> Tuple[nx.Graph, List[Tuple[float, float]]]:
    """Build an undirected road graph from cached OSM road geometries for offline feeder routing."""
    g = nx.Graph()
    if not BASEMAP_PATH.exists():
        return g, []
    try:
        data = json.loads(BASEMAP_PATH.read_text())
    except Exception:
        return g, []

    def snap(lng: float, lat: float) -> Tuple[float, float]:
        # ~33m grid snapping joins touching OSM way endpoints into a connected street network
        return (round(lng, 3), round(lat, 3))

    for feat in data.get("features", []):
        if feat.get("properties", {}).get("layer") != "road":
            continue
        coords = feat.get("geometry", {}).get("coordinates", [])
        for a, b in zip(coords[:-1], coords[1:]):
            u = snap(float(a[0]), float(a[1]))
            v = snap(float(b[0]), float(b[1]))
            if u == v:
                continue
            d = haversine_km(u[1], u[0], v[1], v[0])
            if d > 0:
                g.add_edge(u, v, weight=d)

    # Keep largest connected component so shortest_path reliably resolves across arterials
    if g.number_of_nodes() > 0:
        largest_cc = max(nx.connected_components(g), key=len)
        g = g.subgraph(largest_cc).copy()
    nodes = list(g.nodes())
    return g, nodes


def _route_on_osm_roads(waypoints_lng_lat: List[List[float]]) -> Tuple[List[List[float]], str, float]:
    """Route a sequence of [lng, lat] waypoints over the local OSM road graph."""
    if len(waypoints_lng_lat) < 2:
        return waypoints_lng_lat, "Insufficient waypoints", 0.0

    g, nodes = _build_osm_road_graph()
    if not nodes:
        dist = sum(
            haversine_km(a[1], a[0], b[1], b[0])
            for a, b in zip(waypoints_lng_lat[:-1], waypoints_lng_lat[1:])
        )
        return waypoints_lng_lat, "Direct geometric connector (OSM cache unavailable)", round(dist, 2)

    def nearest_node(lng: float, lat: float) -> Tuple[float, float]:
        return min(nodes, key=lambda n: (n[0] - lng) ** 2 + (n[1] - lat) ** 2)

    routed_coords: List[List[float]] = []
    total_km = 0.0
    used_graph_segments = 0

    for wp_a, wp_b in zip(waypoints_lng_lat[:-1], waypoints_lng_lat[1:]):
        na = nearest_node(wp_a[0], wp_a[1])
        nb = nearest_node(wp_b[0], wp_b[1])
        seg_pts: List[List[float]] = [wp_a]
        try:
            node_path = nx.shortest_path(g, na, nb, weight="weight")
            seg_pts.extend([[round(n[0], 5), round(n[1], 5)] for n in node_path])
            used_graph_segments += 1
        except nx.NetworkXNoPath:
            pass
        seg_pts.append(wp_b)
        for p1, p2 in zip(seg_pts[:-1], seg_pts[1:]):
            total_km += haversine_km(p1[1], p1[0], p2[1], p2[0])
        if routed_coords:
            routed_coords.extend(seg_pts[1:])
        else:
            routed_coords.extend(seg_pts)

    method = (
        "Local OSM road-graph shortest path (offline vector network)"
        if used_graph_segments == len(waypoints_lng_lat) - 1
        else "Hybrid OSM road-graph + connector segments"
    )
    return routed_coords, method, round(total_km, 2)


def detect_hotspots(hour: int, rain_mm: float, surge_pct: float) -> Dict[str, Any]:
    """Run spherical-haversine DBSCAN on scenario-modulated synthetic commuter demand pings."""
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

    # Sparse background noise across Coimbatore bbox
    noise_lats = rng.uniform(10.96, 11.09, 30)
    noise_lngs = rng.uniform(76.92, 77.05, 30)
    for la, ln in zip(noise_lats, noise_lngs):
        points.append([float(la), float(ln)])

    arr = np.array(points, dtype=np.float64)
    arr_rad = np.radians(arr)
    eps_rad = EPS_KM / EARTH_RADIUS_KM
    clustering = DBSCAN(eps=eps_rad, min_samples=MIN_SAMPLES, metric="haversine").fit(arr_rad)
    labels = clustering.labels_

    clusters: List[Dict[str, Any]] = []
    for lbl in sorted(set(labels) - {-1}):
        pts = arr[labels == lbl]
        c_lat = float(pts[:, 0].mean())
        c_lng = float(pts[:, 1].mean())
        nearest = min(STOPS, key=lambda s: haversine_km(c_lat, c_lng, s["lat"], s["lng"]))
        dist_km = haversine_km(c_lat, c_lng, nearest["lat"], nearest["lng"])
        seed_match = min(HOTSPOT_SEEDS, key=lambda sd: haversine_km(c_lat, c_lng, sd["lat"], sd["lng"]))
        est_demand = int(round(len(pts) * 3.4))
        underserved = dist_km >= 1.1
        clusters.append({
            "cluster_id": int(lbl),
            "name": seed_match["name"],
            "land_use": seed_match["land_use"],
            "lat": round(c_lat, 5),
            "lng": round(c_lng, 5),
            "ping_count": int(len(pts)),
            "estimated_hourly_demand": est_demand,
            "nearest_stop_id": nearest["id"],
            "nearest_stop_name": nearest["name"],
            "distance_to_stop_km": round(dist_km, 2),
            "underserved": underserved,
            "why_flagged": (
                f"Cluster centroid lies {dist_km:.2f} km from {nearest['name']} (> 1.1 km walk threshold) "
                f"with {len(pts)} synthetic demand pings (~{est_demand} riders/hr)."
                if underserved
                else f"High ping density ({len(pts)} pings) within {dist_km:.2f} km of {nearest['name']}."
            ),
            "recommended_action": (
                f"Operate feeder loop linking {seed_match['name']} to {nearest['name']} ({dist_km:.1f} km access gap)."
                if underserved
                else f"Increase peak bay frequency at {nearest['name']}."
            ),
        })

    clusters.sort(key=lambda c: (c["underserved"], c["estimated_hourly_demand"]), reverse=True)
    # Connect eastern/northern underserved IT-fringe clusters along OSM road network
    east_north = [c for c in clusters if c["underserved"] and c["lat"] > 11.01][:3]
    target_clusters = east_north if len(east_north) >= 2 else [c for c in clusters if c["underserved"]][:3]

    waypoints: List[List[float]] = []
    anchor_stops: List[str] = []
    for idx, c in enumerate(target_clusters):
        nearest = next(s for s in STOPS if s["id"] == c["nearest_stop_id"])
        if idx == 0:
            waypoints.append([nearest["lng"], nearest["lat"]])
            anchor_stops.append(nearest["name"])
        waypoints.append([c["lng"], c["lat"]])
        if nearest["name"] not in anchor_stops:
            anchor_stops.append(nearest["name"])
    if target_clusters:
        last_stop = next(s for s in STOPS if s["id"] == target_clusters[-1]["nearest_stop_id"])
        if [last_stop["lng"], last_stop["lat"]] != waypoints[-1]:
            waypoints.append([last_stop["lng"], last_stop["lat"]])

    feeder_coords, routing_method, feeder_km = _route_on_osm_roads(waypoints)

    return {
        "algorithm": "scikit-learn DBSCAN (spherical haversine metric)",
        "distance_metric": "haversine (great-circle km)",
        "eps_km": EPS_KM,
        "eps_degrees": round(EPS_KM / 111.0, 4),  # backward-compat informational field
        "min_samples": MIN_SAMPLES,
        "is_synthetic": True,
        "data_provenance": (
            "Synthetic demand pings sampled around 5 curated Coimbatore fringe zones plus uniform noise, "
            "scaled by scenario hour, rainfall and surge. Not real mobile GPS traces."
        ),
        "total_pings": int(len(arr)),
        "noise_pings": int(np.sum(labels == -1)),
        "cluster_count": len(clusters),
        "clusters": clusters,
        "proposed_feeder": {
            "name": "AI-X1 East–North Fringe Feeder Loop",
            "routing_method": routing_method,
            "length_km": feeder_km,
            "anchor_hubs": anchor_stops,
            "served_clusters": [c["name"] for c in target_clusters],
            "coordinates": feeder_coords,
            "estimated_daily_capture": int(round(sum(c["estimated_hourly_demand"] for c in target_clusters) * 3.2)),
            "rationale": (
                "Connects high-density fringe clusters (>1.1 km from existing trunk stops) directly into "
                f"{', '.join(anchor_stops) or 'nearest trunk hubs'} so commuters can transfer without private two-wheelers."
            ),
        },
    }
