#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# IMS Backup Script (PostgreSQL + MinIO Data Volume)
# Catatan: IMS_MASTER_KEY TIDAK dibackup di sini — simpan terpisah di brankas!
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT_DIR}"

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

if ! docker ps --format '{{.Names}}' | grep -qx "ims-postgres"; then
  echo "[ERROR] Container 'ims-postgres' tidak sedang berjalan." >&2
  exit 1
fi

MINIO_VOLUME="$(docker inspect ims-minio --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' 2>/dev/null || true)"
MINIO_VOLUME="${MINIO_VOLUME:-ims_ims_minio_data}"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TARGET_DIR="${BACKUP_DIR}/${TIMESTAMP}"
mkdir -p "${TARGET_DIR}"

echo "[1/2] Dumping PostgreSQL (ims-postgres)..."
docker exec ims-postgres pg_dump \
  -U "${POSTGRES_USER:-ims}" \
  -d "${POSTGRES_DB:-ims}" \
  --format=custom \
  > "${TARGET_DIR}/ims_postgres.dump"

echo "[2/2] Archiving MinIO data volume (${MINIO_VOLUME})..."
docker run --rm \
  -v "${MINIO_VOLUME}:/data:ro" \
  -v "$(realpath "${TARGET_DIR}"):/backup" \
  alpine:3.21 \
  tar -czf /backup/ims_minio_data.tar.gz -C /data .

echo "Backup selesai: ${TARGET_DIR}"
ls -lh "${TARGET_DIR}"
