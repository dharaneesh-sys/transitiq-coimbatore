"""Operations research engine.

- SciPy HiGHS MILP fleet reallocation with strict donor safety and post-solve constraint validation.
- Greedy heuristic baseline evaluated on the same inputs and constraints.
- Monte Carlo headway simulation (stochastic run times + headway-dependent dwell) with and without
  threshold holding at each corridor's timing hub. This is a simulation model, not a trained ML model.
- Modelled environmental / economic impact with explicit assumptions.
"""

from __future__ import annotations

import heapq
import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.coimbatore_network import CORRIDORS, STOP_BY_ID, TOTAL_FLEET

DONOR_SAFE_LOAD = 0.90  # a route may only give up buses if its projected load stays <= 90%
TARGET_LOAD = 0.85

IMPACT_ASSUMPTIONS: List[Dict[str, Any]] = [
    {"key": "peak_hour_equivalents", "label": "Peak-hour equivalents per day", "value": 3.5, "unit": "h/day",
     "note": "Scenario-hour results are scaled to a day by assuming 3.5 hours of similar demand."},
    {"key": "avg_trip_km", "label": "Average trip length", "value": 7.0, "unit": "km",
     "note": "Typical intra-city bus trip length assumed for Coimbatore."},
    {"key": "private_mode_kgco2_pkm", "label": "Private-mode emission factor", "value": 0.11, "unit": "kg CO₂/passenger-km",
     "note": "Blend of two-wheeler and auto-rickshaw trips that riders left behind would otherwise take."},
    {"key": "bus_kgco2_pkm", "label": "Bus emission factor (marginal)", "value": 0.015, "unit": "kg CO₂/passenger-km",
     "note": "Marginal emissions of carrying one more rider on an already-running bus."},
    {"key": "kgco2_per_litre", "label": "CO₂ per litre of fuel", "value": 2.68, "unit": "kg/L",
     "note": "Diesel combustion factor used to express CO₂ as fuel-equivalent litres."},
    {"key": "fuel_price_inr", "label": "Fuel price", "value": 96.0, "unit": "₹/L", "note": "Approximate retail price."},
    {"key": "value_of_time_inr", "label": "Value of passenger time", "value": 55.0, "unit": "₹/hour",
     "note": "Planning assumption for valuing waiting-time savings."},
    {"key": "operating_days", "label": "Operating days per year", "value": 300, "unit": "days", "note": "Weekdays plus Saturdays."},
]
_A = {a["key"]: a["value"] for a in IMPACT_ASSUMPTIONS}


def classify_status(load_factor_pct: float) -> str:
    if load_factor_pct < 35.0:
        return "underutilized"
    if load_factor_pct < 85.0:
        return "healthy"
    if load_factor_pct <= 100.0:
        return "near-capacity"
    return "over-capacity"


# --------------------------------------------------------------------------- headway simulation
def simulate_headways(
    n_buses: int,
    round_trip_min: float,
    travel_cv: float,
    load_ratio: float,
    holding: bool,
    seed: int,
    n_stops: int = 10,
    n_laps: int = 4,
    warmup_laps: int = 1,
    n_replications: int = 6,
) -> Dict[str, float]:
    """Discrete-event Monte Carlo simulation of a 3-hour peak operating window (16 replications).

    Each replication simulates buses circulating for `n_laps` round trips (calibrated so mean cycle time
    equals `round_trip_min` at nominal load, representing terminal recovery between peak periods rather than
    unbounded 24-hour drift). Run time per segment is lognormal (CV = travel_cv) and boarding dwell grows
    with the headway ahead of each bus, producing positive-feedback bus bunching. With threshold holding
    enabled, early departures at the timing hub (`stop 0`) are held toward 85% of scheduled headway.
    """
    n = max(1, int(n_buses))
    target_h = round_trip_min / n
    seg_mean = (round_trip_min * 0.84) / n_stops
    dwell_base = (round_trip_min * 0.16 / n_stops) * float(np.clip(0.7 + 0.3 * load_ratio, 0.65, 1.25))
    max_hold = min(0.45 * target_h, 2.5)
    sigma = math.sqrt(math.log(1.0 + min(travel_cv, 0.65) ** 2))
    rng = np.random.default_rng(seed)

    hub_headways: List[float] = []
    holds: List[float] = []

    for _rep in range(n_replications):
        travel = seg_mean * rng.lognormal(-0.5 * sigma ** 2, sigma, size=(n_laps, n, n_stops))
        last_dep = np.full(n_stops, np.nan)
        pq: List[tuple[float, int, int, int, int]] = []
        seq = 0
        for i in range(n):
            # Initial dispatch jitter into the peak window
            jitter = float(rng.normal(0.0, 0.08 * target_h))
            heapq.heappush(pq, (max(0.0, i * target_h + jitter), seq, i, 0, 0))
            seq += 1

        while pq:
            arr_t, _, bus_i, s, lap = heapq.heappop(pq)
            prev = last_dep[s]
            h_front = target_h if np.isnan(prev) else max(0.05, arr_t - prev)
            dwell = dwell_base * min(2.0, 0.45 + 0.55 * (h_front / target_h))
            dep = arr_t + dwell
            if not np.isnan(prev):
                dep = max(dep, prev + 0.12)
                if s == 0:
                    hold = 0.0
                    if holding:
                        hold = float(np.clip((prev + 0.85 * target_h) - dep, 0.0, max_hold))
                        dep += hold
                    if lap >= warmup_laps:
                        hub_headways.append(dep - prev)
                        if holding:
                            holds.append(hold)
            last_dep[s] = dep

            next_t = dep + float(travel[lap, bus_i, s])
            next_s = (s + 1) % n_stops
            next_lap = lap + (1 if next_s == 0 else 0)
            if next_lap < n_laps:
                heapq.heappush(pq, (next_t, seq, bus_i, next_s, next_lap))
                seq += 1

    hw = np.array(hub_headways) if hub_headways else np.array([target_h])
    mean_h = float(hw.mean())
    return {
        "scheduled_headway_min": round(target_h, 2),
        "mean_headway_min": round(mean_h, 2),
        "headway_cv": round(float(hw.std() / max(mean_h, 1e-9)), 3),
        "expected_wait_min": round(float((hw ** 2).mean() / (2.0 * max(mean_h, 1e-9))), 2),
        "bunching_pct": round(100.0 * float(np.mean(hw < 0.5 * target_h)), 1),
        "mean_hold_sec": round(60.0 * float(np.mean(holds)) if holds else 0.0, 0),
        "max_hold_sec": round(60.0 * max_hold, 0),
    }


# --------------------------------------------------------------------------- allocation helpers
def _min_service(equity_guard: bool) -> List[int]:
    return [c["min_bus_count"] if equity_guard else 1 for c in CORRIDORS]


def _donor_floor(demand: int, cap: int, base: int, min_service: int) -> int:
    """Lowest bus count a route may be reduced to.

    A route can only donate if it stays at or below DONOR_SAFE_LOAD afterwards. Routes that are already
    above that load keep at least their current fleet (they can never be silent donors).
    """
    safe = math.ceil(demand / max(cap * DONOR_SAFE_LOAD, 1e-9))
    return max(min_service, min(base, safe))


def validate_allocation(before: List[int], after: List[int], demands: List[int], equity_guard: bool) -> Dict[str, Any]:
    caps = [c["capacity_per_bus"] for c in CORRIDORS]
    mins = _min_service(equity_guard)
    min_viol = [CORRIDORS[i]["id"] for i in range(len(after)) if after[i] < mins[i]]
    donor_viol = [
        CORRIDORS[i]["id"]
        for i in range(len(after))
        if after[i] < before[i] and demands[i] / max(after[i] * caps[i], 1) > DONOR_SAFE_LOAD + 1e-9
    ]
    fleet_ok = sum(after) == sum(before) == TOTAL_FLEET
    return {
        "fleet_conserved": fleet_ok,
        "min_service_ok": not min_viol,
        "min_service_violations": min_viol,
        "donor_safety_ok": not donor_viol,
        "donor_safety_violations": donor_viol,
        "all_constraints_ok": fleet_ok and not min_viol and not donor_viol,
    }


def _total_overload(buses: List[int], demands: List[int]) -> float:
    return float(sum(max(0.0, demands[i] - buses[i] * CORRIDORS[i]["capacity_per_bus"]) for i in range(len(buses))))


def _solve_greedy_baseline(demands: List[int], equity_guard: bool) -> Dict[str, Any]:
    """Greedy: repeatedly move one bus from the least-loaded eligible donor to the most-loaded route."""
    buses = [c["bus_count"] for c in CORRIDORS]
    caps = [c["capacity_per_bus"] for c in CORRIDORS]
    floors = [_donor_floor(demands[i], caps[i], buses[i], _min_service(equity_guard)[i]) for i in range(len(buses))]
    for _ in range(TOTAL_FLEET):
        loads = [demands[i] / max(buses[i] * caps[i], 1) for i in range(len(buses))]
        target = int(np.argmax(loads))
        if loads[target] <= 1.0:
            break
        donors = [j for j in range(len(buses)) if j != target and buses[j] - 1 >= floors[j]]
        if not donors:
            break
        donor = min(donors, key=lambda j: demands[j] / max((buses[j] - 1) * caps[j], 1))
        buses[donor] -= 1
        buses[target] += 1
    return {"buses": buses, "total_overload": round(_total_overload(buses, demands), 1)}


def _match_transfers(before: List[int], after: List[int], demands: List[int], validation: Dict[str, Any]) -> List[Dict[str, Any]]:
    donors = [[i, before[i] - after[i]] for i in range(len(before)) if before[i] > after[i]]
    receivers = [[i, after[i] - before[i]] for i in range(len(before)) if after[i] > before[i]]
    transfers: List[Dict[str, Any]] = []
    d_ptr = r_ptr = 0
    while d_ptr < len(donors) and r_ptr < len(receivers):
        di, d_amt = donors[d_ptr]
        ri, r_amt = receivers[r_ptr]
        move = min(d_amt, r_amt)
        cf, ct = CORRIDORS[di], CORRIDORS[ri]
        lf_to_before = demands[ri] / max(before[ri] * ct["capacity_per_bus"], 1) * 100.0
        lf_to_after = demands[ri] / max(after[ri] * ct["capacity_per_bus"], 1) * 100.0
        lf_from_after = demands[di] / max(after[di] * cf["capacity_per_bus"], 1) * 100.0
        donor_ok = cf["id"] not in validation["donor_safety_violations"]
        min_ok = cf["id"] not in validation["min_service_violations"]
        transfers.append({
            "from_route_id": cf["id"],
            "from_route_name": cf["short_name"],
            "to_route_id": ct["id"],
            "to_route_name": ct["short_name"],
            "buses": int(move),
            "donor_load_after_pct": round(lf_from_after, 1),
            "receiver_load_before_pct": round(lf_to_before, 1),
            "receiver_load_after_pct": round(lf_to_after, 1),
            "donor_safety_ok": donor_ok,
            "min_service_ok": min_ok,
            "equity_protected": donor_ok and min_ok,
            "reason": (
                f"{ct['short_name']} is forecast at {lf_to_before:.0f}% load. {cf['short_name']} keeps "
                f"{after[di]} buses (minimum {_min_service(True)[di]}) and stays at {lf_from_after:.0f}% load."
            ),
        })
        donors[d_ptr][1] -= move
        receivers[r_ptr][1] -= move
        if donors[d_ptr][1] == 0:
            d_ptr += 1
        if receivers[r_ptr][1] == 0:
            r_ptr += 1
    return transfers


# --------------------------------------------------------------------------- main entry
def optimize_fleet(
    predictions: List[Dict[str, Any]],
    equity_weight: float = 0.6,
    equity_guard: bool = True,
    traffic_level: str = "moderate",
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    n = len(CORRIDORS)
    demands = [int(p["predicted_demand"]) for p in predictions]
    base = [c["bus_count"] for c in CORRIDORS]
    caps = [c["capacity_per_bus"] for c in CORRIDORS]
    mins = _min_service(equity_guard)
    eqw = [c["equity_weight"] for c in CORRIDORS]

    # Variables: x (buses, integer), o (overload pax), u (pax above 85% target), dp/dm (|x - base|)
    c_vec = np.zeros(5 * n)
    for i in range(n):
        c_vec[n + i] = 100.0 + 85.0 * equity_weight * eqw[i]
        c_vec[2 * n + i] = 14.0 + 10.0 * equity_weight * eqw[i]
        c_vec[3 * n + i] = 2.0
        c_vec[4 * n + i] = 2.0
    integrality = np.zeros(5 * n, dtype=int)
    integrality[:n] = 1
    ub = np.full(5 * n, np.inf)
    ub[:n] = TOTAL_FLEET

    def bounds(strict: bool) -> Bounds:
        lb = np.zeros(5 * n)
        for i in range(n):
            lb[i] = _donor_floor(demands[i], caps[i], base[i], mins[i]) if strict else mins[i]
        return Bounds(lb, ub)

    A_fleet = np.zeros((1, 5 * n)); A_fleet[0, :n] = 1.0
    A_ov = np.zeros((n, 5 * n)); A_tg = np.zeros((n, 5 * n)); A_tr = np.zeros((n, 5 * n))
    for i in range(n):
        A_ov[i, i] = caps[i]; A_ov[i, n + i] = 1.0
        A_tg[i, i] = TARGET_LOAD * caps[i]; A_tg[i, 2 * n + i] = 1.0
        A_tr[i, i] = 1.0; A_tr[i, 3 * n + i] = -1.0; A_tr[i, 4 * n + i] = 1.0
    d = np.array(demands, dtype=float)
    constraints = [
        LinearConstraint(A_fleet, TOTAL_FLEET, TOTAL_FLEET),
        LinearConstraint(A_ov, d, np.inf),
        LinearConstraint(A_tg, d, np.inf),
        LinearConstraint(A_tr, np.array(base, float), np.array(base, float)),
    ]

    relaxed = False
    res = milp(c=c_vec, integrality=integrality, bounds=bounds(True), constraints=constraints)
    if not (res.success and res.x is not None):
        relaxed = True
        res = milp(c=c_vec, integrality=integrality, bounds=bounds(False), constraints=constraints)
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    if res.success and res.x is not None:
        after = [int(round(res.x[i])) for i in range(n)]
        status = "OPTIMAL_RELAXED" if relaxed else "OPTIMAL"
        objective = round(float(res.fun), 2)
        mip_gap = float(getattr(res, "mip_gap", 0.0) or 0.0)
    else:
        after = list(base)
        status = "NO_SOLUTION_KEPT_BASELINE"
        objective = None
        mip_gap = None

    validation = validate_allocation(base, after, demands, equity_guard)
    if status.startswith("OPTIMAL") and not validation["all_constraints_ok"]:
        status = "SOLVED_CONSTRAINTS_VIOLATED"
    greedy = _solve_greedy_baseline(demands, equity_guard)
    greedy_validation = validate_allocation(base, greedy["buses"], demands, equity_guard)
    transfers = _match_transfers(base, after, demands, validation)

    travel_cv = {"low": 0.12, "moderate": 0.22, "heavy": 0.34}.get(traffic_level, 0.22)
    corridor_results: List[Dict[str, Any]] = []
    headway_results: List[Dict[str, Any]] = []
    ov_b = ov_a = wait_b_w = wait_a_w = bunch_b = bunch_a = 0.0
    for i, c in enumerate(CORRIDORS):
        dm = demands[i]
        cap_b, cap_a = base[i] * caps[i], after[i] * caps[i]
        lf_b, lf_a = round(dm / max(cap_b, 1) * 100.0, 1), round(dm / max(cap_a, 1) * 100.0, 1)
        cv = travel_cv * c["narrow_road_factor"]
        sim_b = simulate_headways(base[i], c["round_trip_min"], cv, lf_b / 100.0, False, seed=100 + i)
        sim_a_alloc = simulate_headways(after[i], c["round_trip_min"], cv, lf_a / 100.0, False, seed=100 + i)
        sim_a = simulate_headways(after[i], c["round_trip_min"], cv, lf_a / 100.0, True, seed=100 + i)
        hub = STOP_BY_ID[c["timing_hub"]]
        headway_results.append({
            "route_id": c["id"],
            "route_name": c["short_name"],
            "timing_hub_id": hub["id"],
            "timing_hub_name": hub["name"],
            "travel_time_cv": round(cv, 3),
            "scheduled_headway_before_min": sim_b["scheduled_headway_min"],
            "scheduled_headway_after_min": sim_a["scheduled_headway_min"],
            "headway_cv_before": sim_b["headway_cv"],
            "headway_cv_after_realloc": sim_a_alloc["headway_cv"],
            "headway_cv_after": sim_a["headway_cv"],
            "bunching_pct_before": sim_b["bunching_pct"],
            "bunching_pct_after": sim_a["bunching_pct"],
            "wait_before_min": sim_b["expected_wait_min"],
            "wait_after_realloc_min": sim_a_alloc["expected_wait_min"],
            "wait_after_min": sim_a["expected_wait_min"],
            "recommended_hold_sec": int(sim_a["mean_hold_sec"]),
            "max_hold_sec": int(sim_a["max_hold_sec"]),
            "wait_time_saved_min": round(max(0.0, sim_b["expected_wait_min"] - sim_a["expected_wait_min"]), 2),
        })
        ov_b += max(0.0, dm - cap_b)
        ov_a += max(0.0, dm - cap_a)
        wait_b_w += sim_b["expected_wait_min"] * dm
        wait_a_w += sim_a["expected_wait_min"] * dm
        bunch_b += sim_b["bunching_pct"]
        bunch_a += sim_a["bunching_pct"]
        p = predictions[i]
        corridor_results.append({
            "route_id": c["id"], "route_name": c["name"], "short_name": c["short_name"],
            "road_name": c["road_name"], "color": c["color"],
            "predicted_demand": dm, "xgb_prediction": p["xgb_prediction"], "lgbm_prediction": p["lgbm_prediction"],
            "lower_90": p["lower_90"], "upper_90": p["upper_90"],
            "avg_speed_kmph": p["avg_speed_kmph"], "traffic_index": p["traffic_index"],
            "bus_count_before": base[i], "bus_count_after": after[i], "min_bus_count": mins[i],
            "donor_floor": _donor_floor(dm, caps[i], base[i], mins[i]),
            "capacity_before": cap_b, "capacity_after": cap_a,
            "load_factor_before": lf_b, "load_factor_after": lf_a,
            "status_before": classify_status(lf_b), "status_after": classify_status(lf_a),
            "excess_before": int(max(0, dm - cap_b)), "excess_after": int(max(0, dm - cap_a)),
            "headway_before_min": sim_b["scheduled_headway_min"], "headway_after_min": sim_a["scheduled_headway_min"],
            "wait_before_min": sim_b["expected_wait_min"], "wait_after_min": sim_a["expected_wait_min"],
            "equity_weight": c["equity_weight"], "equity_floor_met": after[i] >= mins[i],
            "shap": p["shap"],
        })

    total_d = sum(demands)
    avg_wait_b = round(wait_b_w / max(total_d, 1), 2)
    avg_wait_a = round(wait_a_w / max(total_d, 1), 2)

    # ---- modelled impact (all estimates; see IMPACT_ASSUMPTIONS)
    phe = _A["peak_hour_equivalents"]
    riders_retained_day = max(0.0, (ov_b - ov_a) * phe)
    co2_per_trip = (_A["private_mode_kgco2_pkm"] - _A["bus_kgco2_pkm"]) * _A["avg_trip_km"]
    co2_day = round(riders_retained_day * co2_per_trip, 1)
    fuel_l_day = round(co2_day / _A["kgco2_per_litre"], 1)
    pax_hours_day = round(max(0.0, (avg_wait_b - avg_wait_a) / 60.0 * total_d * phe), 1)
    annual_lakhs = round((fuel_l_day * _A["fuel_price_inr"] + pax_hours_day * _A["value_of_time_inr"]) * _A["operating_days"] / 1e5, 2)

    def metrics(buses: List[int], overload: float, wait: float, bunch: float, rows_key: str) -> Dict[str, Any]:
        cap = sum(buses[i] * caps[i] for i in range(n))
        return {
            "total_buses": sum(buses),
            "total_predicted_passengers": total_d,
            "total_capacity": cap,
            "network_load_factor": round(total_d / max(cap, 1) * 100.0, 1),
            "over_capacity_count": sum(1 for r in corridor_results if r[rows_key] > 100.0),
            "underutilized_count": sum(1 for r in corridor_results if r[rows_key] < 35.0),
            "avg_wait_min": wait,
            "avg_bunching_risk_pct": round(bunch / n, 1),
            "total_excess_passengers": int(overload),
        }

    return {
        "corridors": corridor_results,
        "bus_transfers": transfers,
        "bunching_controls": headway_results,
        "headway_model": {
            "kind": "Monte Carlo simulation (not a trained ML model)",
            "description": (
                "Buses circulate on each corridor with lognormal run-time noise whose spread grows with traffic. "
                "Dwell time grows with the gap to the bus in front, which reproduces bunching. Holding keeps a bus at "
                "its timing hub until 85% of the scheduled headway has passed (capped at half a headway, max 3 min)."
            ),
            "wait_formula": "Expected wait = E[H²] / (2·E[H]) for passengers arriving at random",
            "bunching_definition": "Share of hub headways shorter than half the scheduled headway",
        },
        "solver": {
            "engine": "SciPy HiGHS MILP",
            "status": status,
            "constraints_relaxed": relaxed,
            "relaxation_note": "Donor-safety bounds were relaxed to find a feasible plan." if relaxed else None,
            "objective_value": objective,
            "mip_gap": mip_gap,
            "solve_time_ms": solve_ms,
            "total_fleet_before": sum(base),
            "total_fleet_after": sum(after),
            "fleet_conserved": validation["fleet_conserved"],
            "validation": validation,
            "equity_guard_enabled": equity_guard,
            "equity_weight": equity_weight,
            "milp_total_overload": round(ov_a, 1),
            "greedy_total_overload": greedy["total_overload"],
            "greedy_allocation": dict(zip([c["id"] for c in CORRIDORS], greedy["buses"])),
            "greedy_constraints_ok": greedy_validation["all_constraints_ok"],
            "comparison_criterion": (
                "Riders above 100% capacity after reallocation. Both methods use the same forecast, fleet size, "
                "minimum-service and donor-safety limits. MILP also weighs equity and the 85% comfort target, so "
                "it can trade a little overload for fairness."
            ),
            "overload_reduction_vs_baseline_pct": round((ov_b - ov_a) / ov_b * 100.0, 1) if ov_b > 0 else 0.0,
            "milp_beats_or_matches_greedy": ov_a <= greedy["total_overload"] + 0.01,
            "donor_safe_load_pct": DONOR_SAFE_LOAD * 100,
        },
        "before_metrics": metrics(base, ov_b, avg_wait_b, bunch_b, "load_factor_before"),
        "after_metrics": metrics(after, ov_a, avg_wait_a, bunch_a, "load_factor_after"),
        "carbon_roi": {
            "is_estimate": True,
            "co2_saved_kg_day": co2_day,
            "fuel_saved_liters_day": fuel_l_day,
            "passenger_hours_saved_day": pax_hours_day,
            "annual_savings_inr_lakhs": annual_lakhs,
            "riders_retained_day": round(riders_retained_day, 1),
            "assumptions": IMPACT_ASSUMPTIONS,
            "formulas": [
                "Riders retained/day = (overload before − overload after) × peak-hour equivalents",
                "CO₂/day = riders retained × trip km × (private-mode factor − bus factor)",
                "Fuel-equivalent litres = CO₂ ÷ 2.68 kg/L",
                "Passenger-hours/day = (avg wait before − after) ÷ 60 × riders in scenario hour × peak-hour equivalents",
                "Annual benefit = (fuel litres × fuel price + passenger-hours × value of time) × operating days",
            ],
        },
    }
