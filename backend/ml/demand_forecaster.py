"""ML Demand Forecasting Engine: XGBoost + LightGBM ensemble, Ridge baseline, exact ensemble TreeSHAP.

All training data is SYNTHETIC (see data/dataset_generator.py). Metrics describe fit to the synthetic
holdout, not real-world TNSTC forecasting accuracy.
"""

from __future__ import annotations

import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from lightgbm import LGBMRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

ROOT = Path(__file__).resolve().parent
BACKEND_ROOT = ROOT.parent
sys.path.insert(0, str(BACKEND_ROOT))

from data.coimbatore_network import CORRIDORS
from data.dataset_generator import CSV_PATH, FEATURE_COLUMNS, generate_dataset

ARTIFACTS_DIR = ROOT / "artifacts"
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

MODEL_XGB_PATH = ARTIFACTS_DIR / "xgb_model.joblib"
MODEL_LGBM_PATH = ARTIFACTS_DIR / "lgbm_model.joblib"
MODEL_RIDGE_PATH = ARTIFACTS_DIR / "ridge_model.joblib"
METRICS_PATH = ARTIFACTS_DIR / "metrics_v2.joblib"

W_XGB = 0.55
W_LGBM = 0.45
PRED_FLOOR = 10.0
# Training data only contains event_intensity in [0.35, 1.0]; surge maps into that range and any
# surge beyond SURGE_IN_RANGE_PCT is applied as an explicit, disclosed post-model adjustment.
SURGE_IN_RANGE_PCT = 50.0
HISTORY_WINDOW_DAYS = 28

FEATURE_LABELS = {
    "route_idx": "Corridor identity",
    "hour_sin": "Time-of-day cycle",
    "hour_cos": "Time-of-day cycle",
    "dow_sin": "Day-of-week cycle",
    "dow_cos": "Day-of-week cycle",
    "is_weekend": "Weekend pattern",
    "is_peak": "Peak commute window",
    "rain_mm": "Rainfall",
    "traffic_index": "Traffic congestion index",
    "avg_speed_kmph": "Arterial speed",
    "event_intensity": "Event / shift surge",
    "lag_1h_demand": "Previous-hour demand",
    "lag_24h_demand": "Same hour, previous day",
    "lag_168h_demand": "Same hour, previous week",
    "rolling_3h_mean": "Rolling 3-hour demand",
}

SHAP_GROUPS = {
    "Time of day & peak": ["hour_sin", "hour_cos", "is_peak"],
    "Recent demand history": ["lag_1h_demand", "lag_24h_demand", "lag_168h_demand", "rolling_3h_mean"],
    "Traffic & road speed": ["traffic_index", "avg_speed_kmph"],
    "Rainfall": ["rain_mm"],
    "Event / shift surge": ["event_intensity"],
    "Corridor & weekday profile": ["route_idx", "dow_sin", "dow_cos", "is_weekend"],
}


def _eval_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 2),
        "rmse": round(float(math.sqrt(mean_squared_error(y_true, y_pred))), 2),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
        "mape": round(float(np.mean(np.abs((y_true - y_pred) / np.maximum(y_true, 1.0))) * 100.0), 2),
    }


def traffic_level_to_index(traffic_level: str, rain_mm: float, narrow_factor: float) -> Tuple[float, float]:
    """Map a scenario traffic level to the same traffic_index / speed relationship used in the generator."""
    base_map = {"low": 0.25, "moderate": 0.52, "heavy": 0.80}
    idx = base_map.get(traffic_level, 0.52)
    idx = float(np.clip(idx + 0.0045 * rain_mm + 0.07 * (narrow_factor - 1.0), 0.10, 0.98))
    speed = float(np.clip(38.0 * (1.0 - 0.68 * idx), 8.0, 40.0))
    return idx, speed


def surge_to_event(surge_pct: float) -> Tuple[float, float]:
    """Return (event_intensity within training range, post-model multiplier for surge beyond range)."""
    if surge_pct <= 0:
        return 0.0, 1.0
    in_range = min(surge_pct, SURGE_IN_RANGE_PCT)
    event = 0.35 + 0.65 * (in_range / SURGE_IN_RANGE_PCT)
    beyond = max(0.0, surge_pct - SURGE_IN_RANGE_PCT)
    return round(event, 4), 1.0 + beyond / 100.0


class DemandForecaster:
    def __init__(self) -> None:
        self.xgb_model: xgb.XGBRegressor | None = None
        self.lgbm_model: LGBMRegressor | None = None
        self.ridge_model: Ridge | None = None
        self.metrics_payload: Dict[str, Any] = {}
        self.df: pd.DataFrame | None = None
        self._history: Dict[Tuple[int, int, int], float] = {}
        self._load_or_train()

    # ------------------------------------------------------------------ data
    def _load_dataset(self) -> pd.DataFrame:
        if not CSV_PATH.exists():
            return generate_dataset()
        return pd.read_csv(CSV_PATH)

    def _build_history(self, df: pd.DataFrame) -> None:
        """Mean realized demand per (route, weekday, hour) over the last HISTORY_WINDOW_DAYS.

        Training lag features are realized past demand values; inference therefore builds lags from the
        same realized series (recent history), not from an analytical curve.
        """
        recent = df[df["day"] > df["day"].max() - HISTORY_WINDOW_DAYS]
        grp = recent.groupby(["route_idx", "dow", "hour"])["passenger_demand"].mean()
        self._history = {(int(k[0]), int(k[1]), int(k[2])): float(v) for k, v in grp.items()}

    def _hist(self, r_idx: int, dow: int, hour: int) -> float:
        # Wrap hour into previous day when negative
        while hour < 0:
            hour += 24
            dow = (dow - 1) % 7
        return self._history.get((r_idx, dow % 7, hour % 24), 0.0)

    def _load_or_train(self) -> None:
        if all(p.exists() for p in (MODEL_XGB_PATH, MODEL_LGBM_PATH, MODEL_RIDGE_PATH, METRICS_PATH)):
            self.xgb_model = joblib.load(MODEL_XGB_PATH)
            self.lgbm_model = joblib.load(MODEL_LGBM_PATH)
            self.ridge_model = joblib.load(MODEL_RIDGE_PATH)
            self.metrics_payload = joblib.load(METRICS_PATH)
            self.df = self._load_dataset()
            self._build_history(self.df)
        else:
            self.train()

    # ----------------------------------------------------------------- train
    def train(self) -> Dict[str, Any]:
        t0 = time.perf_counter()
        df = self._load_dataset()
        self.df = df
        self._build_history(df)

        split_day = int(df["day"].max() * 0.8) + 1
        train_df = df[df["day"] < split_day]
        test_df = df[df["day"] >= split_day]
        X_train, y_train = train_df[FEATURE_COLUMNS], train_df["passenger_demand"].to_numpy()
        X_test, y_test = test_df[FEATURE_COLUMNS], test_df["passenger_demand"].to_numpy()

        xgb_model = xgb.XGBRegressor(
            n_estimators=160, max_depth=6, learning_rate=0.06, subsample=0.85,
            colsample_bytree=0.85, random_state=42, n_jobs=4, tree_method="hist",
        )
        xgb_model.fit(X_train, y_train)
        lgbm_model = LGBMRegressor(
            n_estimators=160, num_leaves=31, learning_rate=0.06, subsample=0.85,
            colsample_bytree=0.85, random_state=42, n_jobs=4, verbose=-1,
        )
        lgbm_model.fit(X_train, y_train)
        ridge_model = Ridge(alpha=1.0)
        ridge_model.fit(X_train, y_train)

        pred_xgb = xgb_model.predict(X_test)
        pred_lgbm = lgbm_model.predict(X_test)
        pred_ridge = ridge_model.predict(X_test)
        pred_ens = W_XGB * pred_xgb + W_LGBM * pred_lgbm

        xgb_imp = xgb_model.feature_importances_ / max(xgb_model.feature_importances_.sum(), 1e-9)
        lgbm_raw = lgbm_model.feature_importances_.astype(float)
        lgbm_imp = lgbm_raw / max(lgbm_raw.sum(), 1e-9)
        blend_imp = W_XGB * xgb_imp + W_LGBM * lgbm_imp
        feat_importance = sorted(
            [
                {"feature": col, "label": FEATURE_LABELS.get(col, col), "importance": round(float(v) * 100.0, 2)}
                for col, v in zip(FEATURE_COLUMNS, blend_imp)
            ],
            key=lambda x: x["importance"],
            reverse=True,
        )

        # Split-conformal style 90% interval: calibrate residual quantiles per route on the first half of
        # the holdout, then measure empirical coverage on the second half.
        test_days = sorted(test_df["day"].unique())
        cal_days = set(test_days[: len(test_days) // 2])
        cal_mask = test_df["day"].isin(cal_days).to_numpy()
        residuals = y_test - pred_ens
        per_route: Dict[str, List[float]] = {}
        covered = 0
        evaluated = 0
        for r_idx, c in enumerate(CORRIDORS):
            r_mask = (test_df["route_idx"] == r_idx).to_numpy()
            cal_res = residuals[r_mask & cal_mask]
            q05, q95 = float(np.quantile(cal_res, 0.05)), float(np.quantile(cal_res, 0.95))
            per_route[c["id"]] = [round(q05, 2), round(q95, 2)]
            ev_res = residuals[r_mask & ~cal_mask]
            covered += int(np.sum((ev_res >= q05) & (ev_res <= q95)))
            evaluated += int(len(ev_res))

        payload: Dict[str, Any] = {
            "dataset_rows": int(len(df)),
            "train_rows": int(len(train_df)),
            "test_rows": int(len(test_df)),
            "dataset_kind": "synthetic",
            "split_strategy": f"Chronological: days 1–{split_day} train, days {split_day + 1}–{int(df['day'].max()) + 1} holdout",
            "evaluation_context": (
                "Metrics measure how well the models reproduce a held-out window of the synthetic generator. "
                "They are not evidence of real-world TNSTC forecasting accuracy."
            ),
            "training_duration_s": round(time.perf_counter() - t0, 2),
            "ensemble_weights": {"xgboost": W_XGB, "lightgbm": W_LGBM},
            "models": [
                {"name": "XGBoost + LightGBM ensemble", "type": "Weighted gradient-boosting ensemble", **_eval_metrics(y_test, pred_ens), "is_active": True},
                {"name": "XGBoost", "type": "Depth-wise tree boosting", **_eval_metrics(y_test, pred_xgb), "is_active": False},
                {"name": "LightGBM", "type": "Leaf-wise tree boosting", **_eval_metrics(y_test, pred_lgbm), "is_active": False},
                {"name": "Ridge regression", "type": "Linear baseline", **_eval_metrics(y_test, pred_ridge), "is_active": False},
            ],
            "feature_importance": feat_importance,
            "interval": {
                "method": "Split-conformal residual quantiles (5th–95th) per corridor",
                "calibration": "First half of holdout days",
                "evaluation": "Second half of holdout days",
                "empirical_coverage_pct": round(100.0 * covered / max(evaluated, 1), 1),
                "per_route": per_route,
            },
            "inference_lag_method": f"Mean realized demand for the same corridor/weekday/hour over the last {HISTORY_WINDOW_DAYS} synthetic days",
            "last_trained_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }

        self.xgb_model, self.lgbm_model, self.ridge_model = xgb_model, lgbm_model, ridge_model
        self.metrics_payload = payload
        joblib.dump(xgb_model, MODEL_XGB_PATH)
        joblib.dump(lgbm_model, MODEL_LGBM_PATH)
        joblib.dump(ridge_model, MODEL_RIDGE_PATH)
        joblib.dump(payload, METRICS_PATH)
        return payload

    # ------------------------------------------------------------- features
    def build_feature_row(
        self, r_idx: int, hour: int, day_of_week: int, rain_mm: float, traffic_level: str, event_intensity: float,
    ) -> Dict[str, float]:
        c = CORRIDORS[r_idx]
        is_weekend = 1 if day_of_week >= 5 else 0
        is_peak = 1 if (7 <= hour <= 10 or 17 <= hour <= 20) else 0
        traffic_index, speed = traffic_level_to_index(traffic_level, rain_mm, c["narrow_road_factor"])
        lag_1 = self._hist(r_idx, day_of_week, hour - 1)
        lag_24 = self._hist(r_idx, (day_of_week - 1) % 7, hour)
        lag_168 = self._hist(r_idx, day_of_week, hour)
        roll_3 = float(np.mean([self._hist(r_idx, day_of_week, hour - k) for k in (1, 2, 3)]))
        return {
            "route_idx": float(r_idx),
            "hour_sin": math.sin(2 * math.pi * hour / 24.0),
            "hour_cos": math.cos(2 * math.pi * hour / 24.0),
            "dow_sin": math.sin(2 * math.pi * day_of_week / 7.0),
            "dow_cos": math.cos(2 * math.pi * day_of_week / 7.0),
            "is_weekend": float(is_weekend),
            "is_peak": float(is_peak),
            "rain_mm": float(rain_mm),
            "traffic_index": traffic_index,
            "avg_speed_kmph": speed,
            "event_intensity": float(event_intensity),
            "lag_1h_demand": round(lag_1, 2),
            "lag_24h_demand": round(lag_24, 2),
            "lag_168h_demand": round(lag_168, 2),
            "rolling_3h_mean": round(roll_3, 2),
        }

    def _interval(self, route_id: str, pred: float) -> Tuple[int, int]:
        q = self.metrics_payload.get("interval", {}).get("per_route", {}).get(route_id, [-15.0, 15.0])
        return max(0, int(round(pred + q[0]))), int(round(pred + q[1]))

    # ------------------------------------------------------------ inference
    def predict_scenario(
        self, hour: int, day_of_week: int, rain_mm: float, traffic_level: str, surge_route_id: str, surge_pct: float,
    ) -> List[Dict[str, Any]]:
        assert self.xgb_model is not None and self.lgbm_model is not None
        rows, multipliers = [], []
        for r_idx, c in enumerate(CORRIDORS):
            ev, mult = surge_to_event(surge_pct) if c["id"] == surge_route_id else (0.0, 1.0)
            multipliers.append(mult)
            rows.append(self.build_feature_row(r_idx, hour, day_of_week, rain_mm, traffic_level, ev))

        X = pd.DataFrame(rows, columns=FEATURE_COLUMNS)
        pred_xgb = self.xgb_model.predict(X)
        pred_lgbm = self.lgbm_model.predict(X)
        ens_raw = W_XGB * pred_xgb + W_LGBM * pred_lgbm

        # Exact ensemble SHAP: SHAP values are linear in the model, so the weighted sum of each member's
        # TreeSHAP contributions exactly explains the weighted ensemble output.
        shap_x = self.xgb_model.get_booster().predict(xgb.DMatrix(X, feature_names=FEATURE_COLUMNS), pred_contribs=True)
        shap_l = np.asarray(self.lgbm_model.predict(X, pred_contrib=True))
        shap_ens = W_XGB * shap_x + W_LGBM * shap_l

        results: List[Dict[str, Any]] = []
        for r_idx, c in enumerate(CORRIDORS):
            ens = float(ens_raw[r_idx])
            floored = max(PRED_FLOOR, ens)
            final = floored * multipliers[r_idx]
            row = shap_ens[r_idx]
            drivers = [
                {"driver": g, "impact": round(float(sum(row[FEATURE_COLUMNS.index(col)] for col in cols)), 1), "kind": "model"}
                for g, cols in SHAP_GROUPS.items()
            ]
            drivers.sort(key=lambda d: abs(d["impact"]), reverse=True)
            post = final - ens
            if abs(post) >= 0.05:
                drivers.append({
                    "driver": "Surge beyond training range (post-model)" if multipliers[r_idx] > 1 else "Minimum-demand floor (post-model)",
                    "impact": round(post, 1),
                    "kind": "post_model",
                })
            lo, hi = self._interval(c["id"], final)
            results.append({
                "route_id": c["id"],
                "route_name": c["name"],
                "predicted_demand": int(round(final)),
                "xgb_prediction": int(round(float(pred_xgb[r_idx]) * multipliers[r_idx])),
                "lgbm_prediction": int(round(float(pred_lgbm[r_idx]) * multipliers[r_idx])),
                "lower_90": lo,
                "upper_90": hi,
                "traffic_index": round(rows[r_idx]["traffic_index"], 3),
                "avg_speed_kmph": round(rows[r_idx]["avg_speed_kmph"], 1),
                "surge_applied": c["id"] == surge_route_id and surge_pct > 0,
                "shap": {
                    "explained_model": f"Weighted ensemble ({W_XGB:.2f}×XGBoost + {W_LGBM:.2f}×LightGBM), exact TreeSHAP",
                    "base_value": round(float(row[-1]), 1),
                    "model_output": round(ens, 1),
                    "prediction": round(final, 1),
                    "drivers": drivers,
                },
            })
        return results

    def predict_24h_curve(
        self, route_id: str, day_of_week: int, rain_mm: float, traffic_level: str, surge_pct: float = 0.0,
    ) -> List[Dict[str, Any]]:
        assert self.xgb_model is not None and self.lgbm_model is not None
        r_idx = next((i for i, c in enumerate(CORRIDORS) if c["id"] == route_id), 0)
        c = CORRIDORS[r_idx]
        ev, mult = surge_to_event(surge_pct)
        rows = [
            self.build_feature_row(r_idx, h, day_of_week, rain_mm, traffic_level, ev if 16 <= h <= 20 else 0.0)
            for h in range(24)
        ]
        X = pd.DataFrame(rows, columns=FEATURE_COLUMNS)
        ens = W_XGB * self.xgb_model.predict(X) + W_LGBM * self.lgbm_model.predict(X)
        cap = c["bus_count"] * c["capacity_per_bus"]
        out = []
        for h in range(24):
            p = max(PRED_FLOOR, float(ens[h])) * (mult if 16 <= h <= 20 else 1.0)
            lo, hi = self._interval(c["id"], p)
            out.append({
                "hour": f"{h:02d}:00",
                "hour_num": h,
                "predicted": int(round(p)),
                "lower_90": lo,
                "upper_90": hi,
                "band": hi - lo,
                "baseline_capacity": cap,
            })
        return out
