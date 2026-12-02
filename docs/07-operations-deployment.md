# Operations, Deployment & Production Hardening Guide — IMS

Panduan operasional untuk men-deploy, mencadangkan (backup), memulihkan (restore), dan mengamankan **Infrastructure Management System (IMS)** di lingkungan *on-premise* internal.

---

## 1. Prasyarat Server On-Premise

- **OS:** Linux (Ubuntu 22.04/24.04 LTS, Debian 12, Rocky/AlmaLinux 9)
- **Runtime:** Docker Engine 24+ & Docker Compose v2
- **Resource Minimum:** 2 vCPU, 2 GB RAM (4 GB direkomendasikan), 20 GB Disk (+ kapasitas storage untuk arsip report & backup config firewall)
- **Reverse Proxy TLS:** Caddy atau Nginx internal untuk terminasi HTTPS (wajib agar cookie `Secure` & Clipboard API browser aktif penuh).

---

## 2. Langkah Deployment Pertama (Docker Compose 3 Container)

```bash
# 1. Clone repository
git clone https://github.com/Dinnkunwork/IMS.git
cd IMS

# 2. Siapkan environment file
cp .env.example .env
# Edit .env: isi BETTER_AUTH_SECRET, POSTGRES_PASSWORD, MINIO_SECRET_KEY, dan URL internal HTTPS

# 3. Generate Master Key (KEK) 32-byte untuk Credential Vault
# PENTING (Ubuntu 24.04): Container ims-app berjalan sebagai UID 1001 (nextjs).
# Gunakan folder chmod 700 + file chmod 444 (atau chown 1001:1001 + chmod 400) agar container bisa membacanya tanpa EACCES!
mkdir -p docker/secrets
chmod 700 docker/secrets
openssl rand -hex 32 > docker/secrets/ims_master_key
chmod 444 docker/secrets/ims_master_key
# Backup file ims_master_key ini secara terpisah (offline/brankas)!

# 4. Build dan jalankan 3 container inti (ims-postgres, ims-minio, ims-app)
docker compose -f docker/docker-compose.yml --env-file .env up -d --build

# 5. Terapkan schema database, SQL constraints (pg_trgm, CHECK, partial unique), dan seed Super Admin
docker exec ims-app npx prisma db push
docker exec ims-app node prisma/seed.cjs

# 6. Verifikasi health check
curl -s http://localhost:3000/api/health
```

---

## 3. Reverse Proxy HTTPS Internal (Contoh Caddyfile)

```caddyfile
ims.corp.local {
    tls internal
    reverse_proxy 127.0.0.1:3000 {
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
    }
}
```

---

## 4. Backup & Disaster Recovery

### 4.1. Menjalankan Backup Otomatis Harian
Script [backup.sh](../docker/scripts/backup.sh) melakukan dump PostgreSQL (`--format=custom`) dan mirror seluruh bucket MinIO (`ims-attachments`, `ims-firewall-configs`, `ims-reports`, `ims-branding`):

```bash
# Uji manual
./docker/scripts/backup.sh

# Jadwalkan via cron host setiap pukul 02:30
30 2 * * * cd /opt/IMS && BACKUP_DIR=/mnt/nas/ims-backups ./docker/scripts/backup.sh >> /var/log/ims-backup.log 2>&1
```

### 4.2. Prosedur Restore
```bash
# 1. Pastikan IMS_MASTER_KEY (docker/secrets/ims_master_key) sudah dikembalikan ke versi yang cocok
# 2. Restore PostgreSQL
docker exec -i ims-postgres pg_restore -U ims -d ims --clean --if-exists < backups/<timestamp>/ims_postgres.dump

# 3. Restore MinIO buckets via mc mirror
docker run --rm --network ims_ims-net \
  -v /path/to/backups/<timestamp>/minio:/backup \
  -e MINIO_ACCESS_KEY=... -e MINIO_SECRET_KEY=... \
  minio/mc sh -c 'mc alias set ims http://ims-minio:9000 "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY" && mc mirror --overwrite /backup ims'
```

---

## 5. Rotasi Master Key Credential Vault (Zero-Downtime KEK Rotation)

```bash
# 1. Generate KEK versi 2 baru
openssl rand -hex 32 > docker/secrets/ims_master_key_v2
chmod 400 docker/secrets/ims_master_key_v2

# 2. Jalankan script rotasi (membungkus ulang DEK tanpa menyentuh ciphertext secret)
IMS_MASTER_KEY_V1=$(cat docker/secrets/ims_master_key) \
IMS_MASTER_KEY_V2=$(cat docker/secrets/ims_master_key_v2) \
IMS_MASTER_KEY_VERSION=2 \
npm run vault:rotate-kek

# 3. Setelah sukses, ganti docker/secrets/ims_master_key dengan v2 dan set IMS_MASTER_KEY_VERSION=2 di .env
```

---

## 6. Production Security Hardening Checklist

- [ ] Ganti password default Super Admin segera setelah login pertama & aktifkan **2FA TOTP** di `/settings`.
- [ ] Pastikan `BETTER_AUTH_SECRET`, `POSTGRES_PASSWORD`, `MINIO_SECRET_KEY`, dan `ims_master_key` menggunakan nilai acak unik (`openssl rand -hex 32`).
- [ ] Pastikan port PostgreSQL (`5432`) dan MinIO API (`9000`) **tidak diekspos** ke jaringan eksternal; MinIO Console (`9001`) terikat hanya ke `127.0.0.1`.
- [ ] Jalankan aplikasi di belakang Reverse Proxy HTTPS internal (`NEXT_PUBLIC_APP_URL=https://...`).
- [ ] Simpan salinan offline `ims_master_key` terpisah dari folder backup PostgreSQL.
- [ ] Uji prosedur restore di server staging minimal sekali setiap kuartal.
