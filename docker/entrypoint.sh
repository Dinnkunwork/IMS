#!/usr/bin/env sh
set -eu

# 1. Validasi Master Key Credential Vault dapat dibaca oleh UID 1001 (nextjs)
if [ -n "${IMS_MASTER_KEY_FILE:-}" ]; then
  if [ ! -r "${IMS_MASTER_KEY_FILE}" ]; then
    echo "[ims-entrypoint] ERROR: File ${IMS_MASTER_KEY_FILE} tidak dapat dibaca oleh user $(id -u):$(id -g)." >&2
    echo "[ims-entrypoint] Jalankan di host: chmod 700 docker/secrets && chmod 444 docker/secrets/ims_master_key" >&2
    exit 1
  fi
fi

# 2. Auto-sync schema & idempotent seed saat startup (bisa dilewati dengan IMS_SKIP_AUTO_INIT=true)
if [ "${IMS_SKIP_AUTO_INIT:-false}" != "true" ]; then
  echo "[ims-entrypoint] Menyinkronkan schema PostgreSQL (prisma db push)..."
  prisma db push --skip-generate

  echo "[ims-entrypoint] Menjalankan idempotent seed (SQL constraints, Super Admin, templates, MinIO buckets)..."
  node /app/prisma/seed.cjs
fi

echo "[ims-entrypoint] Menjalankan IMS server..."
exec "$@"
