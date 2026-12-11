#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUP_DIR"

DB_USER="jobhunter"
DB_NAME="ai_job_hunter"
if [ -f "$ROOT_DIR/.env" ]; then
  DB_USER=$(grep -E '^POSTGRES_USER=' "$ROOT_DIR/.env" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || echo "jobhunter")
  DB_NAME=$(grep -E '^POSTGRES_DB=' "$ROOT_DIR/.env" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || echo "ai_job_hunter")
fi

STAMP=$(date +"%Y%m%d_%H%M%S")
OUT_FILE="$BACKUP_DIR/${DB_NAME}_${STAMP}.sql.gz"

docker exec ai-job-hunter-postgres pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$OUT_FILE"
echo "Backup saved to $OUT_FILE"
