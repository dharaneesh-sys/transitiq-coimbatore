#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  local code=$?
  trap - EXIT INT TERM
  echo ""
  echo "Shutting down TRANSITIQ services..."
  [[ -n "$FRONTEND_PID" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  [[ -n "$BACKEND_PID" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  exit "$code"
}
trap cleanup EXIT INT TERM

# Environment & dependency sanity checks
if [[ ! -x "$ROOT_DIR/backend/.venv/bin/uvicorn" ]] || [[ ! -d "$ROOT_DIR/frontend/node_modules" ]]; then
  echo "Dependencies missing — running ./setup.sh first..."
  if [[ -x "$ROOT_DIR/setup.sh" ]]; then
    "$ROOT_DIR/setup.sh"
  else
    bash "$ROOT_DIR/setup.sh"
  fi
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "ERROR: npm not found in PATH. Please install Node.js 20+ and retry." >&2
  exit 1
fi

echo "Starting FastAPI backend on http://127.0.0.1:${BACKEND_PORT} ..."
(
  cd "$ROOT_DIR/backend"
  exec "$ROOT_DIR/backend/.venv/bin/uvicorn" api.main:app --host 127.0.0.1 --port "$BACKEND_PORT"
) &
BACKEND_PID=$!

# Wait briefly for backend readiness
for _ in {1..25}; do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "ERROR: Backend failed to start (port ${BACKEND_PORT} may already be in use)." >&2
    exit 1
  fi
  if command -v curl >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:${BACKEND_PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.3
done

echo "Starting Vite frontend on http://127.0.0.1:${FRONTEND_PORT} ..."
(
  cd "$ROOT_DIR/frontend"
  exec npm run dev -- --host 127.0.0.1 --port "$FRONTEND_PORT"
) &
FRONTEND_PID=$!

echo ""
echo "TRANSITIQ 2.0 is running:"
echo "  Management & Passenger UI : http://127.0.0.1:${FRONTEND_PORT}"
echo "  FastAPI OpenAPI Docs      : http://127.0.0.1:${BACKEND_PORT}/docs"
echo "Press Ctrl+C to stop both servers."
wait
