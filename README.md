# TRANSITIQ — Smart Public Transportation & Bus Route Optimizer

**Domain 4: Smart Cities and Transportation · Team 11A**  
**Coimbatore 50 km Regional Bus Network · AI Demand Forecasting · MILP Fleet Optimization · True Offline Edge Mode**

TRANSITIQ helps city transport authorities **fix overcrowded bus corridors using the exact same fleet** — without buying a single new bus — while giving everyday commuters a simple, multilingual journey planner in **6 languages** (`English`, `தமிழ்`, `ಕನ್ನಡ`, `മലയാളം`, `తెలుగు`, `हिन्दी`).

---

## 1. Problem Statement

> **Smart Public Transportation and Bus Route Optimizer**  
> *Create an AI application that analyzes passenger demand, traffic conditions, and existing routes to recommend improved bus routes, schedules, and passenger distribution.*

In fast-growing cities like Coimbatore, public buses often fail because **buses are in the wrong place at the wrong time**:
- During peak IT/college hours or heavy rain, major corridors (Sathy Road, Avinashi Road, Airport) overflow past **100% capacity**, leaving commuters stranded at stops.
- At the exact same hour, lower-demand or outer corridors run with spare seats.
- Buses bunch together behind traffic bottlenecks, making wait times unpredictable.
- Commuters lack a simple tool to check crowding, transfers, and alternatives in their own language.

---

## 2. Our Solution

TRANSITIQ combines **real geographic/live data**, **machine learning**, and **mathematical optimization** into one clean, easy-to-understand platform covering a **50 km radius around Gandhipuram**:
- **19 major regional & city corridors** (including Coimbatore–Mettupalayam, Avinashi–Tiruppur, Pollachi, Marudamalai, Palladam, Annur, Walayar, Siruvani/Karunya, and Sirumugai)
- **61 real GPS towns and stops**
- **115 conserved buses** (zero new buses bought)

### Verified Example — `Heavy rain + IT rush` Preset
| Metric | Before AI Fix | After AI Fix | Improvement |
| --- | :---: | :---: | :---: |
| Overcrowded corridors (`>100%`) | `4` | **`0`** | **-100%** |
| Stranded / excess passengers | `279` | **`0`** | **-279 riders** |
| Average wait time | `14.39 min` | **`11.49 min`** | **-2.9 min** |
| Total buses used | `115` | **`115`** | **0 new buses** |
| Solver status | — | **`OPTIMAL`** | Verified constraints |

---

## 3. Unique Selling Points (USPs)

1. **True Offline Edge Mode** — All **2,151 OpenStreetMap road/lake features** and **19 OSRM road-snapped geometries** (primary + bypass) are cached locally. Toggle **Works offline** to run the entire map, routing, and optimizer with **zero internet**.
2. **50 km Regional Coverage from Gandhipuram** — Not just downtown streets; includes highways and satellite towns like Mettupalayam, Avinashi, Tiruppur, Pollachi, Palladam, Annur, Walayar, Karunya/Siruvani, and Marudamalai.
3. **Real Live Feeds (Zero Fake Live Traffic)** — Live Coimbatore weather via **Open-Meteo** (keyless) and live road speeds via **TomTom Traffic Flow API** (when `TOMTOM_API_KEY` is configured).
4. **6-Language Passenger & Control UI** — Instant switching between **English, தமிழ், ಕನ್ನಡ, മലയാളം, తెలుగు, and हिन्दी** with Noto Sans Indic font support.
5. **Explainable AI + Mathematically Validated Optimization** — Every demand prediction is explained with **exact weighted-ensemble TreeSHAP**, and every bus move is validated for **fleet conservation**, **minimum hospital/rural service**, and **donor safety (`≤ 90%`)**.
6. **Two Clear Experiences, Zero Driver Surveillance** — Built for transport planners/authorities and everyday passengers — no driver logins, attendance, or tracking dashboards.

---

## 4. Key Features (4 Clean Tabs)

| Tab | Who it's for | What it does |
| --- | --- | --- |
| **Live map** | Transport planners & judges | Interactive 50 km Coimbatore map with directional bus icons, **Current problem / After AI fix** toggle, **Fast bypass roads**, **Areas missing buses**, live Open-Meteo weather, live TomTom traffic speeds, offline toggle, speed controls (`1× / 5× / 10×`), and scenario drawer. |
| **Bus plan (MILP)** | Depot managers & authorities | Updates automatically on every change in Live map. Shows MILP vs Greedy comparison, 19-route before/after load chart, exact bus transfers, Monte Carlo bus-bunching holding plan, NetworkX bypass recommendations, and modelled CO₂/savings with expandable assumptions. |
| **How AI works** | Technical reviewers & judges | Model benchmark table (`XGBoost + LightGBM` vs `Ridge`), 24-hour forecast with split-conformal 90% range, exact combined TreeSHAP chart, global feature importance, haversine DBSCAN hotspots, and **Retrain models live** button. |
| **Find a bus** | Everyday commuters | Mobile-friendly journey planner with start/destination pickers, stop swap, quick trips (Mettupalayam, Avinashi, Marudamalai, Pollachi), direct & 1-transfer routes, crowding badges, unclipped route map labels, and leg styling. |

---

## 5. Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, MapLibre GL JS, Recharts, Lucide Icons, Google Fonts (Inter, Space Grotesk, IBM Plex Mono, Noto Sans Indic family)
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic, HTTPX
- **ML & Optimization:** XGBoost, LightGBM, Scikit-learn (Ridge, haversine DBSCAN), SciPy HiGHS (`scipy.optimize.milp`), NetworkX, NumPy, Pandas, Joblib
- **Geospatial & Live Data:** OpenStreetMap (Overpass API), OSRM (`continue_straight=true`), Open-Meteo Weather API, TomTom Traffic Flow API

---

## 6. AI / ML & Optimization — How the Model Is Developed

### 1. Dataset Generation (`backend/data/dataset_generator.py`)
- Generates a deterministic 90-day hourly dataset across all 19 corridors: `90 × 24 × 19 = 41,040 rows`.
- Models realistic bimodal Indian commute peaks, weekend market shifts, monsoon rainfall waves, traffic congestion index, road speed, event surges, and temporal lag autocorrelation (`lag_1h`, `lag_24h`, `lag_168h`, `rolling_3h_mean`).

### 2. Feature Engineering & Training (`backend/ml/demand_forecaster.py`)
- **Chronological 80/20 split** (days 1–72 train, days 73–90 holdout) — no random data leakage.
- **Ensemble model:** `0.55 × XGBoost + 0.45 × LightGBM`, benchmarked against a `Ridge` linear baseline.
- **Holdout performance (synthetic dataset):** **`R² = 0.985`**, **`MAE = 7.24` passengers**.
- **Inference lag consistency:** Inference builds lag features from the last 28 days of realized history (matching training-time lag semantics).
- **Uncertainty quantification:** Split-conformal 5th–95th residual quantiles per corridor give a proper **90% prediction band**.
- **Explainability:** Exact **weighted-ensemble TreeSHAP** (`0.55 × SHAP_XGB + 0.45 × SHAP_LGBM`), with post-model adjustments (e.g., extreme surge beyond training range) disclosed explicitly.

### 3. Fleet & Schedule Optimization (`backend/ml/fleet_optimizer.py`)
- **SciPy HiGHS MILP** integer optimizer minimizes passenger overload with **strict fleet conservation (`115/115`)**, **equity minimum-service floors**, and **donor safety (`≤ 90%`)**. If bounds ever have to relax, status is honestly reported as `OPTIMAL_RELAXED`.
- **Monte Carlo discrete-event headway simulation** (`heapq` priority queue, 6 replications) models bus bunching and computes threshold holding times at each corridor's timing hub.

### 4. Spatial Intelligence (`hotspot_clustering.py` & `route_optimizer.py`)
- **DBSCAN** with spherical **haversine** distance (`ε = 0.95 km`) flags underserved fringe clusters and routes a proposed feeder loop over the cached OSM road graph.
- **NetworkX** evaluates traffic-aware corridor bypasses while enforcing essential-stop preservation (hospitals, hubs, colleges, IT parks).

---

## 7. Data Transparency

| Data Layer | Status | Source |
| --- | --- | --- |
| Roads, lakes & 50 km basemap | **Real open data** | OpenStreetMap (2,151 cached features) |
| Corridor road geometry | **Real open data** | OSRM (`continue_straight=true`, 629 KB cache) |
| Live weather | **Real live data** | Open-Meteo API (no key required) |
| Live road speeds | **Real live data** | TomTom Traffic Flow API (requires `TOMTOM_API_KEY`) |
| Bus route IDs & stops | **Curated model** | Coimbatore TNSTC-inspired 19-route configuration |
| 90-day ridership history & bus dots | **Synthetic / simulated** | Deterministic generator + physics glide on OSRM roads |
| CO₂ & financial savings | **Modelled estimates** | Disclosed planning formulas & assumptions |

---

## 8. Quick Start

```bash
git clone https://github.com/dharaneesh-sys/transitiq-coimbatore.git
cd transitiq-coimbatore

# First-time setup (creates backend/.venv, installs Python & npm deps)
./setup.sh

# Optional: enable live Coimbatore traffic speeds (free key, no credit card)
cp backend/.env.example backend/.env
# Edit backend/.env and set TOMTOM_API_KEY=your_key

# Run both backend (:8000) and frontend (:5173)
./start.sh
```

Open **`http://127.0.0.1:5173`** in your browser.

---

## 9. FAQs

**Q: Are the buses in "Find a bus" real live TNSTC buses?**  
A: No. The stops, towns, road paths, weather, and TomTom traffic speeds are real, but TNSTC does not publish a live public GPS/GTFS feed. Route IDs, waiting times, and crowding are clearly disclosed planning simulations inspired by real Coimbatore corridors.

**Q: Why not just use Google Maps?**  
A: Google Maps helps *one rider* find a route. TRANSITIQ helps the *transport authority* optimize the **entire bus fleet** with mathematical guarantees (fleet conservation, equity floors, donor safety) and continues working **offline**.

**Q: Does clicking "Heavy" traffic always turn route colors red?**  
A: Route colors show **bus passenger crowding** (`Green < 85%`, `Amber 85–100%`, `Red > 100%`), not road speed. Heavy traffic slows bus icons, increases travel time, triggers bypass recommendations, and raises bunching risk; combined with rain or passenger surge, routes turn red until the AI redistributes buses.

**Q: Is the ML accuracy (`R² = 0.985`) real-world TNSTC accuracy?**  
A: No — it measures fit on a held-out chronological window of our synthetic 90-day Coimbatore dataset. It validates the full training, validation, and explainability pipeline; real TNSTC ticketing CSVs can be dropped in and retrained live via **Retrain models live**.

**Q: How does Offline Edge Mode work?**  
A: Click **Works offline** in the header. MapLibre switches from live OSM raster tiles to the locally cached `coimbatore_offline_basemap.geojson` (2,151 features) and `osrm_geometries.json` (629 KB). All route rendering, bus motion, ML forecasting, and MILP optimization continue locally with zero internet.

**Q: Will my TomTom API key be committed to GitHub?**  
A: No. `backend/.env` is listed in `.gitignore` and never tracked by Git.
