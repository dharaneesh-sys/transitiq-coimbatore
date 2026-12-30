"""Real live weather (Open-Meteo, no key) and optional live traffic (TomTom Flow Segment API).

Zero mock/faked live traffic:
- Weather always fetches live Coimbatore conditions from Open-Meteo (free, no API key).
- Live road speeds fetch from TomTom Traffic Flow API ONLY when `TOMTOM_API_KEY` is configured.
  When not configured, this module explicitly reports `traffic_source: "unconfigured"` instead of
  fabricating live traffic readings.
"""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any, Dict, List

import httpx

BACKEND_ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = BACKEND_ROOT / ".env"

COIMBATORE_LAT = 11.0168
COIMBATORE_LNG = 76.9558

# Simple in-memory cache so we don't hammer external free tiers
_CACHE: Dict[str, Any] = {"ts": 0.0, "payload": None}
CACHE_TTL_SEC = 60.0  # 1 minute cache for snappy live traffic updates

# Key arterial probe coordinates for live TomTom flow speed sampling
TRAFFIC_PROBES: List[Dict[str, Any]] = [
    {"route_id": "CBE-95", "label": "Avinashi Rd (Hopes)", "lat": 11.0278, "lng": 77.0155},
    {"route_id": "CBE-S11", "label": "Sathy Rd (Ganapathy)", "lat": 11.0385, "lng": 76.9765},
    {"route_id": "CBE-140", "label": "Trichy Rd (Ramanathapuram)", "lat": 10.9975, "lng": 76.9965},
    {"route_id": "CBE-4B", "label": "Mettupalayam Rd (Saibaba Colony)", "lat": 11.0268, "lng": 76.9462},
    {"route_id": "CBE-16C", "label": "Town Hall / Railway Jct", "lat": 10.9970, "lng": 76.9668},
    {"route_id": "CBE-70", "label": "Marudamalai Rd (Vadavalli)", "lat": 11.0265, "lng": 76.9065},
]

WEATHER_LABELS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Foggy",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    80: "Rain showers",
    81: "Moderate rain showers",
    82: "Heavy rain showers",
    95: "Thunderstorm",
}


def _read_tomtom_key() -> str:
    key = os.environ.get("TOMTOM_API_KEY", "").strip()
    if key:
        return key
    if ENV_PATH.exists():
        for raw_line in ENV_PATH.read_text().splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "TOMTOM_API_KEY":
                return v.strip().strip('"').strip("'")
    return ""


def _fetch_open_meteo(client: httpx.Client) -> Dict[str, Any]:
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={COIMBATORE_LAT}&longitude={COIMBATORE_LNG}"
        "&current=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,weather_code"
        "&timezone=Asia%2FKolkata"
    )
    try:
        resp = client.get(url, timeout=8.0)
        resp.raise_for_status()
        cur = resp.json().get("current", {})
        code = int(cur.get("weather_code", 0))
        return {
            "source": "open-meteo-live",
            "live": True,
            "temp_c": round(float(cur.get("temperature_2m", 0.0)), 1),
            "humidity_pct": int(cur.get("relative_humidity_2m", 0)),
            "rain_mm": round(float(cur.get("rain", cur.get("precipitation", 0.0))), 2),
            "wind_kmph": round(float(cur.get("wind_speed_10m", 0.0)), 1),
            "weather_code": code,
            "condition": WEATHER_LABELS.get(code, "Observed conditions"),
            "observed_at": cur.get("time", ""),
        }
    except Exception as exc:
        return {
            "source": "unavailable",
            "live": False,
            "error": str(exc),
            "rain_mm": None,
            "temp_c": None,
            "condition": "Weather feed unreachable (offline)",
        }


def _fetch_tomtom_traffic(client: httpx.Client, api_key: str) -> Dict[str, Any]:
    if not api_key:
        return {
            "source": "unconfigured",
            "live": False,
            "traffic_level": None,
            "avg_speed_kmph": None,
            "congestion_pct": None,
            "corridors": [],
            "setup_hint": (
                "Add a free TOMTOM_API_KEY (no credit card required) to backend/.env "
                "to stream live Coimbatore road speeds and real congestion."
            ),
        }

    samples: List[Dict[str, Any]] = []
    ratios: List[float] = []
    speeds: List[float] = []
    for probe in TRAFFIC_PROBES:
        url = (
            "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json"
            f"?point={probe['lat']},{probe['lng']}&unit=KMPH&key={api_key}"
        )
        try:
            resp = client.get(url, timeout=8.0)
            resp.raise_for_status()
            seg = resp.json().get("flowSegmentData", {})
            cur_spd = float(seg.get("currentSpeed", 0.0))
            free_spd = max(float(seg.get("freeFlowSpeed", 1.0)), 1.0)
            ratio = min(1.0, cur_spd / free_spd)
            congestion = round((1.0 - ratio) * 100.0, 1)
            samples.append({
                "route_id": probe["route_id"],
                "label": probe["label"],
                "current_speed_kmph": round(cur_spd, 1),
                "free_flow_speed_kmph": round(free_spd, 1),
                "congestion_pct": congestion,
                "confidence": round(float(seg.get("confidence", 0.0)), 2),
                "road_closure": bool(seg.get("roadClosure", False)),
            })
            ratios.append(ratio)
            speeds.append(cur_spd)
        except Exception as exc:
            samples.append({
                "route_id": probe["route_id"],
                "label": probe["label"],
                "error": str(exc),
            })

    if not ratios:
        return {
            "source": "error",
            "live": False,
            "traffic_level": None,
            "avg_speed_kmph": None,
            "congestion_pct": None,
            "corridors": samples,
            "setup_hint": "TomTom API key was found, but live flow requests failed. Check key quota/network.",
        }

    avg_ratio = sum(ratios) / len(ratios)
    avg_congestion = round((1.0 - avg_ratio) * 100.0, 1)
    level = "low" if avg_congestion < 20 else "moderate" if avg_congestion < 42 else "heavy"
    return {
        "source": "tomtom-live",
        "live": True,
        "traffic_level": level,
        "avg_speed_kmph": round(sum(speeds) / len(speeds), 1),
        "congestion_pct": avg_congestion,
        "corridors": samples,
        "setup_hint": None,
    }


def get_live_conditions(force: bool = False) -> Dict[str, Any]:
    now = time.time()
    if not force and _CACHE["payload"] is not None and (now - _CACHE["ts"]) < CACHE_TTL_SEC:
        return _CACHE["payload"]

    tomtom_key = _read_tomtom_key()
    with httpx.Client(headers={"User-Agent": "TRANSITIQ-Coimbatore/2.1"}) as client:
        weather = _fetch_open_meteo(client)
        traffic = _fetch_tomtom_traffic(client, tomtom_key)

    payload = {
        "city": "Coimbatore, Tamil Nadu",
        "fetched_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "weather": weather,
        "traffic": traffic,
    }
    _CACHE["ts"] = now
    _CACHE["payload"] = payload
    return payload
