"""NetworkX Traffic-Aware Corridor & Bypass Route Optimizer with Essential-Stop Protection."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict, List

import networkx as nx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.coimbatore_network import CORRIDORS, INCIDENTS, ROAD_EDGES, STOP_BY_ID


def _build_weighted_graph(traffic_level: str, incident: str) -> nx.DiGraph:
    traffic_mult = {"low": 1.0, "moderate": 1.32, "heavy": 1.78}.get(traffic_level, 1.32)
    inc_info = INCIDENTS.get(incident, INCIDENTS["none"])
    inc_mult = float(inc_info["penalty_mult"])

    g = nx.DiGraph()
    for edge in ROAD_EDGES:
        w = edge["base_min"] * traffic_mult
        if edge["is_bypass"]:
            # Elevated flyovers / bypasses experience lower signal delay under heavy traffic
            w = edge["base_min"] * (1.0 + (traffic_mult - 1.0) * 0.42)
        if incident != "none" and incident in edge["incident_tags"]:
            w *= inc_mult
        g.add_edge(edge["u"], edge["v"], weight=round(w, 2), road=edge["road"], distance_km=edge["distance_km"], is_bypass=edge["is_bypass"])
        # Symmetric reverse direction for bidirectional corridors
        g.add_edge(edge["v"], edge["u"], weight=round(w, 2), road=edge["road"], distance_km=edge["distance_km"], is_bypass=edge["is_bypass"])
    return g


def _path_travel_time(g: nx.DiGraph, stop_ids: List[str]) -> float:
    total = 0.0
    for u, v in zip(stop_ids[:-1], stop_ids[1:]):
        if g.has_edge(u, v):
            total += float(g[u][v]["weight"])
        else:
            total += float(nx.shortest_path_length(g, u, v, weight="weight"))
    return round(total, 1)


def _path_distance_km(g: nx.DiGraph, stop_ids: List[str]) -> float:
    total = 0.0
    for u, v in zip(stop_ids[:-1], stop_ids[1:]):
        if g.has_edge(u, v):
            total += float(g[u][v]["distance_km"])
        else:
            path = nx.shortest_path(g, u, v, weight="weight")
            total += sum(float(g[a][b]["distance_km"]) for a, b in zip(path[:-1], path[1:]))
    return round(total, 1)


def evaluate_corridor_routes(traffic_level: str, incident: str) -> List[Dict[str, Any]]:
    g = _build_weighted_graph(traffic_level, incident)
    recommendations: List[Dict[str, Any]] = []

    for c in CORRIDORS:
        primary_stops = c["stop_ids"]
        bypass_stops = c["bypass_stop_ids"]

        required_stops = [sid for sid in primary_stops if STOP_BY_ID[sid]["is_essential"]]
        missing_essential = [sid for sid in required_stops if sid not in bypass_stops]
        essential_ok = len(missing_essential) == 0

        primary_min = _path_travel_time(g, primary_stops)
        bypass_min = _path_travel_time(g, bypass_stops)
        skipped_optional = [sid for sid in primary_stops if sid not in bypass_stops and not STOP_BY_ID[sid]["is_essential"]]
        # Small coverage penalty for skipping optional stops so bypass only wins when traffic genuinely warrants it
        coverage_penalty = len(skipped_optional) * 2.4
        effective_bypass_score = round(bypass_min + coverage_penalty, 1)

        time_saved = round(primary_min - bypass_min, 1)
        use_bypass = essential_ok and effective_bypass_score < primary_min - 1.2

        if not essential_ok:
            reason = f"Bypass rejected: omits essential stop(s) {', '.join(missing_essential)}."
        elif use_bypass:
            skipped_names = ", ".join(STOP_BY_ID[s]["name"] for s in skipped_optional) or "none"
            reason = (
                f"{c['bypass_name']} saves {time_saved:.1f} min under {traffic_level} traffic "
                f"(skips optional stop: {skipped_names}; all essential hubs preserved)."
            )
        else:
            reason = f"Keep standard {c['road_name']} alignment — full stop coverage outweighs marginal bypass gain."

        recommendations.append({
            "route_id": c["id"],
            "route_name": c["short_name"],
            "road_name": c["road_name"],
            "primary_time_min": primary_min,
            "bypass_time_min": bypass_min,
            "primary_distance_km": _path_distance_km(g, primary_stops),
            "bypass_distance_km": _path_distance_km(g, bypass_stops),
            "bypass_name": c["bypass_name"],
            "bypass_description": c["bypass_description"],
            "skipped_optional_stops": [STOP_BY_ID[s]["name"] for s in skipped_optional],
            "essential_stops_preserved": essential_ok,
            "recommend_bypass": use_bypass,
            "time_saved_min": round(max(0.0, time_saved), 1),
            "reason": reason,
        })

    return recommendations


def find_commuter_routes(
    origin_id: str,
    destination_id: str,
    corridor_results: List[Dict[str, Any]],
    traffic_level: str,
    incident: str,
) -> List[Dict[str, Any]]:
    """Find direct or 1-transfer Coimbatore bus options ranked by crowding & wait time."""
    if origin_id not in STOP_BY_ID or destination_id not in STOP_BY_ID or origin_id == destination_id:
        return []

    g = _build_weighted_graph(traffic_level, incident)
    res_by_id = {r["route_id"]: r for r in corridor_results}
    options: List[Dict[str, Any]] = []

    # 1. Direct corridor matches
    for c in CORRIDORS:
        stops = c["stop_ids"]
        if origin_id in stops and destination_id in stops:
            i1, i2 = stops.index(origin_id), stops.index(destination_id)
            seg = stops[i1 : i2 + 1] if i1 < i2 else list(reversed(stops[i2 : i1 + 1]))
            travel_min = _path_travel_time(g, seg)
            r = res_by_id[c["id"]]
            total_min = round(travel_min + r["wait_after_min"], 1)
            options.append({
                "type": "Direct",
                "route_ids": [c["id"]],
                "route_label": f"{c['id']} · {c['short_name']}",
                "stops_sequence": [STOP_BY_ID[s]["name"] for s in seg],
                "travel_min": travel_min,
                "wait_min": r["wait_after_min"],
                "total_journey_min": total_min,
                "load_factor_pct": r["load_factor_after"],
                "crowding_label": (
                    "Low crowding" if r["load_factor_after"] < 65
                    else "Moderate crowding" if r["load_factor_after"] <= 90
                    else "Crowded"
                ),
                "headway_min": r["headway_after_min"],
                "transfer_stop": None,
                "recommended": False,
                "reason": "",
            })

    # 2. One-transfer options via shared interchange hubs
    for c1 in CORRIDORS:
        if origin_id not in c1["stop_ids"]:
            continue
        for c2 in CORRIDORS:
            if c2["id"] == c1["id"] or destination_id not in c2["stop_ids"]:
                continue
            shared = [s for s in c1["stop_ids"] if s in c2["stop_ids"] and s not in (origin_id, destination_id)]
            if not shared:
                continue
            hub = shared[0]
            i1, ih1 = c1["stop_ids"].index(origin_id), c1["stop_ids"].index(hub)
            seg1 = c1["stop_ids"][i1 : ih1 + 1] if i1 < ih1 else list(reversed(c1["stop_ids"][ih1 : i1 + 1]))
            ih2, i2 = c2["stop_ids"].index(hub), c2["stop_ids"].index(destination_id)
            seg2 = c2["stop_ids"][ih2 : i2 + 1] if ih2 < i2 else list(reversed(c2["stop_ids"][i2 : ih2 + 1]))
            travel_min = round(_path_travel_time(g, seg1) + _path_travel_time(g, seg2) + 3.0, 1)
            r1, r2 = res_by_id[c1["id"]], res_by_id[c2["id"]]
            wait_min = round(r1["wait_after_min"] + r2["wait_after_min"] * 0.6, 1)
            lf = round(max(r1["load_factor_after"], r2["load_factor_after"]), 1)
            options.append({
                "type": "1 Transfer",
                "route_ids": [c1["id"], c2["id"]],
                "route_label": f"{c1['id']} → {c2['id']} via {STOP_BY_ID[hub]['name'].split(' ')[0]}",
                "stops_sequence": [STOP_BY_ID[s]["name"] for s in seg1 + seg2[1:]],
                "travel_min": travel_min,
                "wait_min": wait_min,
                "total_journey_min": round(travel_min + wait_min, 1),
                "load_factor_pct": lf,
                "crowding_label": (
                    "Low crowding" if lf < 65
                    else "Moderate crowding" if lf <= 90
                    else "Crowded"
                ),
                "headway_min": round((r1["headway_after_min"] + r2["headway_after_min"]) / 2.0, 1),
                "transfer_stop": STOP_BY_ID[hub]["name"],
                "recommended": False,
                "reason": "",
            })

    # Deduplicate by route_label keeping fastest
    seen: Dict[str, Dict[str, Any]] = {}
    for opt in options:
        key = opt["route_label"]
        if key not in seen or opt["total_journey_min"] < seen[key]["total_journey_min"]:
            seen[key] = opt
    ranked = sorted(
        seen.values(),
        key=lambda o: o["total_journey_min"] + max(0.0, o["load_factor_pct"] - 75.0) * 0.35,
    )[:4]

    if ranked:
        ranked[0]["recommended"] = True
        ranked[0]["reason"] = (
            f"Best balance of journey time ({ranked[0]['total_journey_min']} min) and "
            f"post-optimization crowding ({ranked[0]['load_factor_pct']}% load)."
        )
        for o in ranked[1:]:
            diff_time = round(o["total_journey_min"] - ranked[0]["total_journey_min"], 1)
            o["reason"] = f"{'+' if diff_time >= 0 else ''}{diff_time} min vs top option · {o['load_factor_pct']}% load."

    return ranked
