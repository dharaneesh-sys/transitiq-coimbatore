"""Real Coimbatore TNSTC transit network, stops, corridors, bypasses, and crisis presets."""

from __future__ import annotations

from typing import Dict, List, TypedDict


class StopDef(TypedDict):
    id: str
    name: str
    lat: float
    lng: float
    zone: str
    is_essential: bool
    equity_tag: str | None


class CorridorDef(TypedDict):
    id: str
    name: str
    short_name: str
    road_name: str
    color: str
    stop_ids: List[str]
    bypass_stop_ids: List[str]
    bypass_name: str
    bypass_description: str
    bus_count: int
    min_bus_count: int
    capacity_per_bus: int
    equity_weight: float
    round_trip_min: int
    timing_hub: str
    narrow_road_factor: float  # higher = more headway volatility (bunching risk)
    base_demand: float
    it_sensitivity: float
    market_sensitivity: float
    rain_sensitivity: float


class EdgeDef(TypedDict):
    u: str
    v: str
    road: str
    distance_km: float
    base_min: float
    is_bypass: bool
    incident_tags: List[str]


class PresetDef(TypedDict):
    id: str
    label: str
    short_label: str
    description: str
    hour: int
    day_of_week: int  # 0=Mon .. 6=Sun
    rain_mm: float
    traffic_level: str
    incident: str
    surge_route_id: str
    surge_pct: float
    equity_weight: float
    equity_guard: bool


STOPS: List[StopDef] = [
    {"id": "GPM", "name": "Gandhipuram Central Bus Stand", "lat": 11.0183, "lng": 76.9674, "zone": "Central", "is_essential": True, "equity_tag": "hub"},
    {"id": "UKM", "name": "Ukkadam Bus Stand", "lat": 10.9913, "lng": 76.9616, "zone": "South", "is_essential": True, "equity_tag": "equity"},
    {"id": "SGN", "name": "Singanallur Bus Stand", "lat": 10.9987, "lng": 77.0320, "zone": "East", "is_essential": True, "equity_tag": "hub"},
    {"id": "TNH", "name": "Town Hall / CMCH Hospital", "lat": 10.9974, "lng": 76.9661, "zone": "Central", "is_essential": True, "equity_tag": "hospital"},
    {"id": "RSP", "name": "R.S. Puram", "lat": 11.0104, "lng": 76.9499, "zone": "West", "is_essential": False, "equity_tag": None},
    {"id": "SBC", "name": "Saibaba Colony", "lat": 11.0268, "lng": 76.9462, "zone": "North-West", "is_essential": False, "equity_tag": None},
    {"id": "KVP", "name": "Kavundampalayam", "lat": 11.0450, "lng": 76.9458, "zone": "North-West", "is_essential": False, "equity_tag": None},
    {"id": "TDL", "name": "Thudiyalur", "lat": 11.0816, "lng": 76.9446, "zone": "North", "is_essential": True, "equity_tag": "equity"},
    {"id": "LKM", "name": "Lakshmi Mills", "lat": 11.0147, "lng": 76.9854, "zone": "Central-East", "is_essential": False, "equity_tag": None},
    {"id": "PSG", "name": "PSG Tech / Peelamedu", "lat": 11.0247, "lng": 77.0028, "zone": "East", "is_essential": True, "equity_tag": "college"},
    {"id": "HPS", "name": "Hopes College", "lat": 11.0278, "lng": 77.0155, "zone": "East", "is_essential": False, "equity_tag": "college"},
    {"id": "TDP", "name": "Tidel Park Coimbatore", "lat": 11.0317, "lng": 77.0187, "zone": "IT East", "is_essential": True, "equity_tag": "it"},
    {"id": "STR", "name": "SITRA / Airport Junction", "lat": 11.0300, "lng": 77.0380, "zone": "Airport", "is_essential": True, "equity_tag": "hub"},
    {"id": "KMC", "name": "KMCH Hospital", "lat": 11.0410, "lng": 77.0415, "zone": "Airport", "is_essential": True, "equity_tag": "hospital"},
    {"id": "GNP", "name": "Ganapathy", "lat": 11.0385, "lng": 76.9765, "zone": "North-East", "is_essential": False, "equity_tag": None},
    {"id": "PRZ", "name": "Prozone Mall / Sivanandapuram", "lat": 11.0545, "lng": 76.9935, "zone": "North-East", "is_essential": False, "equity_tag": None},
    {"id": "SRP", "name": "Saravanampatti", "lat": 11.0776, "lng": 76.9957, "zone": "IT North", "is_essential": True, "equity_tag": "it"},
    {"id": "CHZ", "name": "CHIL SEZ IT Park", "lat": 11.0880, "lng": 76.9985, "zone": "IT North", "is_essential": True, "equity_tag": "it"},
    {"id": "SGM", "name": "Sungam Junction", "lat": 10.9965, "lng": 76.9835, "zone": "South-East", "is_essential": False, "equity_tag": None},
    {"id": "RMP", "name": "Ramanathapuram", "lat": 10.9975, "lng": 76.9965, "zone": "South-East", "is_essential": False, "equity_tag": None},
    {"id": "OND", "name": "Ondipudur", "lat": 11.0015, "lng": 77.0580, "zone": "Far East", "is_essential": False, "equity_tag": "equity"},
    {"id": "SDP", "name": "Sundarapuram", "lat": 10.9616, "lng": 76.9729, "zone": "Far South", "is_essential": True, "equity_tag": "equity"},
]

STOP_BY_ID: Dict[str, StopDef] = {s["id"]: s for s in STOPS}

CORRIDORS: List[CorridorDef] = [
    {
        "id": "CBE-95",
        "name": "Avinashi Rd Tech & Airport Express",
        "short_name": "Avinashi Express",
        "road_name": "Avinashi Road (NH-544)",
        "color": "#00D4FF",
        "stop_ids": ["GPM", "LKM", "PSG", "HPS", "TDP", "STR", "KMC"],
        "bypass_stop_ids": ["GPM", "LKM", "PSG", "TDP", "STR", "KMC"],
        "bypass_name": "G.D. Naidu Flyover Express Skip",
        "bypass_description": "Uses elevated Avinashi corridor bypassing ground-level Hopes signal queue while keeping PSG, Tidel Park, SITRA & KMCH.",
        "bus_count": 6,
        "min_bus_count": 3,
        "capacity_per_bus": 55,
        "equity_weight": 1.15,
        "round_trip_min": 58,
        "timing_hub": "LKM",
        "narrow_road_factor": 1.15,
        "base_demand": 225.0,
        "it_sensitivity": 1.0,
        "market_sensitivity": 0.25,
        "rain_sensitivity": 0.85,
    },
    {
        "id": "CBE-S11",
        "name": "Sathy Rd IT Corridor",
        "short_name": "Sathy IT Line",
        "road_name": "Sathyamangalam Road (NH-948)",
        "color": "#FF6B35",
        "stop_ids": ["GPM", "GNP", "PRZ", "SRP", "CHZ"],
        "bypass_stop_ids": ["GPM", "TDP", "PRZ", "SRP", "CHZ"],
        "bypass_name": "Vilankurichi–Tidel Arterial Bypass",
        "bypass_description": "Bypasses narrow 10m Ganapathy Mor Market bottleneck via Vilankurichi link while preserving Saravanampatti & CHIL SEZ.",
        "bus_count": 6,
        "min_bus_count": 3,
        "capacity_per_bus": 55,
        "equity_weight": 1.10,
        "round_trip_min": 64,
        "timing_hub": "GNP",
        "narrow_road_factor": 1.48,
        "base_demand": 215.0,
        "it_sensitivity": 1.25,
        "market_sensitivity": 0.35,
        "rain_sensitivity": 1.05,
    },
    {
        "id": "CBE-140",
        "name": "Trichy Rd East Connector",
        "short_name": "Trichy Connector",
        "road_name": "Trichy Road (NH-81)",
        "color": "#F5B700",
        "stop_ids": ["UKM", "SGM", "RMP", "SGN", "OND"],
        "bypass_stop_ids": ["UKM", "SGM", "SGN", "OND"],
        "bypass_name": "Ramanathapuram–Sungam Flyover Direct",
        "bypass_description": "Routes via 3.15 km Trichy Road flyover & Kannapiran Mills link avoiding surface-level Ukkadam–Ramanathapuram queue.",
        "bus_count": 6,
        "min_bus_count": 3,
        "capacity_per_bus": 55,
        "equity_weight": 1.05,
        "round_trip_min": 54,
        "timing_hub": "SGM",
        "narrow_road_factor": 1.22,
        "base_demand": 185.0,
        "it_sensitivity": 0.45,
        "market_sensitivity": 0.95,
        "rain_sensitivity": 0.70,
    },
    {
        "id": "CBE-4B",
        "name": "Mettupalayam Rd North Corridor",
        "short_name": "MTP North",
        "road_name": "Mettupalayam Road (NH-181)",
        "color": "#A78BFA",
        "stop_ids": ["UKM", "TNH", "RSP", "SBC", "KVP", "TDL"],
        "bypass_stop_ids": ["UKM", "TNH", "SBC", "KVP", "TDL"],
        "bypass_name": "North Coimbatore Arterial Express",
        "bypass_description": "Streams north past R.S. Puram core directly toward Saibaba Colony flyover zone while protecting CMCH Hospital & Thudiyalur.",
        "bus_count": 5,
        "min_bus_count": 2,
        "capacity_per_bus": 50,
        "equity_weight": 1.25,
        "round_trip_min": 62,
        "timing_hub": "SBC",
        "narrow_road_factor": 1.28,
        "base_demand": 145.0,
        "it_sensitivity": 0.30,
        "market_sensitivity": 0.75,
        "rain_sensitivity": 0.65,
    },
    {
        "id": "CBE-4F",
        "name": "Cross-City Ring Bypass",
        "short_name": "Ring Bypass",
        "road_name": "Outer Ring & Peelamedu Cross",
        "color": "#2DD4BF",
        "stop_ids": ["SGN", "HPS", "TDP", "GNP", "SBC", "TDL"],
        "bypass_stop_ids": ["SGN", "TDP", "PRZ", "SBC", "TDL"],
        "bypass_name": "Prozone–Outer Cross Link",
        "bypass_description": "Shifts cross-city ring buses outside central Gandhipuram & Ganapathy signals during peak gridlock.",
        "bus_count": 5,
        "min_bus_count": 2,
        "capacity_per_bus": 50,
        "equity_weight": 0.90,
        "round_trip_min": 66,
        "timing_hub": "HPS",
        "narrow_road_factor": 0.92,
        "base_demand": 92.0,
        "it_sensitivity": 0.40,
        "market_sensitivity": 0.20,
        "rain_sensitivity": 0.45,
    },
    {
        "id": "CBE-16C",
        "name": "Civic & CMCH Hospital Equity Feeder",
        "short_name": "CMCH Feeder",
        "road_name": "Pollachi Rd – Town Hall Loop",
        "color": "#4ADE80",
        "stop_ids": ["UKM", "SDP", "TNH", "RSP", "GPM"],
        "bypass_stop_ids": ["UKM", "SDP", "TNH", "GPM"],
        "bypass_name": "Lake-Bund–Town Hall Direct",
        "bypass_description": "Uses newly laid Ukkadam lake-bund connector bypassing Big Bazaar bottlenecks while retaining Sundarapuram & CMCH Hospital.",
        "bus_count": 4,
        "min_bus_count": 2,
        "capacity_per_bus": 50,
        "equity_weight": 1.60,
        "round_trip_min": 46,
        "timing_hub": "TNH",
        "narrow_road_factor": 1.05,
        "base_demand": 84.0,
        "it_sensitivity": 0.15,
        "market_sensitivity": 0.85,
        "rain_sensitivity": 0.60,
    },
]

CORRIDOR_BY_ID: Dict[str, CorridorDef] = {c["id"]: c for c in CORRIDORS}
TOTAL_FLEET: int = sum(c["bus_count"] for c in CORRIDORS)  # 32 buses

# Directed road segments for NetworkX traffic-aware routing
ROAD_EDGES: List[EdgeDef] = [
    # CBE-95 Avinashi Road primary
    {"u": "GPM", "v": "LKM", "road": "Avinashi Rd", "distance_km": 2.4, "base_min": 7.0, "is_bypass": False, "incident_tags": []},
    {"u": "LKM", "v": "PSG", "road": "Avinashi Rd", "distance_km": 2.6, "base_min": 8.0, "is_bypass": False, "incident_tags": ["hopes_bottleneck"]},
    {"u": "PSG", "v": "HPS", "road": "Avinashi Rd (Surface)", "distance_km": 1.8, "base_min": 6.5, "is_bypass": False, "incident_tags": ["hopes_bottleneck"]},
    {"u": "HPS", "v": "TDP", "road": "Peelamedu Link", "distance_km": 0.9, "base_min": 4.0, "is_bypass": False, "incident_tags": ["hopes_bottleneck"]},
    {"u": "TDP", "v": "STR", "road": "Avinashi Rd", "distance_km": 2.5, "base_min": 7.0, "is_bypass": False, "incident_tags": []},
    {"u": "STR", "v": "KMC", "road": "Avinashi Rd", "distance_km": 1.5, "base_min": 4.5, "is_bypass": False, "incident_tags": []},
    # Avinashi bypass (G.D. Naidu Flyover)
    {"u": "PSG", "v": "TDP", "road": "G.D. Naidu Flyover", "distance_km": 2.4, "base_min": 5.0, "is_bypass": True, "incident_tags": []},

    # CBE-S11 Sathy Road primary
    {"u": "GPM", "v": "GNP", "road": "Sathy Rd (10m Narrow)", "distance_km": 2.9, "base_min": 9.5, "is_bypass": False, "incident_tags": ["ganapathy_choke"]},
    {"u": "GNP", "v": "PRZ", "road": "Sathy Rd (Ganapathy–Prozone)", "distance_km": 3.0, "base_min": 10.5, "is_bypass": False, "incident_tags": ["ganapathy_choke"]},
    {"u": "PRZ", "v": "SRP", "road": "Sathy Rd", "distance_km": 2.8, "base_min": 8.5, "is_bypass": False, "incident_tags": []},
    {"u": "SRP", "v": "CHZ", "road": "CHIL SEZ Rd", "distance_km": 1.6, "base_min": 5.0, "is_bypass": False, "incident_tags": []},
    # Sathy bypass via Tidel/Vilankurichi link
    {"u": "GPM", "v": "TDP", "road": "Avinashi–Peelamedu Bypass", "distance_km": 6.0, "base_min": 13.0, "is_bypass": True, "incident_tags": []},
    {"u": "TDP", "v": "PRZ", "road": "Vilankurichi IT Link", "distance_km": 3.9, "base_min": 8.0, "is_bypass": True, "incident_tags": []},

    # CBE-140 Trichy Road primary
    {"u": "UKM", "v": "SGM", "road": "Trichy Rd (Surface)", "distance_km": 2.8, "base_min": 9.5, "is_bypass": False, "incident_tags": ["ukkadam_flyover"]},
    {"u": "SGM", "v": "RMP", "road": "Trichy Rd", "distance_km": 1.8, "base_min": 6.5, "is_bypass": False, "incident_tags": []},
    {"u": "RMP", "v": "SGN", "road": "Trichy Rd", "distance_km": 4.2, "base_min": 11.5, "is_bypass": False, "incident_tags": []},
    {"u": "SGN", "v": "OND", "road": "Trichy Rd East", "distance_km": 3.1, "base_min": 8.0, "is_bypass": False, "incident_tags": []},
    # Trichy flyover bypass
    {"u": "SGM", "v": "SGN", "road": "Ramanathapuram–Sungam Flyover", "distance_km": 5.6, "base_min": 11.0, "is_bypass": True, "incident_tags": []},

    # CBE-4B Mettupalayam Road primary
    {"u": "UKM", "v": "TNH", "road": "Big Bazaar / Oppanakara Rd", "distance_km": 1.1, "base_min": 5.5, "is_bypass": False, "incident_tags": ["ukkadam_flyover"]},
    {"u": "TNH", "v": "RSP", "road": "DB Rd / R.S. Puram", "distance_km": 2.6, "base_min": 8.5, "is_bypass": False, "incident_tags": []},
    {"u": "RSP", "v": "SBC", "road": "Mettupalayam Rd", "distance_km": 2.3, "base_min": 7.5, "is_bypass": False, "incident_tags": []},
    {"u": "SBC", "v": "KVP", "road": "Mettupalayam Rd (Flyover Zone)", "distance_km": 2.4, "base_min": 8.5, "is_bypass": False, "incident_tags": []},
    {"u": "KVP", "v": "TDL", "road": "Mettupalayam Rd", "distance_km": 4.4, "base_min": 10.5, "is_bypass": False, "incident_tags": []},
    # Mettupalayam bypass
    {"u": "TNH", "v": "SBC", "road": "North Coimbatore Arterial", "distance_km": 4.1, "base_min": 10.0, "is_bypass": True, "incident_tags": []},

    # CBE-4F Cross-City Ring primary
    {"u": "SGN", "v": "HPS", "road": "Singanallur–Hopes Rd", "distance_km": 4.0, "base_min": 10.5, "is_bypass": False, "incident_tags": ["hopes_bottleneck"]},
    {"u": "TDP", "v": "GNP", "road": "Cross-City Link", "distance_km": 5.2, "base_min": 12.5, "is_bypass": False, "incident_tags": ["ganapathy_choke"]},
    {"u": "GNP", "v": "SBC", "road": "Sivananda Colony–North Cbe", "distance_km": 3.8, "base_min": 10.0, "is_bypass": False, "incident_tags": []},
    # Cross-city bypass
    {"u": "SGN", "v": "TDP", "road": "ESI–Tidel Bypass", "distance_km": 4.1, "base_min": 9.0, "is_bypass": True, "incident_tags": []},
    {"u": "PRZ", "v": "SBC", "road": "Outer North Cross Link", "distance_km": 6.4, "base_min": 13.0, "is_bypass": True, "incident_tags": []},

    # CBE-16C Civic & Hospital Feeder primary
    {"u": "UKM", "v": "SDP", "road": "Pollachi Rd", "distance_km": 3.9, "base_min": 10.0, "is_bypass": False, "incident_tags": []},
    {"u": "SDP", "v": "TNH", "road": "South Ward–CMCH Rd", "distance_km": 4.5, "base_min": 11.5, "is_bypass": False, "incident_tags": ["ukkadam_flyover"]},
    {"u": "RSP", "v": "GPM", "road": "Cross Cut / Brooke Bond Rd", "distance_km": 2.4, "base_min": 7.5, "is_bypass": False, "incident_tags": []},
    # Lake-bund bypass
    {"u": "TNH", "v": "GPM", "road": "Ukkadam Lake-Bund Direct", "distance_km": 3.2, "base_min": 7.0, "is_bypass": True, "incident_tags": []},
]

INCIDENTS = {
    "none": {
        "id": "none",
        "label": "No Active Incident",
        "description": "Normal baseline arterial speeds across Coimbatore.",
        "penalty_mult": 1.0,
    },
    "ganapathy_choke": {
        "id": "ganapathy_choke",
        "label": "Ganapathy Sathy Choke",
        "description": "Severe bottleneck on 10m narrow Sathy Rd near Ganapathy Mor Market.",
        "penalty_mult": 1.95,
    },
    "hopes_bottleneck": {
        "id": "hopes_bottleneck",
        "label": "Hopes–Peelamedu Bottleneck",
        "description": "Signal queue build-up near Hopes College on ground-level Avinashi Rd.",
        "penalty_mult": 1.85,
    },
    "ukkadam_flyover": {
        "id": "ukkadam_flyover",
        "label": "Ukkadam Flyover Ramp Queue",
        "description": "Heavy mofussil bus convergence at Ukkadam–Town Hall junction.",
        "penalty_mult": 1.90,
    },
}

CRISIS_PRESETS: List[PresetDef] = [
    {
        "id": "morning_peak",
        "label": "Normal Morning Commute",
        "short_label": "08:30 Baseline",
        "description": "Typical weekday morning peak across Coimbatore corridors.",
        "hour": 8,
        "day_of_week": 2,
        "rain_mm": 0.0,
        "traffic_level": "moderate",
        "incident": "none",
        "surge_route_id": "CBE-95",
        "surge_pct": 0.0,
        "equity_weight": 0.55,
        "equity_guard": True,
    },
    {
        "id": "sathy_monsoon",
        "label": "Sathy Rd IT Gridlock + Monsoon",
        "short_label": "18:30 Sathy Monsoon",
        "description": "Evening CHIL SEZ IT shift exit meets 28mm monsoon rain on narrow Sathy Rd.",
        "hour": 18,
        "day_of_week": 3,
        "rain_mm": 28.0,
        "traffic_level": "heavy",
        "incident": "ganapathy_choke",
        "surge_route_id": "CBE-S11",
        "surge_pct": 45.0,
        "equity_weight": 0.65,
        "equity_guard": True,
    },
    {
        "id": "avinashi_tidel",
        "label": "Avinashi Tidel Park & PSG Surge",
        "short_label": "17:45 Tidel Surge",
        "description": "Simultaneous PSG Tech dismissal & Tidel Park shift change on Avinashi Rd.",
        "hour": 17,
        "day_of_week": 1,
        "rain_mm": 12.0,
        "traffic_level": "heavy",
        "incident": "hopes_bottleneck",
        "surge_route_id": "CBE-95",
        "surge_pct": 50.0,
        "equity_weight": 0.60,
        "equity_guard": True,
    },
    {
        "id": "ukkadam_hospital",
        "label": "Ukkadam Market + CMCH Protection",
        "short_label": "19:00 Ukkadam Equity",
        "description": "Weekend market crowd at Ukkadam while protecting CMCH Government Hospital access.",
        "hour": 19,
        "day_of_week": 5,
        "rain_mm": 5.0,
        "traffic_level": "heavy",
        "incident": "ukkadam_flyover",
        "surge_route_id": "CBE-140",
        "surge_pct": 40.0,
        "equity_weight": 0.90,
        "equity_guard": True,
    },
]
