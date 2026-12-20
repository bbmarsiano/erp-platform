#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

export TEST_DATABASE_URL="${TEST_DATABASE_URL:-postgresql://dflow_test:dflow_test@127.0.0.1:55432/dflow_erp_test}"
export DATABASE_URL="$TEST_DATABASE_URL"

echo "Starting PostgreSQL 16 test database..."
docker compose -f docker-compose.test.yml up -d --wait

echo "Applying Prisma migrations to TEST_DATABASE_URL..."
pnpm --filter @dflow/db exec prisma migrate deploy --schema prisma/schema.prisma

echo "Test database is ready."
echo "TEST_DATABASE_URL=${TEST_DATABASE_URL}"
