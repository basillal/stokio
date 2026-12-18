#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"

echo "============================================="
echo "   Starting Stokio Stock Market Engine       "
echo "============================================="

# 1. Start Python FastAPI backend
echo "[1/2] Launching FastAPI Backend on http://localhost:8000 ..."
cd "$DIR/backend"
PYTHONPATH=. "$DIR/.venv/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000 --reload &
BACKEND_PID=$!

# 2. Start Angular Frontend
echo "[2/2] Launching Angular Frontend on http://localhost:4200 ..."
cd "$DIR/frontend"
npm start &
FRONTEND_PID=$!

cleanup() {
    echo ""
    echo "Stopping Stokio servers..."
    kill $BACKEND_PID 2>/dev/null || true
    kill $FRONTEND_PID 2>/dev/null || true
    exit 0
}

trap cleanup SIGINT SIGTERM

echo "Stokio is running!"
echo "- Web Dashboard: http://localhost:4200"
echo "- Backend API & Swagger: http://localhost:8000/docs"
echo "Press Ctrl+C to terminate both servers."

wait

