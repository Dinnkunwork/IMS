#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# IMS Backup Script (PostgreSQL + MinIO Volume)
# Catatan: IMS_MASTER_KEY TIDAK dibackup di sini — simpan terpisah di brankas!
# ==============================================================================

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TARGET_DIR="${BACKUP_DIR}/${TIMESTAMP}"
mkdir -p "${TARGET_DIR}"

echo "[1/2] Dumping PostgreSQL..."
docker exec ims-postgres pg_dump \
  -U "${POSTGRES_USER:-ims}" \
  -d "${POSTGRES_DB:-ims}" \
  --format=custom \
  > "${TARGET_DIR}/ims_postgres.dump"

echo "[2/2] Archiving MinIO data volume..."
docker run --rm \
  -v ims_ims_minio_data:/data:ro \
  -v "$(realpath "${TARGET_DIR}"):/backup" \
  alpine:3.21 \
  tar -czf /backup/ims_minio_data.tar.gz -C /data .

echo "Backup selesai: ${TARGET_DIR}"
