# System Architecture & Deployment — Infrastructure Management System (IMS)

## 1. Prinsip Arsitektur (Ramping & Efisien untuk On-Premise)

IMS dirancang sebagai **Modular Monolith Full-Stack TypeScript** menggunakan **Next.js App Router** dalam **3 container inti Docker Compose** (`ims-app`, `ims-postgres`, `ims-minio`). Seluruh komponen dipilih untuk meminimalkan konsumsi RAM/disk, menghilangkan dependensi eksternal (tanpa Redis, tanpa BullMQ, tanpa Elasticsearch, tanpa container headless Chromium), namun tetap tangguh untuk skala operasional tim IT internal.

```mermaid
flowchart TB
    subgraph Client["Internal Network / Browser (Tim IT)"]
        UI["Next.js Web UI (React + Tailwind + shadcn/ui)"]
    end

    subgraph DockerHost["On-Premise Docker Host (3-Container Stack)"]
        RP["Reverse Proxy Opsional (Nginx / Caddy - TLS Internal)"]
        subgraph App["ims-app (Next.js App Router Standalone - Node.js)"]
            RSC["Server Components (Direct Read via Service Layer)"]
            API["REST API /api/v1/* (Single Mutation & Integration Gate)"]
            AUTH["Better Auth (Session DB + Argon2id + 2FA TOTP + RBAC)"]
            SVC["Domain Services (CMDB, IPAM, Firewall, Vault, Runbook, Alert)"]
            PAR["Firewall Parsers (FortiGate, MikroTik, Firebox)"]
            REP["Report Engine (@react-pdf/renderer + ExcelJS)"]
            CRON["In-Process Scheduler (instrumentation.ts + pg_advisory_lock)"]
        end
        PG[("ims-postgres (PostgreSQL 16 + pg_trgm FTS + INET)")]
        MINIO[("ims-minio (MinIO S3 Storage)")]
    end

    subgraph External["Notifikasi Opsional (Outbound Internal)"]
        SMTP["SMTP Internal"]
        HOOK["Webhook (Telegram / Slack / Teams)"]
    end

    UI -->|HTTPS| RP
    RP -->|HTTP :3000| RSC
    RP -->|HTTP :3000| API
    RSC --> AUTH
    API --> AUTH
    AUTH --> SVC
    SVC --> PAR
    SVC --> REP
    SVC -->|Prisma ORM| PG
    SVC -->|AWS S3 SDK v3| MINIO
    REP -->|Archive Report| MINIO
    CRON -->|Advisory Lock| PG
    CRON -.-> SMTP
    CRON -.-> HOOK
```

---

## 2. Pemilihan Teknologi (Tech Stack Teroptimasi)

| Lapisan | Teknologi | Alasan Efisiensi |
| :--- | :--- | :--- |
| **Framework** | **Next.js 15+ (App Router, TypeScript)** | Satu codebase; Server Components membaca langsung Service Layer tanpa overhead HTTP hop internal. |
| **UI & Tabel** | **Tailwind CSS + shadcn/ui + Lucide + TanStack Table** | Ringan, konsisten, server-side pagination/filter untuk ribuan baris aset/IP/firewall rule. |
| **Validasi** | **Zod** | Single schema source untuk API validation, form UI, dan Bulk Import Excel/CSV. |
| **Database & Search** | **PostgreSQL 16 + Prisma ORM + `pg_trgm`** | Relasi CMDB kuat + Global Search `Ctrl+K` `< 30ms` memakai `pg_trgm` GIN index (tanpa Elasticsearch/Meilisearch). |
| **Object Storage** | **MinIO (S3) + `@aws-sdk/client-s3`** | Standar on-premise untuk lampiran runbook, backup config firewall, logo perusahaan, dan arsip report. |
| **Auth & 2FA** | **Better Auth (DB Session + Argon2id + Plugin 2FA TOTP)** | Menghilangkan ratusan baris boilerplate auth/session/TOTP custom sambil tetap 100% self-hosted di PostgreSQL. |
| **Enkripsi Vault** | **Node.js `node:crypto` (AES-256-GCM)** | Native, zero dependency pihak ketiga, Envelope Encryption KEK/DEK dengan AAD. |
| **Runbook Editor** | **Markdown-native Hybrid Editor + `mermaid` + `shiki`** | Penyimpanan bersih sebagai Markdown di PostgreSQL (diff/versioning ringan & akurat). |
| **IPAM Math** | **`ipaddr.js` + `BigInt` IPv4 / PostgreSQL `INET`** | Sorting IP akurat (`10.0.0.2` < `10.0.0.10`), kalkulasi utilisasi dan overlap langsung di SQL/TS. |
| **PDF & Excel Engine** | **`@react-pdf/renderer` + `exceljs` + Print CSS `@page`** | Render PDF formal langsung di Node.js tanpa container Chromium/Gotenberg (hemat ~1.5 GB image & ~500 MB RAM). |
| **Scheduler** | **`node-cron` via `src/instrumentation.ts` + `pg_try_advisory_lock`** | Penjadwalan cek expiry & alert aman tanpa Redis/worker container terpisah. |

---

## 3. Topologi Docker Compose (3 Container Inti)

Seluruh layanan berjalan di internal Docker network `ims-net`:

1. **`ims-app` (Next.js Standalone):**
   - Port internal `3000`.
   - Mount secret `IMS_MASTER_KEY_FILE=/run/secrets/ims_master_key` (`chmod 0400`).
2. **`ims-postgres` (PostgreSQL 16 Alpine):**
   - Volume `ims_pg_data`, ekstensi `pg_trgm` aktif via migrasi awal, tidak diekspos ke jaringan eksternal.
3. **`ims-minio` (MinIO Server):**
   - Volume `ims_minio_data`, auto-init buckets saat boot (`ims-attachments`, `ims-firewall-configs`, `ims-reports`, `ims-branding`).
   - Console MinIO (`:9001`) dibatasi hanya ke localhost/admin network.

*(Opsional)* Reverse proxy **Caddy/Nginx** untuk terminasi TLS internal.

---

## 4. Arsitektur Data Flow (Tanpa Duplikasi)

Untuk mencegah duplikasi logika antara Server Actions dan REST API:
- **Domain Service Layer (`src/services/*.service.ts`)** adalah *satu-satunya* tempat logika bisnis, transaksi Prisma (`$transaction`), pemanggilan `AuditService`, enkripsi Vault, dan akses `StorageService`.
- **Read Path (Halaman & Dashboard):** Next.js **Server Components** memanggil Service Layer langsung setelah `getServerSession()` + cek RBAC.
- **Write Path & External API:** Seluruh operasi tulis (Create/Update/Delete, Reveal Vault, Import Config, Generate Report, Bulk Import) melewati **satu pintu: REST API `/api/v1/...`** dengan pipeline seragam:
  `Session & RBAC Guard → Zod Validation → Service Layer (+ AuditLog) → Standard JSON Response`.
- **Keuntungan:** UI web dan integrasi auto-discovery di masa depan otomatis berbagi validasi, izin RBAC, dan Audit Log yang identik.

---

## 5. Struktur Direktori Proyek

```text
IMS/
├── docs/                          # Blueprint arsitektur, PRD, schema, panduan ops
├── prisma/
│   ├── schema.prisma              # Schema utama
│   ├── migrations/                # Migrasi SQL (termasuk CHECK, pg_trgm, partial unique)
│   └── seed.ts                    # Seed Super Admin, template runbook, default settings
├── docker/
│   ├── Dockerfile                 # Multi-stage Next.js standalone build
│   ├── docker-compose.yml         # 3 container inti: ims-app, ims-postgres, ims-minio
│   └── scripts/
│       ├── backup.sh              # Backup pg_dump + MinIO mirror
│       └── init-minio.sh          # Inisialisasi 4 bucket MinIO
├── src/
│   ├── instrumentation.ts         # Registrasi in-process scheduler (pg_advisory_lock)
│   ├── app/
│   │   ├── (auth)/                # Login & 2FA verify
│   │   ├── (dashboard)/           # UI modul: dashboard, sites, assets, vms, apps, ipam, firewalls, vault, runbooks, reports, audit-logs, settings
│   │   └── api/v1/                # Single mutation & integration REST endpoints
│   ├── services/                  # Domain services (single source of business logic)
│   ├── components/                # UI reusable (ui/, layout/, cmdb/, rack/, ipam/, editor/)
│   ├── lib/
│   │   ├── db.ts                  # Prisma client singleton
│   │   ├── auth/                  # Better Auth config & RBAC permission matrix
│   │   ├── crypto/                # Envelope Encryption (AES-256-GCM) & KEK loader
│   │   ├── storage/               # StorageService abstraction (MinIO S3)
│   │   ├── ipam/                  # CIDR math, BigInt conversion & conflict checker
│   │   ├── parsers/               # FirewallConfigParser (fortigate, mikrotik, firebox)
│   │   ├── reports/               # @react-pdf/renderer templates & ExcelJS builders
│   │   ├── imports/               # Excel/CSV parser & dry-run validator
│   │   └── notifications/         # Expiry evaluator & SMTP/Webhook dispatcher
│   └── types/                     # Shared DTOs & Zod schemas
└── tests/
    ├── unit/                      # Crypto, RBAC, IPAM CIDR, 3 Firewall parsers
    └── integration/               # Service & API integration tests
```

---

## 6. Strategi Backup & Disaster Recovery

1. **PostgreSQL:** `pg_dump --format=custom` harian via `docker/scripts/backup.sh` dengan rotasi retensi (7 harian, 4 mingguan, 6 bulanan).
2. **MinIO:** `mc mirror` bucket ke storage/NAS eksternal.
3. **Master Key (`IMS_MASTER_KEY`):** Disimpan terpisah secara offline/brankas perusahaan (*tidak pernah* digabung dengan dump database).
