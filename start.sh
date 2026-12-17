#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
  echo "[start] Created .env from .env.example"
fi

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  if [ -z "${POSTGRES_PASSWORD:-}" ] && ! grep -q '^POSTGRES_PASSWORD=.' .env; then
    printf '\nPOSTGRES_PASSWORD=%s\n' "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')" >> .env
  fi
  echo "[start] Starting via Docker Compose..."
  # Image builds use host networking because bridge DNS does not resolve here.
  # Buildx refuses that unless --allow=network.host is passed, and
  # `docker compose up --build` cannot pass it.
  bake_file="$(mktemp /tmp/schreibmentor-bake.XXXXXX)"
  trap 'rm -f "$bake_file"' EXIT
  docker compose build --print > "$bake_file"
  docker buildx bake --allow=network.host -f "$bake_file"
  rm -f "$bake_file"
  trap - EXIT
  exec docker compose up --no-build
fi

echo "[start] Docker not available, starting manually..."

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "[start] Shutting down..."
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "[start] Setting up backend venv..."
cd backend
if [ ! -d .venv ]; then
  python3 -m venv .venv
fi
.venv/bin/python -m pip install --quiet -r requirements.txt

echo "[start] Installing frontend dependencies..."
cd ../frontend
if [ ! -d node_modules ]; then
  npm install --silent
fi

echo "[start] Backend:  http://127.0.0.1:8618 (docs: /docs)"
echo "[start] Frontend: http://localhost:8619"
echo "[start] Press Ctrl+C to stop."

(
  cd ../backend
  exec .venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8618
) &
BACKEND_PID=$!

npm run dev &
FRONTEND_PID=$!

wait
