#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

if [[ "${RUN_SEED:-0}" != "1" ]]; then
  echo "[seed] Aborted."
  echo "[seed] This seed script deletes existing data and recreates demo records."
  echo "[seed] To continue, run: RUN_SEED=1 $ROOT_DIR/deploy/server/seed-once.sh"
  exit 1
fi

cd "$ROOT_DIR/apps/backend"
echo "[seed] Running destructive seed..."
npx ts-node prisma/seed.ts
echo "[seed] Done."
