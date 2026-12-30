"""Deterministic 90-day hourly Coimbatore ridership & traffic telemetry generator (12,960 rows)."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))

from data.coimbatore_network import CORRIDORS

CSV_PATH = ROOT / "coimbatore_telemetry_90d.csv"

FEATURE_COLUMNS = [
    "route_idx",
    "hour_sin",
    "hour_cos",
    "dow_sin",
    "dow_cos",
    "is_weekend",
    "is_peak",
    "rain_mm",
    "traffic_index",
    "avg_speed_kmph",
    "event_intensity",
    "lag_1h_demand",
    "lag_24h_demand",
    "lag_168h_demand",
    "rolling_3h_mean",
]


def _hour_profile(hour: int, it_sens: float, market_sens: float, is_weekend: int) -> float:
    """Realistic bimodal Indian city transit demand curve."""
    if is_weekend:
        # Later morning, sustained afternoon/evening market & leisure peak
        morning = 0.45 * math.exp(-((hour - 10.5) ** 2) / 6.5)
        evening = (0.72 + 0.35 * market_sens) * math.exp(-((hour - 18.5) ** 2) / 8.0)
        midday = 0.38 * math.exp(-((hour - 14.0) ** 2) / 14.0)
        night_floor = 0.14
        return night_floor + morning + midday + evening
    # Weekday bimodal commute (IT/college peaks sharply at 08:30 & 18:15)
    morning = (0.85 + 0.38 * it_sens) * math.exp(-((hour - 8.5) ** 2) / 4.2)
    evening = (0.92 + 0.45 * it_sens) * math.exp(-((hour - 18.2) ** 2) / 4.8)
    midday = 0.40 * math.exp(-((hour - 13.2) ** 2) / 10.0)
    night_floor = 0.12
    return night_floor + morning + midday + evening


def generate_dataset(days: int = 90, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    total_hours = days * 24
    rows = []

    for r_idx, c in enumerate(CORRIDORS):
        demands = np.zeros(total_hours, dtype=np.float64)
        base = c["base_demand"]
        it_s = c["it_sensitivity"]
        mkt_s = c["market_sensitivity"]
        rain_s = c["rain_sensitivity"]
        narrow = c["narrow_road_factor"]

        for t in range(total_hours):
            day = t // 24
            hour = t % 24
            dow = day % 7  # 0=Mon .. 6=Sun
            is_weekend = 1 if dow >= 5 else 0
            is_peak = 1 if (7 <= hour <= 10 or 17 <= hour <= 20) else 0

            # Monsoon rain waves concentrated in evening/night hours
            season_rain = 0.45 + 0.55 * math.sin(2 * math.pi * day / 30.0)
            rain_prob = 0.14 + 0.18 * season_rain + (0.08 if 15 <= hour <= 21 else 0.0)
            rain_mm = float(np.clip(rng.gamma(2.2, 8.5), 0, 45)) if rng.random() < rain_prob else 0.0

            # Occasional campus/IT/festival events
            event_intensity = float(rng.uniform(0.35, 1.0)) if (rng.random() < 0.045 and 16 <= hour <= 21) else 0.0

            profile = _hour_profile(hour, it_s, mkt_s, is_weekend)
            traffic_index = float(
                np.clip(
                    0.18 + 0.52 * profile * (narrow / 1.15) + 0.008 * rain_mm + 0.16 * event_intensity + rng.normal(0, 0.05),
                    0.08,
                    0.99,
                )
            )
            avg_speed_kmph = float(np.clip(38.0 * (1.0 - 0.68 * traffic_index) + rng.normal(0, 1.2), 7.5, 42.0))

            # Rain shifts two-wheeler/auto riders onto TNSTC buses during peaks
            rain_boost = 1.0 + rain_s * (rain_mm / 95.0) * (1.0 if 7 <= hour <= 21 else 0.4)
            event_boost = 1.0 + 0.42 * event_intensity
            congestion_effect = 1.0 + 0.12 * traffic_index
            day_trend = 1.0 + 0.03 * (day / days)

            expected = base * profile * rain_boost * event_boost * congestion_effect * day_trend
            # Realistic temporal autocorrelation via tiny carryover
            prev = demands[t - 1] if t >= 1 else expected
            noisy = 0.88 * expected + 0.12 * prev + rng.normal(0, max(5.0, 0.055 * expected))
            demand = float(np.clip(round(noisy), 8.0, 620.0))
            demands[t] = demand

            lag_1 = demands[t - 1] if t >= 1 else expected * 0.96
            lag_24 = demands[t - 24] if t >= 24 else expected * 0.98
            lag_168 = demands[t - 168] if t >= 168 else expected
            roll_3 = float(np.mean(demands[max(0, t - 3) : t])) if t >= 1 else expected

            rows.append({
                "day": day,
                "hour": hour,
                "dow": dow,
                "route_id": c["id"],
                "route_idx": r_idx,
                "hour_sin": round(math.sin(2 * math.pi * hour / 24.0), 5),
                "hour_cos": round(math.cos(2 * math.pi * hour / 24.0), 5),
                "dow_sin": round(math.sin(2 * math.pi * dow / 7.0), 5),
                "dow_cos": round(math.cos(2 * math.pi * dow / 7.0), 5),
                "is_weekend": is_weekend,
                "is_peak": is_peak,
                "rain_mm": round(rain_mm, 2),
                "traffic_index": round(traffic_index, 4),
                "avg_speed_kmph": round(avg_speed_kmph, 2),
                "event_intensity": round(event_intensity, 3),
                "lag_1h_demand": round(float(lag_1), 2),
                "lag_24h_demand": round(float(lag_24), 2),
                "lag_168h_demand": round(float(lag_168), 2),
                "rolling_3h_mean": round(roll_3, 2),
                "passenger_demand": demand,
            })

    df = pd.DataFrame(rows)
    df.to_csv(CSV_PATH, index=False)
    print(f"[DONE] Generated {len(df)} rows -> {CSV_PATH}")
    return df


if __name__ == "__main__":
    generate_dataset()
