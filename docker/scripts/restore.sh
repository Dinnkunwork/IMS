#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# IMS Restore Script (Pasangan 100% sinkron dengan docker/scripts/backup.sh)
# Penggunaan: ./docker/scripts/restore.sh backups/<timestamp>
# Catatan: Pastikan docker/secrets/ims_master_key sudah sesuai dengan versi backup!
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT_DIR}"

BACKUP_PATH="${1:-}"
if [ -z "${BACKUP_PATH}" ] || [ ! -d "${BACKUP_PATH}" ]; then
  echo "Penggunaan: $0 <folder_backup>" >&2
  echo "Contoh    : $0 backups/20261202_023000" >&2
  exit 1
fi

PG_DUMP_FILE="${BACKUP_PATH}/ims_postgres.dump"
MINIO_TAR_FILE="${BACKUP_PATH}/ims_minio_data.tar.gz"

if [ ! -f "${PG_DUMP_FILE}" ]; then
  echo "[ERROR] File tidak ditemukan: ${PG_DUMP_FILE}" >&2
  exit 1
fi
if [ ! -f "${MINIO_TAR_FILE}" ]; then
  echo "[ERROR] File tidak ditemukan: ${MINIO_TAR_FILE}" >&2
  exit 1
fi

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

MINIO_VOLUME="$(docker inspect ims-minio --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' 2>/dev/null || true)"
MINIO_VOLUME="${MINIO_VOLUME:-ims_ims_minio_data}"

echo "PERINGATAN: Proses ini akan menimpa seluruh database PostgreSQL dan data MinIO saat ini!"
if [ "${IMS_RESTORE_YES:-false}" != "true" ] && [ -t 0 ]; then
  read -r -p "Lanjutkan restore dari '${BACKUP_PATH}'? (ketik YES untuk lanjut): " CONFIRM
  if [ "${CONFIRM}" != "YES" ]; then
    echo "Restore dibatalkan."
    exit 0
  fi
fi

echo "[1/4] Menghentikan sementara ims-app & ims-minio..."
docker compose stop ims-app ims-minio || true
docker compose up -d ims-postgres

echo "[2/4] Memulihkan PostgreSQL dari ${PG_DUMP_FILE}..."
docker exec -i ims-postgres pg_restore \
  -U "${POSTGRES_USER:-ims}" \
  -d "${POSTGRES_DB:-ims}" \
  --clean --if-exists --no-owner \
  < "${PG_DUMP_FILE}"

echo "[3/4] Memulihkan volume MinIO (${MINIO_VOLUME}) dari ${MINIO_TAR_FILE}..."
docker run --rm \
  -v "${MINIO_VOLUME}:/data" \
  -v "$(realpath "${BACKUP_PATH}"):/backup:ro" \
  alpine:3.21 \
  sh -c 'rm -rf /data/* /data/.[!.]* /data/..?* 2>/dev/null || true; tar -xzf /backup/ims_minio_data.tar.gz -C /data'

echo "[4/4] Menyalakan kembali seluruh layanan IMS..."
docker compose up -d

echo "Restore selesai! Verifikasi health: curl -s http://localhost:${IMS_HOST_PORT:-3000}/api/health"
