#!/bin/sh
set -e

mc alias set ims http://ims-minio:9000 "${MINIO_ACCESS_KEY}" "${MINIO_SECRET_KEY}"

for bucket in ims-attachments ims-firewall-configs ims-reports ims-branding; do
  mc mb --ignore-existing "ims/${bucket}"
  mc anonymous set none "ims/${bucket}"
done

echo "IMS MinIO buckets initialized (all private)."
