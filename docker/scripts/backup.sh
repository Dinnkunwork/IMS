#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# IMS Backup Script (PostgreSQL + MinIO)
# Catatan: IMS_MASTER_KEY TIDAK dibackup di sini — simpan terpisah di brankas!
# ==============================================================================

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TARGET_DIR="${BACKUP_DIR}/${TIMESTAMP}"
mkdir -p "${TARGET_DIR}/minio"

echo "[1/2] Dumping PostgreSQL..."
docker exec ims-postgres pg_dump \
  -U "${POSTGRES_USER:-ims}" \
  -d "${POSTGRES_DB:-ims}" \
  --format=custom \
  > "${TARGET_DIR}/ims_postgres.dump"

echo "[2/2] Mirroring MinIO buckets..."
docker run --rm --network ims_ims-net \
  -v "$(realpath "${TARGET_DIR}/minio"):/backup" \
  -e MINIO_ACCESS_KEY="${MINIO_ACCESS_KEY:-ims_minio_admin}" \
  -e MINIO_SECRET_KEY="${MINIO_SECRET_KEY:-ims_minio_change_me}" \
  minio/mc:RELEASE.2025-04-16T18-13-26Z \
  sh -c 'mc alias set ims http://ims-minio:9000 "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY" && mc mirror --overwrite ims /backup'

echo "Backup selesai: ${TARGET_DIR}"
