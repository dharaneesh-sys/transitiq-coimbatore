"""Operations Research Engine: SciPy HiGHS MILP Fleet Optimizer, Greedy Baseline, Bus-Bunching Control, Carbon ROI."""

from __future__ import annotations

import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.coimbatore_network import CORRIDORS, STOP_BY_ID, TOTAL_FLEET


def classify_status(load_factor_pct: float) -> str:
    if load_factor_pct < 35.0:
        return "underutilized"
    if load_factor_pct < 85.0:
        return "healthy"
    if load_factor_pct <= 100.0:
        return "near-capacity"
    return "over-capacity"


def _solve_greedy_baseline(
    demands: List[int],
    equity_guard: bool,
) -> Dict[str, Any]:
    """Simple greedy donor-to-receiver heuristic for live MILP optimality comparison."""
    buses = [c["bus_count"] for c in CORRIDORS]
    mins = [c["min_bus_count"] if equity_guard else max(1, c["min_bus_count"] - 1) for c in CORRIDORS]
    caps = [c["capacity_per_bus"] for c in CORRIDORS]

    for _ in range(12):
        # Find highest load factor corridor above 95%
        loads = [demands[i] / max(buses[i] * caps[i], 1) for i in range(len(CORRIDORS))]
        target_idx = int(np.argmax(loads))
        if loads[target_idx] <= 0.95:
            break
        # Find lowest load factor donor above min
        donor_idx = None
        best_donor_load = 1e9
        for j in range(len(CORRIDORS)):
            if j == target_idx or buses[j] - 1 < mins[j]:
                continue
            post_load = demands[j] / max((buses[j] - 1) * caps[j], 1)
            if post_load <= 0.92 and post_load < best_donor_load:
                best_donor_load = post_load
                donor_idx = j
        if donor_idx is None:
            break
        buses[donor_idx] -= 1
        buses[target_idx] += 1

    overload = sum(max(0.0, demands[i] - buses[i] * caps[i]) for i in range(len(CORRIDORS)))
    target_gap = sum(max(0.0, demands[i] - 0.85 * buses[i] * caps[i]) for i in range(len(CORRIDORS)))
    return {
        "buses": buses,
        "total_overload": round(overload, 1),
        "total_target_gap": round(target_gap, 1),
    }


def _match_transfers(before: List[int], after: List[int], demands: List[int]) -> List[Dict[str, Any]]:
    donors = [[i, before[i] - after[i]] for i in range(len(before)) if before[i] > after[i]]
    receivers = [[i, after[i] - before[i]] for i in range(len(before)) if after[i] > before[i]]
    transfers: List[Dict[str, Any]] = []

    d_ptr = 0
    r_ptr = 0
    while d_ptr < len(donors) and r_ptr < len(receivers):
        di, d_amt = donors[d_ptr]
        ri, r_amt = receivers[r_ptr]
        move = min(d_amt, r_amt)
        c_from = CORRIDORS[di]
        c_to = CORRIDORS[ri]
        load_before_to = (demands[ri] / max(before[ri] * c_to["capacity_per_bus"], 1)) * 100.0
        load_after_from = (demands[di] / max(after[di] * c_from["capacity_per_bus"], 1)) * 100.0
        transfers.append({
            "from_route_id": c_from["id"],
            "from_route_name": c_from["short_name"],
            "to_route_id": c_to["id"],
            "to_route_name": c_to["short_name"],
            "buses": int(move),
            "equity_protected": after[di] >= c_from["min_bus_count"],
            "reason": (
                f"{c_to['id']} forecast load was {load_before_to:.0f}%. "
                f"{c_from['id']} retains {after[di]} buses (min {c_from['min_bus_count']}) "
                f"at {load_after_from:.0f}% projected load."
            ),
        })
        donors[d_ptr][1] -= move
        receivers[r_ptr][1] -= move
        if donors[d_ptr][1] == 0:
            d_ptr += 1
        if receivers[r_ptr][1] == 0:
            r_ptr += 1
    return transfers


def optimize_fleet(
    predictions: List[Dict[str, Any]],
    equity_weight: float = 0.6,
    equity_guard: bool = True,
    traffic_level: str = "moderate",
) -> Dict[str, Any]:
    """Solve global optimal integer fleet allocation via SciPy HiGHS MILP."""
    t0 = time.perf_counter()
    n = len(CORRIDORS)
    demands = [int(p["predicted_demand"]) for p in predictions]
    base_buses = [c["bus_count"] for c in CORRIDORS]
    caps = [c["capacity_per_bus"] for c in CORRIDORS]
    mins = [c["min_bus_count"] if equity_guard else 1 for c in CORRIDORS]
    eq_weights = [c["equity_weight"] for c in CORRIDORS]

    # Decision variables layout (5*n):
    # [x_0..x_{n-1}, o_0..o_{n-1}, u_0..u_{n-1}, dp_0..dp_{n-1}, dm_0..dm_{n-1}]
    # x_i: integer buses assigned
    # o_i: overload pax above 100% capacity
    # u_i: target gap pax above 85% target load
    # dp_i, dm_i: positive/negative bus delta from baseline (|x_i - b_i|)
    c_vec = np.zeros(5 * n, dtype=float)
    for i in range(n):
        c_vec[n + i] = 100.0 + 85.0 * equity_weight * eq_weights[i]  # overload penalty
        c_vec[2 * n + i] = 14.0 + 10.0 * equity_weight * eq_weights[i]  # 85% target gap penalty
        c_vec[3 * n + i] = 2.0  # transfer cost (deadhead)
        c_vec[4 * n + i] = 2.0

    integrality = np.zeros(5 * n, dtype=int)
    integrality[:n] = 1  # x_i strictly integer

    lb = np.zeros(5 * n, dtype=float)
    ub = np.full(5 * n, np.inf, dtype=float)
    for i in range(n):
        lb[i] = mins[i]
        ub[i] = TOTAL_FLEET - sum(mins) + mins[i]
        # Protect donor routes from exceeding safe threshold if possible
        safe_donor_min = math.ceil(demands[i] / max(caps[i] * 0.90, 1.0))
        if base_buses[i] > safe_donor_min:
            lb[i] = max(lb[i], min(base_buses[i], safe_donor_min))

    constraints: List[LinearConstraint] = []

    # 1. Hard fleet conservation: sum(x_i) == TOTAL_FLEET
    A_fleet = np.zeros((1, 5 * n))
    A_fleet[0, :n] = 1.0
    constraints.append(LinearConstraint(A_fleet, TOTAL_FLEET, TOTAL_FLEET))

    # 2. Overload definition: C_i * x_i + o_i >= D_i
    A_ov = np.zeros((n, 5 * n))
    for i in range(n):
        A_ov[i, i] = caps[i]
        A_ov[i, n + i] = 1.0
    constraints.append(LinearConstraint(A_ov, np.array(demands, dtype=float), np.full(n, np.inf)))

    # 3. 85% target load gap: 0.85 * C_i * x_i + u_i >= D_i
    A_tg = np.zeros((n, 5 * n))
    for i in range(n):
        A_tg[i, i] = 0.85 * caps[i]
        A_tg[i, 2 * n + i] = 1.0
    constraints.append(LinearConstraint(A_tg, np.array(demands, dtype=float), np.full(n, np.inf)))

    # 4. Transfer linearization: x_i - dp_i + dm_i == b_i
    A_tr = np.zeros((n, 5 * n))
    for i in range(n):
        A_tr[i, i] = 1.0
        A_tr[i, 3 * n + i] = -1.0
        A_tr[i, 4 * n + i] = 1.0
    constraints.append(LinearConstraint(A_tr, np.array(base_buses, dtype=float), np.array(base_buses, dtype=float)))

    res = milp(c=c_vec, integrality=integrality, bounds=Bounds(lb, ub), constraints=constraints)
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    if res.success and res.x is not None:
        after_buses = [int(round(res.x[i])) for i in range(n)]
        solver_status = "OPTIMAL"
    else:
        # Fallback to relaxed solve without safe_donor_min if tight surge made bounds infeasible
        lb_relaxed = np.zeros(5 * n, dtype=float)
        for i in range(n):
            lb_relaxed[i] = mins[i]
        res2 = milp(c=c_vec, integrality=integrality, bounds=Bounds(lb_relaxed, ub), constraints=constraints)
        solve_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        if res2.success and res2.x is not None:
            after_buses = [int(round(res2.x[i])) for i in range(n)]
            solver_status = "OPTIMAL"
        else:
            after_buses = list(base_buses)
            solver_status = "FEASIBLE_FALLBACK"

    greedy = _solve_greedy_baseline(demands, equity_guard)
    transfers = _match_transfers(base_buses, after_buses, demands)

    # Traffic volatility for bus-bunching prediction
    traffic_vol = {"low": 0.14, "moderate": 0.28, "heavy": 0.46}.get(traffic_level, 0.28)

    corridor_results: List[Dict[str, Any]] = []
    bunching_controls: List[Dict[str, Any]] = []
    before_overload_total = 0.0
    after_overload_total = 0.0
    before_wait_sum = 0.0
    after_wait_sum = 0.0
    before_bunching_sum = 0.0
    after_bunching_sum = 0.0

    for i, c in enumerate(CORRIDORS):
        d = demands[i]
        cap_b = base_buses[i] * caps[i]
        cap_a = after_buses[i] * caps[i]
        lf_b = round((d / max(cap_b, 1)) * 100.0, 1)
        lf_a = round((d / max(cap_a, 1)) * 100.0, 1)

        headway_b = round(c["round_trip_min"] / max(base_buses[i], 1), 1)
        headway_a = round(c["round_trip_min"] / max(after_buses[i], 1), 1)

        # Effective wait time includes headway irregularity penalty (Kingman / Welding formula: W = H/2 * (1 + CV^2))
        cv_before = min(0.85, traffic_vol * c["narrow_road_factor"] * (0.75 + 0.45 * min(lf_b / 100.0, 1.5)))
        wait_b = round((headway_b / 2.0) * (1.0 + cv_before ** 2), 1)

        # Holding controller damps headway variance by ~58% at corridor timing hub
        bunch_risk_before = round(float(np.clip(cv_before * 115.0, 8.0, 96.0)), 1)
        hold_sec = int(round(np.clip((cv_before - 0.14) * headway_a * 22.0, 0.0, 150.0)))
        cv_after = max(0.10, cv_before * (0.44 if hold_sec > 0 else 0.78))
        wait_a = round((headway_a / 2.0) * (1.0 + cv_after ** 2), 1)
        bunch_risk_after = round(float(np.clip(cv_after * 100.0, 5.0, 48.0)), 1)

        ov_b = max(0.0, d - cap_b)
        ov_a = max(0.0, d - cap_a)
        before_overload_total += ov_b
        after_overload_total += ov_a
        before_wait_sum += wait_b * d
        after_wait_sum += wait_a * d
        before_bunching_sum += bunch_risk_before
        after_bunching_sum += bunch_risk_after

        hub = STOP_BY_ID[c["timing_hub"]]
        bunching_controls.append({
            "route_id": c["id"],
            "route_name": c["short_name"],
            "timing_hub_id": hub["id"],
            "timing_hub_name": hub["name"],
            "bunching_risk_before_pct": bunch_risk_before,
            "bunching_risk_after_pct": bunch_risk_after,
            "recommended_hold_sec": hold_sec,
            "headway_cv_before": round(cv_before, 2),
            "headway_cv_after": round(cv_after, 2),
            "wait_time_saved_min": round(max(0.0, wait_b - wait_a), 1),
        })

        corridor_results.append({
            "route_id": c["id"],
            "route_name": c["name"],
            "short_name": c["short_name"],
            "road_name": c["road_name"],
            "color": c["color"],
            "predicted_demand": d,
            "xgb_prediction": predictions[i]["xgb_prediction"],
            "lgbm_prediction": predictions[i]["lgbm_prediction"],
            "lower_90": predictions[i]["lower_90"],
            "upper_90": predictions[i]["upper_90"],
            "avg_speed_kmph": predictions[i]["avg_speed_kmph"],
            "traffic_index": predictions[i]["traffic_index"],
            "bus_count_before": base_buses[i],
            "bus_count_after": after_buses[i],
            "min_bus_count": c["min_bus_count"],
            "capacity_before": cap_b,
            "capacity_after": cap_a,
            "load_factor_before": lf_b,
            "load_factor_after": lf_a,
            "status_before": classify_status(lf_b),
            "status_after": classify_status(lf_a),
            "excess_before": int(ov_b),
            "excess_after": int(ov_a),
            "headway_before_min": headway_b,
            "headway_after_min": headway_a,
            "wait_before_min": wait_b,
            "wait_after_min": wait_a,
            "equity_weight": c["equity_weight"],
            "equity_floor_met": after_buses[i] >= c["min_bus_count"],
            "shap": predictions[i]["shap"],
        })

    total_demand = sum(demands)
    total_cap_b = sum(base_buses[i] * caps[i] for i in range(n))
    total_cap_a = sum(after_buses[i] * caps[i] for i in range(n))
    avg_wait_b = round(before_wait_sum / max(total_demand, 1), 1)
    avg_wait_a = round(after_wait_sum / max(total_demand, 1), 1)

    # Smart City Carbon & Municipal ROI Ledger
    # Assumes 4 peak hours/day equivalent; each prevented abandoned rider avoids ~0.62 kg CO2 (auto/car trip)
    prevented_abandoned_daily = max(0.0, (before_overload_total - after_overload_total) * 3.5)
    # Better wait reliability shifts additional marginal riders + cuts idle bunching fuel
    pax_hours_saved_daily = max(0.0, ((avg_wait_b - avg_wait_a) / 60.0) * total_demand * 3.5)
    co2_saved_kg_day = round(prevented_abandoned_daily * 0.62 + (before_bunching_sum - after_bunching_sum) * 0.9, 1)
    fuel_saved_l_day = round(co2_saved_kg_day / 2.68, 1)
    annual_savings_inr_lakhs = round(((fuel_saved_l_day * 96.0 + pax_hours_saved_daily * 55.0) * 300.0) / 100000.0, 2)

    return {
        "corridors": corridor_results,
        "bus_transfers": transfers,
        "bunching_controls": bunching_controls,
        "solver": {
            "engine": "SciPy HiGHS MILP",
            "status": solver_status,
            "solve_time_ms": solve_ms,
            "total_fleet_before": sum(base_buses),
            "total_fleet_after": sum(after_buses),
            "fleet_conserved": sum(base_buses) == sum(after_buses),
            "equity_guard_enabled": equity_guard,
            "equity_weight": equity_weight,
            "milp_total_overload": round(after_overload_total, 1),
            "greedy_total_overload": greedy["total_overload"],
            "overload_reduction_vs_baseline_pct": round(
                ((before_overload_total - after_overload_total) / max(before_overload_total, 1.0)) * 100.0, 1
            ) if before_overload_total > 0 else 0.0,
            "milp_beats_or_matches_greedy": after_overload_total <= greedy["total_overload"] + 0.01,
        },
        "before_metrics": {
            "total_buses": sum(base_buses),
            "total_predicted_passengers": total_demand,
            "total_capacity": total_cap_b,
            "network_load_factor": round((total_demand / max(total_cap_b, 1)) * 100.0, 1),
            "over_capacity_count": sum(1 for r in corridor_results if r["load_factor_before"] > 100.0),
            "underutilized_count": sum(1 for r in corridor_results if r["load_factor_before"] < 35.0),
            "avg_wait_min": avg_wait_b,
            "avg_bunching_risk_pct": round(before_bunching_sum / n, 1),
            "total_excess_passengers": int(before_overload_total),
        },
        "after_metrics": {
            "total_buses": sum(after_buses),
            "total_predicted_passengers": total_demand,
            "total_capacity": total_cap_a,
            "network_load_factor": round((total_demand / max(total_cap_a, 1)) * 100.0, 1),
            "over_capacity_count": sum(1 for r in corridor_results if r["load_factor_after"] > 100.0),
            "underutilized_count": sum(1 for r in corridor_results if r["load_factor_after"] < 35.0),
            "avg_wait_min": avg_wait_a,
            "avg_bunching_risk_pct": round(after_bunching_sum / n, 1),
            "total_excess_passengers": int(after_overload_total),
        },
        "carbon_roi": {
            "co2_saved_kg_day": co2_saved_kg_day,
            "fuel_saved_liters_day": fuel_saved_l_day,
            "passenger_hours_saved_day": round(pax_hours_saved_daily, 1),
            "annual_savings_inr_lakhs": annual_savings_inr_lakhs,
        },
    }
