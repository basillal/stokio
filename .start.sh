#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

echo "============================================="
echo "   Starting Stokio Backend & Frontend        "
echo "============================================="

# 1. Start Python FastAPI backend
echo "[1/2] Starting FastAPI Backend on http://localhost:8000 ..."
cd "$DIR/backend"
PYTHONPATH=. "$DIR/.venv/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000 --reload &
BACKEND_PID=$!

# 2. Start Angular Frontend
echo "[2/2] Starting Angular Frontend on http://localhost:4200 ..."
cd "$DIR/frontend"
npm start &
FRONTEND_PID=$!

cleanup() {
    echo ""
    echo "Stopping Stokio servers..."
    kill "$BACKEND_PID" 2>/dev/null || true
    kill "$FRONTEND_PID" 2>/dev/null || true
    exit 0
}

trap cleanup SIGINT SIGTERM

echo ""
echo "Stokio is running!"
echo "- Frontend: http://localhost:4200"
echo "- Backend API Docs: http://localhost:8000/docs"
echo "Press Ctrl+C to stop both."

wait

