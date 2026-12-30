"""Fetch & cache real Coimbatore OSRM road-snapped polylines and offline OSM vector basemap."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import httpx

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))

from data.coimbatore_network import CORRIDORS, STOP_BY_ID

OSRM_BASE = "https://router.project-osrm.org/route/v1/driving"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# Verified approximate Coimbatore urban lake polygons for crisp offline vector orientation
COIMBATORE_LAKES_FALLBACK = [
    {
        "name": "Singanallur Lake",
        "coords": [[77.018, 10.992], [77.028, 10.993], [77.032, 10.986], [77.026, 10.981], [77.017, 10.985], [77.018, 10.992]],
    },
    {
        "name": "Valankulam Lake",
        "coords": [[76.973, 10.999], [76.985, 11.000], [76.986, 10.993], [76.974, 10.993], [76.973, 10.999]],
    },
    {
        "name": "Ukkadam Periyakulam",
        "coords": [[76.952, 10.989], [76.968, 10.990], [76.970, 10.981], [76.955, 10.980], [76.952, 10.989]],
    },
    {
        "name": "Kurichi Lake",
        "coords": [[76.957, 10.968], [76.969, 10.969], [76.971, 10.958], [76.956, 10.959], [76.957, 10.968]],
    },
    {
        "name": "Krishnampathy & Muthannankulam",
        "coords": [[76.935, 11.006], [76.946, 11.008], [76.947, 10.999], [76.936, 10.998], [76.935, 11.006]],
    },
]


def _straight_line(stop_ids: List[str]) -> List[List[float]]:
    return [[STOP_BY_ID[sid]["lng"], STOP_BY_ID[sid]["lat"]] for sid in stop_ids]


def fetch_osrm_polyline(stop_ids: List[str], client: httpx.Client) -> Dict[str, Any]:
    coords_str = ";".join(f"{STOP_BY_ID[sid]['lng']},{STOP_BY_ID[sid]['lat']}" for sid in stop_ids)
    # continue_straight=true prevents bizarre U-turns & residential loop detours at intermediate stops
    url = f"{OSRM_BASE}/{coords_str}?overview=full&geometries=geojson&continue_straight=true"
    try:
        resp = client.get(url, timeout=18.0)
        resp.raise_for_status()
        data = resp.json()
        if data.get("routes"):
            route = data["routes"][0]
            return {
                "source": "osrm",
                "distance_km": round(route.get("distance", 0.0) / 1000.0, 2),
                "duration_min": round(route.get("duration", 0.0) / 60.0, 1),
                "coordinates": route["geometry"]["coordinates"],
            }
    except Exception as exc:
        print(f"[WARN] OSRM fetch failed for {stop_ids}: {exc}")
    return {
        "source": "fallback",
        "distance_km": 0.0,
        "duration_min": 0.0,
        "coordinates": _straight_line(stop_ids),
    }


def fetch_overpass_basemap(client: httpx.Client) -> Dict[str, Any]:
    query = """
    [out:json][timeout:45];
    (
      way["highway"~"^(motorway|trunk|primary)$"](10.60,76.68,11.38,77.38);
      way["natural"="water"]["name"~"Singanallur|Valankulam|Periyakulam|Ukkadam|Kurichi|Muthannankulam|Selvampathy|Perur|Sulur|Siruvani"](10.60,76.68,11.38,77.38);
    );
    out geom;
    """
    features: List[Dict[str, Any]] = []
    try:
        resp = client.post(OVERPASS_URL, data={"data": query}, timeout=30.0)
        resp.raise_for_status()
        payload = resp.json()
        for el in payload.get("elements", []):
            geom = el.get("geometry")
            if not geom or len(geom) < 2:
                continue
            tags = el.get("tags", {})
            coords = [[round(pt["lon"], 5), round(pt["lat"], 5)] for pt in geom]
            if tags.get("natural") == "water":
                if coords[0] != coords[-1]:
                    coords.append(coords[0])
                features.append({
                    "type": "Feature",
                    "properties": {"layer": "water", "name": tags.get("name", "Lake")},
                    "geometry": {"type": "Polygon", "coordinates": [coords]},
                })
            elif tags.get("highway"):
                features.append({
                    "type": "Feature",
                    "properties": {
                        "layer": "road",
                        "highway": tags.get("highway"),
                        "name": tags.get("name", ""),
                    },
                    "geometry": {"type": "LineString", "coordinates": coords},
                })
        print(f"[OK] Overpass returned {len(features)} Coimbatore features")
    except Exception as exc:
        print(f"[WARN] Overpass basemap failed: {exc}")
    return {"type": "FeatureCollection", "features": features}


def build_offline_assets() -> None:
    osrm_out: Dict[str, Any] = {}
    basemap: Dict[str, Any] = {"type": "FeatureCollection", "features": []}

    with httpx.Client(headers={"User-Agent": "TRANSITIQ-Coimbatore/2.0"}) as client:
        for corridor in CORRIDORS:
            cid = corridor["id"]
            print(f"Fetching OSRM road geometry for {cid}...")
            primary = fetch_osrm_polyline(corridor["stop_ids"], client)
            bypass = fetch_osrm_polyline(corridor["bypass_stop_ids"], client)
            osrm_out[cid] = {"primary": primary, "bypass": bypass}

        basemap = fetch_overpass_basemap(client)

    # Always ensure water bodies exist for crisp offline orientation
    has_water = any(f["properties"].get("layer") == "water" for f in basemap["features"])
    if not has_water:
        for lake in COIMBATORE_LAKES_FALLBACK:
            basemap["features"].append({
                "type": "Feature",
                "properties": {"layer": "water", "name": lake["name"]},
                "geometry": {"type": "Polygon", "coordinates": [lake["coords"]]},
            })

    # Always include OSRM arterial roads if Overpass returned sparse road data
    road_count = sum(1 for f in basemap["features"] if f["properties"].get("layer") == "road")
    if road_count < 20:
        for cid, geoms in osrm_out.items():
            for kind in ("primary", "bypass"):
                coords = geoms[kind]["coordinates"]
                if len(coords) >= 2:
                    basemap["features"].append({
                        "type": "Feature",
                        "properties": {"layer": "road", "highway": "primary", "name": cid},
                        "geometry": {"type": "LineString", "coordinates": [[round(c[0], 5), round(c[1], 5)] for c in coords]},
                    })

    osrm_path = ROOT / "osrm_geometries.json"
    basemap_path = ROOT / "coimbatore_offline_basemap.geojson"
    osrm_path.write_text(json.dumps(osrm_out))
    basemap_path.write_text(json.dumps(basemap))
    print(f"[DONE] Saved {osrm_path} ({osrm_path.stat().st_size // 1024} KB)")
    print(f"[DONE] Saved {basemap_path} ({basemap_path.stat().st_size // 1024} KB, {len(basemap['features'])} features)")


if __name__ == "__main__":
    build_offline_assets()
