#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

cd "$ROOT_DIR"
echo "[deploy] Root: $ROOT_DIR"

echo "[deploy] Installing dependencies..."
npm ci

echo "[deploy] Building backend and frontend..."
npm run build

echo "[deploy] Running Prisma migrations..."
(
  cd "$ROOT_DIR/apps/backend"
  npx prisma migrate deploy
)

echo "[deploy] Done."
echo "[deploy] Optional first-time seed (WARNING: reset demo data):"
echo "  RUN_SEED=1 $ROOT_DIR/deploy/server/seed-once.sh"
