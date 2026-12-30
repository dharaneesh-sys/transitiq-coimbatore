"""NetworkX Traffic-Aware Corridor Routing & Passenger Journey Planner.

Clearly distinguishes:
1. Curated candidate bypass evaluation (primary alignment vs predefined flyover/arterial bypass).
2. Constrained graph path discovery over the 22-stop Coimbatore road graph (`ROAD_EDGES`), finding the
   minimum-time path visiting all required essential stops in sequence.
"""

from __future__ import annotations

import json
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List

import networkx as nx

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from data.coimbatore_network import CORRIDOR_BY_ID, CORRIDORS, INCIDENTS, ROAD_EDGES, STOP_BY_ID

OSRM_PATH = BACKEND_ROOT / "data" / "osrm_geometries.json"


@lru_cache(maxsize=1)
def _load_osrm() -> Dict[str, Any]:
    if OSRM_PATH.exists():
        try:
            return json.loads(OSRM_PATH.read_text())
        except Exception:
            return {}
    return {}


def _build_weighted_graph(traffic_level: str, incident: str) -> nx.DiGraph:
    traffic_mult = {"low": 1.0, "moderate": 1.32, "heavy": 1.78}.get(traffic_level, 1.32)
    inc_info = INCIDENTS.get(incident, INCIDENTS["none"])
    inc_mult = float(inc_info["penalty_mult"])

    g = nx.DiGraph()
    for edge in ROAD_EDGES:
        base = float(edge["base_min"])
        if edge["is_bypass"]:
            # Grade-separated flyovers / outer links suffer less signal queuing
            w = base * (1.0 + (traffic_mult - 1.0) * 0.42)
        else:
            w = base * traffic_mult
        inc_hit = incident != "none" and incident in edge["incident_tags"]
        w_no_inc = w
        if inc_hit:
            w *= inc_mult
        attrs = {
            "weight": round(w, 2),
            "base_min": base,
            "incident_delay_min": round(w - w_no_inc, 2),
            "road": edge["road"],
            "distance_km": float(edge["distance_km"]),
            "is_bypass": bool(edge["is_bypass"]),
            "incident_affected": inc_hit,
        }
        g.add_edge(edge["u"], edge["v"], **attrs)
        g.add_edge(edge["v"], edge["u"], **attrs)
    return g


def _path_metrics(g: nx.DiGraph, stop_ids: List[str]) -> Dict[str, Any]:
    total_min = 0.0
    total_km = 0.0
    inc_delay = 0.0
    expanded: List[str] = [stop_ids[0]]
    roads_used: List[str] = []

    for u, v in zip(stop_ids[:-1], stop_ids[1:]):
        if g.has_edge(u, v):
            sub = [u, v]
        else:
            sub = nx.shortest_path(g, u, v, weight="weight")
        for a, b in zip(sub[:-1], sub[1:]):
            ed = g[a][b]
            total_min += float(ed["weight"])
            total_km += float(ed["distance_km"])
            inc_delay += float(ed["incident_delay_min"])
            if not roads_used or roads_used[-1] != ed["road"]:
                roads_used.append(ed["road"])
            expanded.append(b)

    return {
        "time_min": round(total_min, 1),
        "distance_km": round(total_km, 1),
        "incident_delay_min": round(inc_delay, 1),
        "expanded_stops": expanded,
        "roads_used": roads_used,
    }


def _discover_essential_graph_path(g: nx.DiGraph, essential_stops: List[str]) -> Dict[str, Any]:
    """Find minimum-cost graph path chaining through all required essential stops in order."""
    if len(essential_stops) < 2:
        return {"stops": essential_stops, "time_min": 0.0, "distance_km": 0.0}
    chained: List[str] = [essential_stops[0]]
    for u, v in zip(essential_stops[:-1], essential_stops[1:]):
        seg = nx.shortest_path(g, u, v, weight="weight")
        chained.extend(seg[1:])
    m = _path_metrics(g, chained)
    return {
        "stops": chained,
        "stop_names": [STOP_BY_ID[s]["name"] for s in chained],
        "time_min": m["time_min"],
        "distance_km": m["distance_km"],
        "roads_used": m["roads_used"],
    }


def evaluate_corridor_routes(traffic_level: str, incident: str) -> List[Dict[str, Any]]:
    g = _build_weighted_graph(traffic_level, incident)
    inc_label = INCIDENTS.get(incident, INCIDENTS["none"])["label"]
    recommendations: List[Dict[str, Any]] = []

    for c in CORRIDORS:
        primary_stops = c["stop_ids"]
        bypass_stops = c["bypass_stop_ids"]
        required_stops = [sid for sid in primary_stops if STOP_BY_ID[sid]["is_essential"]]
        missing_essential = [sid for sid in required_stops if sid not in bypass_stops]
        essential_ok = len(missing_essential) == 0

        prim = _path_metrics(g, primary_stops)
        byp = _path_metrics(g, bypass_stops)
        discovered = _discover_essential_graph_path(g, required_stops)

        skipped_optional = [
            sid for sid in primary_stops if sid not in bypass_stops and not STOP_BY_ID[sid]["is_essential"]
        ]
        coverage_penalty = round(len(skipped_optional) * 2.4, 1)
        effective_bypass_cost = round(byp["time_min"] + coverage_penalty, 1)

        time_saved = round(prim["time_min"] - byp["time_min"], 1)
        use_bypass = essential_ok and effective_bypass_cost < prim["time_min"] - 1.2

        if not essential_ok:
            reason = f"Candidate bypass rejected: omits essential stop(s) {', '.join(missing_essential)}."
        elif use_bypass:
            skipped_names = ", ".join(STOP_BY_ID[s]["name"] for s in skipped_optional) or "none"
            inc_clause = (
                f" (avoids {prim['incident_delay_min']:.1f} min delay from {inc_label})"
                if prim["incident_delay_min"] > 0
                else ""
            )
            reason = (
                f"Switch to {c['bypass_name']}: saves {time_saved:.1f} min under {traffic_level} traffic"
                f"{inc_clause}. Skips optional stop ({skipped_names}) while serving all {len(required_stops)} essential hubs."
            )
        else:
            reason = (
                f"Retain standard {c['road_name']} alignment ({prim['time_min']:.1f} min). "
                f"Bypass gain ({max(0.0, time_saved):.1f} min) does not outweigh the {coverage_penalty:.1f} min optional-stop penalty."
            )

        recommendations.append({
            "route_id": c["id"],
            "route_name": c["short_name"],
            "road_name": c["road_name"],
            "methodology": "Predefined corridor bypass comparison + NetworkX essential-stop shortest-path check (full city graph)",
            "selected_alignment": c["bypass_name"] if use_bypass else f"Standard {c['road_name']}",
            "alternative_alignment": f"Standard {c['road_name']}" if use_bypass else c["bypass_name"],
            "primary_time_min": prim["time_min"],
            "bypass_time_min": byp["time_min"],
            "effective_bypass_cost_min": effective_bypass_cost,
            "coverage_penalty_min": coverage_penalty,
            "incident_delay_min": prim["incident_delay_min"],
            "primary_distance_km": prim["distance_km"],
            "bypass_distance_km": byp["distance_km"],
            "bypass_name": c["bypass_name"],
            "bypass_description": c["bypass_description"],
            "required_essential_stops": [STOP_BY_ID[s]["name"] for s in required_stops],
            "skipped_optional_stops": [STOP_BY_ID[s]["name"] for s in skipped_optional],
            "essential_stops_preserved": essential_ok,
            "graph_discovered_path": discovered,
            "recommend_bypass": use_bypass,
            "time_saved_min": round(max(0.0, time_saved), 1),
            "reason": reason,
        })

    return recommendations


def _slice_corridor_geometry(route_id: str, stop_ids_segment: List[str]) -> List[List[float]]:
    """Slice cached OSRM polyline between the first and last stop in `stop_ids_segment`."""
    osrm = _load_osrm()
    coords = osrm.get(route_id, {}).get("primary", {}).get("coordinates", [])
    if len(coords) < 2 or len(stop_ids_segment) < 2:
        return [[STOP_BY_ID[s]["lng"], STOP_BY_ID[s]["lat"]] for s in stop_ids_segment]

    start_s = STOP_BY_ID[stop_ids_segment[0]]
    end_s = STOP_BY_ID[stop_ids_segment[-1]]

    def nearest_idx(lng: float, lat: float) -> int:
        return min(
            range(len(coords)),
            key=lambda idx: (coords[idx][0] - lng) ** 2 + (coords[idx][1] - lat) ** 2,
        )

    i_start = nearest_idx(start_s["lng"], start_s["lat"])
    i_end = nearest_idx(end_s["lng"], end_s["lat"])
    if i_start <= i_end:
        sliced = coords[i_start : i_end + 1]
    else:
        sliced = list(reversed(coords[i_end : i_start + 1]))
    return sliced if len(sliced) >= 2 else [[start_s["lng"], start_s["lat"]], [end_s["lng"], end_s["lat"]]]


def _crowding_band(load_pct: float) -> str:
    if load_pct < 65.0:
        return "Seats available"
    if load_pct <= 90.0:
        return "Standing room"
    return "Very crowded"


def find_commuter_routes(
    origin_id: str,
    destination_id: str,
    corridor_results: List[Dict[str, Any]],
    traffic_level: str,
    incident: str,
) -> List[Dict[str, Any]]:
    """Return passenger-friendly direct and 1-transfer journey options with leg geometries and advisories."""
    if origin_id not in STOP_BY_ID or destination_id not in STOP_BY_ID or origin_id == destination_id:
        return []

    g = _build_weighted_graph(traffic_level, incident)
    res_by_id = {r["route_id"]: r for r in corridor_results}
    inc_info = INCIDENTS.get(incident, INCIDENTS["none"])
    options: List[Dict[str, Any]] = []

    def build_leg(cid: str, seg: List[str], wait_factor: float = 1.0) -> Dict[str, Any]:
        c = CORRIDOR_BY_ID[cid]
        r = res_by_id[cid]
        m = _path_metrics(g, seg)
        wait = round(r["wait_after_min"] * wait_factor, 1)
        return {
            "route_id": cid,
            "route_name": c["short_name"],
            "full_route_name": c["name"],
            "road_name": c["road_name"],
            "color": c["color"],
            "board_stop_id": seg[0],
            "board_stop_name": STOP_BY_ID[seg[0]]["name"],
            "alight_stop_id": seg[-1],
            "alight_stop_name": STOP_BY_ID[seg[-1]]["name"],
            "stop_ids": seg,
            "stop_names": [STOP_BY_ID[s]["name"] for s in seg],
            "stop_count": len(seg) - 1,
            "ride_min": m["time_min"],
            "distance_km": m["distance_km"],
            "incident_delay_min": m["incident_delay_min"],
            "wait_min": wait,
            "headway_min": round(r["headway_after_min"], 1),
            "crowding_pct": r["load_factor_after"],
            "crowding_label": _crowding_band(r["load_factor_after"]),
            "geometry": _slice_corridor_geometry(cid, seg),
        }

    # 1. Direct journeys
    for c in CORRIDORS:
        stops = c["stop_ids"]
        if origin_id in stops and destination_id in stops:
            i1, i2 = stops.index(origin_id), stops.index(destination_id)
            seg = stops[i1 : i2 + 1] if i1 < i2 else list(reversed(stops[i2 : i1 + 1]))
            leg = build_leg(c["id"], seg, 1.0)
            advisory = (
                f"Traffic delay of ~{leg['incident_delay_min']:.0f} min near {inc_info['label']}."
                if leg["incident_delay_min"] >= 1.5
                else None
            )
            options.append({
                "type": "Direct",
                "route_ids": [c["id"]],
                "route_label": f"{c['id']} · {c['short_name']}",
                "stop_ids_sequence": seg,
                "stops_sequence": leg["stop_names"],
                "travel_min": leg["ride_min"],
                "wait_min": leg["wait_min"],
                "total_journey_min": round(leg["ride_min"] + leg["wait_min"], 1),
                "distance_km": leg["distance_km"],
                "load_factor_pct": leg["crowding_pct"],
                "crowding_label": leg["crowding_label"],
                "headway_min": leg["headway_min"],
                "transfer_stop_id": None,
                "transfer_stop": None,
                "service_advisory": advisory,
                "legs": [leg],
                "recommended": False,
                "reason": "",
            })

    # 2. Connecting (1-transfer) journeys
    for c1 in CORRIDORS:
        if origin_id not in c1["stop_ids"]:
            continue
        for c2 in CORRIDORS:
            if c2["id"] == c1["id"] or destination_id not in c2["stop_ids"]:
                continue
            shared = [s for s in c1["stop_ids"] if s in c2["stop_ids"] and s not in (origin_id, destination_id)]
            for hub in shared[:2]:
                i1, ih1 = c1["stop_ids"].index(origin_id), c1["stop_ids"].index(hub)
                seg1 = c1["stop_ids"][i1 : ih1 + 1] if i1 < ih1 else list(reversed(c1["stop_ids"][ih1 : i1 + 1]))
                ih2, i2 = c2["stop_ids"].index(hub), c2["stop_ids"].index(destination_id)
                seg2 = c2["stop_ids"][ih2 : i2 + 1] if ih2 < i2 else list(reversed(c2["stop_ids"][i2 : ih2 + 1]))

                leg1 = build_leg(c1["id"], seg1, 1.0)
                leg2 = build_leg(c2["id"], seg2, 0.65)
                walk_transfer_min = 2.5
                ride_total = round(leg1["ride_min"] + leg2["ride_min"] + walk_transfer_min, 1)
                wait_total = round(leg1["wait_min"] + leg2["wait_min"], 1)
                peak_load = round(max(leg1["crowding_pct"], leg2["crowding_pct"]), 1)
                total_delay = leg1["incident_delay_min"] + leg2["incident_delay_min"]
                advisory = (
                    f"Includes ~{total_delay:.0f} min traffic delay near {inc_info['label']}."
                    if total_delay >= 1.5
                    else None
                )
                hub_short = STOP_BY_ID[hub]["name"].split("/")[0].strip()
                options.append({
                    "type": "1 Transfer",
                    "route_ids": [c1["id"], c2["id"]],
                    "route_label": f"{c1['id']} → {c2['id']} (change at {hub_short})",
                    "stop_ids_sequence": seg1 + seg2[1:],
                    "stops_sequence": leg1["stop_names"] + leg2["stop_names"][1:],
                    "travel_min": ride_total,
                    "wait_min": wait_total,
                    "total_journey_min": round(ride_total + wait_total, 1),
                    "distance_km": round(leg1["distance_km"] + leg2["distance_km"], 1),
                    "load_factor_pct": peak_load,
                    "crowding_label": _crowding_band(peak_load),
                    "headway_min": round((leg1["headway_min"] + leg2["headway_min"]) / 2.0, 1),
                    "transfer_stop_id": hub,
                    "transfer_stop": STOP_BY_ID[hub]["name"],
                    "service_advisory": advisory,
                    "legs": [leg1, leg2],
                    "recommended": False,
                    "reason": "",
                })

    seen: Dict[str, Dict[str, Any]] = {}
    for opt in options:
        key = opt["route_label"]
        if key not in seen or opt["total_journey_min"] < seen[key]["total_journey_min"]:
            seen[key] = opt

    ranked = sorted(
        seen.values(),
        key=lambda o: o["total_journey_min"] + max(0.0, o["load_factor_pct"] - 75.0) * 0.35 + (2.0 if o["type"] != "Direct" else 0.0),
    )[:4]

    if ranked:
        def crowding_phrase(lbl: str) -> str:
            if lbl == "Seats available":
                return "seats likely available"
            if lbl == "Standing room":
                return "standing room expected"
            return "heavy peak crowding expected"

        best = ranked[0]
        best["recommended"] = True
        if best["type"] == "Direct":
            best["reason"] = (
                f"Fastest direct bus ({best['total_journey_min']} min total) — {crowding_phrase(best['crowding_label'])}."
            )
        else:
            best["reason"] = (
                f"Fastest connection ({best['total_journey_min']} min total) via {best['transfer_stop']} — {crowding_phrase(best['crowding_label'])}."
            )
        for alt in ranked[1:]:
            dt = round(alt["total_journey_min"] - best["total_journey_min"], 1)
            if alt["load_factor_pct"] + 10 < best["load_factor_pct"]:
                alt["reason"] = f"Less crowded alternative ({crowding_phrase(alt['crowding_label'])}), {abs(dt):.0f} min {'slower' if dt >= 0 else 'faster'}."
            elif alt["type"] == "Direct" and best["type"] != "Direct":
                alt["reason"] = f"Direct ride with no transfer, {abs(dt):.0f} min {'longer' if dt >= 0 else 'shorter'} overall."
            else:
                alt["reason"] = f"Alternative route ({'+' if dt >= 0 else ''}{dt} min vs recommended · {crowding_phrase(alt['crowding_label'])})."

    return ranked
