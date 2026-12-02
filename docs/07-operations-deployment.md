# Operations, Deployment & Production Hardening Guide — IMS

Panduan operasional untuk men-deploy, memperbarui, mencadangkan (backup), memulihkan (restore), dan mengamankan **Infrastructure Management System (IMS)** di lingkungan *on-premise* internal (Ubuntu 22.04/24.04 LTS & Linux).

---

## 1. Prasyarat Server On-Premise

- **OS:** Linux (Ubuntu 22.04/24.04 LTS, Debian 12, Rocky/AlmaLinux 9)
- **Runtime:** Docker Engine 24+ & Docker Compose v2 (`docker compose`)
- **Resource Minimum:** 2 vCPU, 2 GB RAM (4 GB direkomendasikan), 20 GB Disk (+ kapasitas storage untuk arsip report & backup config firewall)
- **Reverse Proxy TLS:** Caddy atau Nginx internal untuk terminasi HTTPS (wajib agar cookie `Secure` & Clipboard API browser aktif penuh). IMS menyediakan profile opsional `--profile https` berbasis Caddy bawaan.

---

## 2. Instalasi Cepat di Server (2 Perintah)

Container `ims-app` kini dilengkapi **BuildKit cache mount** untuk build ulang cepat di server, serta **`docker/entrypoint.sh`** yang otomatis menjalankan `prisma db push` dan idempotent `seed.cjs` (SQL constraints, Super Admin, default settings, 5 template SOP, dan private buckets MinIO) saat startup.

```bash
# 1. Clone repository & jalankan setup otomatis (.env + Master Key Vault)
git clone https://github.com/Dinnkunwork/IMS.git
cd IMS
./scripts/setup.sh

# 2. Build & jalankan stack (schema DB + seed + bucket MinIO berjalan otomatis)
DOCKER_BUILDKIT=1 docker compose up -d --build

# 3. Verifikasi status & health check
docker compose ps
curl -s http://localhost:3000/api/health
```

> **Mode Non-Interaktif (Automation / Ansible):**
> ```bash
> IMS_APP_URL="https://ims.corp.local" ./scripts/setup.sh --non-interactive
> DOCKER_BUILDKIT=1 docker compose up -d --build
> ```

> **Penting:** Backup file `docker/secrets/ims_master_key` secara terpisah (offline/brankas). Tanpa file ini, kredensial di Vault tidak dapat didekripsi saat disaster recovery.

---

## 3. Upgrade / Update di Server (Fast Rebuild)

Karena `Dockerfile` memakai single `base` stage + BuildKit cache mount (`/root/.npm` & `/app/.next/cache`) dan `entrypoint.sh` menyinkronkan skema secara otomatis:

```bash
cd /path/to/IMS
git pull
DOCKER_BUILDKIT=1 docker compose up -d --build
```

---

## 4. Reverse Proxy HTTPS Internal

### Opsi A — Menggunakan Profile Caddy Bawaan
Pastikan `IMS_DOMAIN`, `NEXT_PUBLIC_APP_URL`, dan `BETTER_AUTH_URL` di `.env` sudah diset ke domain internal (mis. `ims.corp.local`), lalu jalankan:

```bash
DOCKER_BUILDKIT=1 docker compose --profile https up -d --build
```

### Opsi B — Caddy / Nginx Eksternal di Host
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

## 5. Backup & Disaster Recovery

### 5.1. Menjalankan Backup Otomatis Harian
Script [backup.sh](../docker/scripts/backup.sh) melakukan dump PostgreSQL (`--format=custom`) dan mengarsipkan seluruh volume data MinIO (`ims_minio_data.tar.gz`):

```bash
# Uji manual
./docker/scripts/backup.sh

# Jadwalkan via cron host setiap pukul 02:30
30 2 * * * cd /opt/IMS && BACKUP_DIR=/mnt/nas/ims-backups ./docker/scripts/backup.sh >> /var/log/ims-backup.log 2>&1
```

### 5.2. Prosedur Restore
Pastikan `docker/secrets/ims_master_key` sudah dikembalikan ke versi yang cocok, lalu jalankan script [restore.sh](../docker/scripts/restore.sh) yang berpasangan 100% dengan `backup.sh`:

```bash
./docker/scripts/restore.sh backups/<timestamp>
```

---

## 6. Rotasi Master Key Credential Vault (Zero-Downtime KEK Rotation)

```bash
# 1. Generate KEK versi 2 baru
openssl rand -hex 32 > docker/secrets/ims_master_key_v2
chmod 444 docker/secrets/ims_master_key_v2

# 2. Jalankan script rotasi di dalam container ims-app (membungkus ulang DEK tanpa mengubah ciphertext secret)
docker exec \
  -e IMS_MASTER_KEY_V1="$(cat docker/secrets/ims_master_key)" \
  -e IMS_MASTER_KEY_V2="$(cat docker/secrets/ims_master_key_v2)" \
  -e IMS_MASTER_KEY_VERSION=2 \
  ims-app node scripts/rotate-kek.cjs

# 3. Setelah sukses, ganti docker/secrets/ims_master_key dengan v2, set IMS_MASTER_KEY_VERSION=2 di .env, lalu restart:
mv docker/secrets/ims_master_key_v2 docker/secrets/ims_master_key
docker compose up -d
```

---

## 7. Production Security Hardening Checklist

- [ ] Ganti password default Super Admin segera setelah login pertama & aktifkan **2FA TOTP** di `/settings`.
- [ ] Pastikan `BETTER_AUTH_SECRET`, `POSTGRES_PASSWORD`, `MINIO_SECRET_KEY`, dan `ims_master_key` menggunakan nilai acak unik (otomatis dibuat oleh `./scripts/setup.sh`).
- [ ] Pastikan port PostgreSQL (`5432`) dan MinIO API (`9000`) **tidak diekspos** ke jaringan eksternal; MinIO Console (`9001`) terikat hanya ke `127.0.0.1`.
- [ ] Jalankan aplikasi di belakang Reverse Proxy HTTPS internal (`NEXT_PUBLIC_APP_URL=https://...`).
- [ ] Simpan salinan offline `ims_master_key` terpisah dari folder backup PostgreSQL.
- [ ] Uji prosedur restore (`./docker/scripts/restore.sh`) di server staging minimal sekali setiap kuartal.
