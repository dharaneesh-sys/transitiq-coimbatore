# TRANSITIQ 2.0 — Coimbatore Offline Edge AI Transit Optimizer

An offline-first AI/ML & Operations Research control room for **Coimbatore TNSTC** bus corridors (6 real arterial corridors, 22 verified GPS stops, 32 conserved buses, and 776 cached OpenStreetMap road/lake features).

## Quick Start

```bash
chmod +x start.sh
./start.sh
```

Open **http://127.0.0.1:5173** in your browser. Backend API docs are available at **http://127.0.0.1:8000/docs**.

## Key Technical Highlights

- **Demand Forecasting (ML Ensemble):** `XGBoost` + `LightGBM` (benchmarked against `Ridge Regression`) trained on a 12,960-row 90-day hourly Coimbatore telemetry corpus with a chronological 80/20 split (zero leakage).
- **Explainable AI (TreeSHAP):** Per-corridor feature attribution directly from the XGBoost booster (`pred_contribs=True`).
- **Global Fleet Optimization (MILP):** `scipy.optimize.milp` (HiGHS) integer solver optimizing bus reallocation under hard fleet conservation (`32/32`) and minimum-service equity floors — compared live against a greedy heuristic baseline.
- **Anti-Bunching Holding Control:** Predicts headway variance ($\text{CV}_h$) under Coimbatore traffic volatility and recommends control-point hold seconds at timing hubs (`Lakshmi Mills`, `Ganapathy`, `Sungam`, `Saibaba Colony`, `Hopes`, `Town Hall/CMCH`).
- **Unsupervised Hotspot Discovery:** `scikit-learn DBSCAN` over scenario-modulated GPS pings to flag underserved fringe zones and propose express feeder loops.
- **Traffic-Aware Bypass Routing:** `NetworkX` Dijkstra routing over Coimbatore arterials & elevated flyovers (G.D. Naidu Flyover, Trichy Rd Flyover, Vilankurichi IT Link, Ukkadam Lake-Bund Direct).
- **True Offline Edge Mode:** Toggle **Online OSM ↔ Offline edge** in the header — switches cleanly between CartoDB Dark Matter tiles and the locally cached 377 KB Coimbatore OSM vector basemap (`backend/data/coimbatore_offline_basemap.geojson`) + OSRM road-snapped polylines (`backend/data/osrm_geometries.json`).

## Tests & Verification

```bash
# Backend ML & OR tests
cd backend && .venv/bin/pytest -v tests/test_engine.py

# Frontend type-check & production build
cd frontend && npx tsc --noEmit && npm run build
```

## Data Provenance

Stop coordinates, corridor alignments, OSRM polylines, and the 776-feature OSM offline basemap represent real Coimbatore geography. The 90-day hourly ridership dataset (`backend/data/coimbatore_telemetry_90d.csv`) is a deterministic, calibrated telemetry corpus designed for repeatable benchmarking and offline demonstrations.
