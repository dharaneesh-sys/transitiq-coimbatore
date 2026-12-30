#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== TRANSITIQ 2.0 — Environment & Dependency Setup ==="

# 1. Check Node.js & npm
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "ERROR: Node.js (>= 20) and npm are required. Install Node.js from https://nodejs.org/ and retry." >&2
  exit 1
fi
echo "[OK] Node $(node --version) / npm $(npm --version)"

# 2. Create Python 3.11/3.12 virtual environment (prefers uv for fast prebuilt ML wheels)
cd "$ROOT_DIR/backend"
if [[ ! -x ".venv/bin/python" ]]; then
  echo "Creating Python virtual environment at backend/.venv ..."
  if command -v uv >/dev/null 2>&1; then
    uv venv --python 3.12 .venv || uv venv --python 3.11 .venv || uv venv .venv
  elif command -v python3.12 >/dev/null 2>&1; then
    python3.12 -m venv .venv
  elif command -v python3.11 >/dev/null 2>&1; then
    python3.11 -m venv .venv
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m venv .venv
  else
    echo "ERROR: Python 3.11+ (or uv) is required." >&2
    exit 1
  fi
fi

echo "Installing backend Python dependencies from backend/requirements.txt ..."
if command -v uv >/dev/null 2>&1; then
  uv pip install --python .venv/bin/python -r requirements.txt
else
  .venv/bin/python -m pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt
fi

# 3. Verify synthetic telemetry dataset & trained model artifacts exist
if [[ ! -f "$ROOT_DIR/backend/data/coimbatore_telemetry_90d.csv" ]]; then
  echo "Generating deterministic 90-day synthetic telemetry corpus..."
  .venv/bin/python data/dataset_generator.py
fi

echo "Verifying ML ensemble & conformal calibration artifacts..."
.venv/bin/python -c "from ml.demand_forecaster import DemandForecaster; DemandForecaster()"

# 4. Install frontend dependencies
cd "$ROOT_DIR/frontend"
echo "Installing frontend packages..."
if [[ -f "package-lock.json" ]]; then
  npm ci --no-audit --no-fund || npm install --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi

echo ""
echo "=== Setup Complete ==="
echo "Run ./start.sh to launch the backend (:8000) and frontend (:5173)."
