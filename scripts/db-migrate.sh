#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT_DIR/.env" ]; then
  POSTGRES_USER=$(grep -E '^POSTGRES_USER=' "$ROOT_DIR/.env" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'")
  POSTGRES_DB=$(grep -E '^POSTGRES_DB=' "$ROOT_DIR/.env" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'")
  DATABASE_URL=$(grep -E '^DATABASE_URL=' "$ROOT_DIR/.env" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'")
fi

DB_USER="${POSTGRES_USER:-jobhunter}"
DB_NAME="${POSTGRES_DB:-ai_job_hunter}"

if docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^ai-job-hunter-postgres$'; then
  echo "Running migrations inside Docker container ai-job-hunter-postgres..."
  docker exec -i ai-job-hunter-postgres psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 < "$ROOT_DIR/infra/migrations/001_init_schema.sql"
  docker exec -i ai-job-hunter-postgres psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 < "$ROOT_DIR/infra/migrations/002_seed_data.sql"
  echo "Verifying tables..."
  docker exec -i ai-job-hunter-postgres psql -U "$DB_USER" -d "$DB_NAME" -c "\dt"
  docker exec -i ai-job-hunter-postgres psql -U "$DB_USER" -d "$DB_NAME" -c "SELECT slug, source_type, connector_type, requires_manual_import FROM job_sources ORDER BY slug;"
elif command -v psql >/dev/null 2>&1 && [ -n "${DATABASE_URL:-}" ]; then
  echo "Running migrations via local psql using DATABASE_URL..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT_DIR/infra/migrations/001_init_schema.sql"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT_DIR/infra/migrations/002_seed_data.sql"
  psql "$DATABASE_URL" -c "\dt"
else
  echo "Error: Neither ai-job-hunter-postgres container is running nor psql + DATABASE_URL is available."
  echo "Start Docker containers first with: npm run db:up"
  exit 1
fi
