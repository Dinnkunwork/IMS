# Implementation Roadmap & Engineering Workflow — IMS

Pembangunan IMS dipadatkan menjadi **4 Fase tajam** agar tim IT langsung mendapatkan aplikasi operasional bernilai tinggi sejak Phase 1 (CMDB + IPAM sudah bisa dipakai untuk mendata server, VM, dan IP pada hari pertama), dengan arsitektur ramping 3-container Docker Compose.

---

## Phase 1: Foundation, Auth/RBAC, Core CMDB & Structured IPAM

**Target:** Aplikasi berjalan utuh di Docker Compose (`ims-app`, `ims-postgres`, `ims-minio`), login aman dengan 4 role + 2FA TOTP, Audit Log aktif, serta seluruh inventaris dasar + IPAM siap dipakai operasional.

### Deliverables
1. **Project Scaffold & 3-Container Docker Stack:**
   - Next.js App Router (TypeScript), Tailwind CSS, shadcn/ui, Prisma ORM, Zod, TanStack Table.
   - `docker/docker-compose.yml` (`ims-app`, `ims-postgres` + `pg_trgm`, `ims-minio` + auto-init 4 buckets).
   - Core libraries: `StorageService` (MinIO S3), `AuditService`, `EnvelopeCryptoService` (AES-256-GCM + unit tests), dan `ActionContext` pipeline.
2. **Auth (Better Auth), 2FA & RBAC:**
   - Login/Logout (Argon2id + DB session + rate limit), 2FA TOTP (+ recovery codes), guard 4 role (`SUPER_ADMIN`, `INFRA_ENGINEER`, `VIEWER`, `AUDITOR`).
   - Manajemen User/Role (Super Admin) & Audit Log Viewer (Super Admin & Auditor).
3. **Core CMDB & Lokasi Fisik:**
   - CRUD **Site**, **Rack** (+ Visualisasi Rack Elevation & deteksi tabrakan slot U), **Asset Infrastruktur** (+ Lifecycle & **Lisensi**), **VM Server** (relasi Host + kalkulasi kapasitas host), dan **Aplikasi/Service** (relasi many-to-many ke Host/VM).
   - **Global Search (`Ctrl+K`)** berbasis PostgreSQL `pg_trgm`.
4. **Structured IPAM:**
   - Utility CIDR (`ipaddr.js` + `Decimal(39,0)` numeric IP) + unit tests.
   - CRUD **VLAN**, **Subnet (CIDR)** (auto-utilisasi & cek overlap), **IP Allocation** (multi-IP per Asset/VM dengan Role: Production, iLO/iDRAC, Cluster, VIP, WAN, DMZ) + **IP Utilization Grid**.

### Definisi Done (Phase 1)
- `docker compose up -d` berjalan bersih, migrasi SQL (termasuk `CHECK` constraint, `pg_trgm`, partial unique index) & seed Super Admin lulus.
- Unit test Crypto, RBAC, dan IPAM CIDR lulus 100%; CRUD CMDB + IPAM terverifikasi & tercatat di Audit Log.

---

## Phase 2: Encrypted Credential Vault & Application Runbooks

**Target:** Brankas kredensial terenkripsi dengan audit fail-closed dan editor dokumentasi Runbook lengkap dengan Mermaid & versioning.

### Deliverables
1. **Encrypted Credential Vault:**
   - CRUD Kredensial untuk seluruh tipe (`USERNAME_PASSWORD`, `SSH_KEY`, `API_TOKEN`, `SNMP`, `SSL_CERTIFICATE`, `DATABASE_DSN`, `OTHER`) + jadwal rotasi/expiry.
   - UI masked by default + tombol *Reveal* & *Copy* (auto-hide 30 detik), `POST /api/v1/vault/:id/reveal` dengan fail-closed Audit Log, rate limit, dan `Cache-Control: no-store`.
   - Relasi dua arah (`CredentialLink`) ke Asset, VM, dan Aplikasi + CLI `npm run vault:rotate-kek`.
2. **Application Runbooks & Knowledge Base:**
   - Editor Hybrid Markdown/Rich-Text (code block `shiki`, tabel, checklist, callout, live **Mermaid** dengan `securityLevel: 'strict'`, sanitasi XSS).
   - Upload gambar inline & file lampiran ke MinIO (`ims-attachments`) melalui endpoint terproteksi RBAC.
   - 5 Template SOP bawaan, **Revision History** (diff + restore versi), status review (`DRAFT`/`PUBLISHED`/`NEEDS_REVIEW`/`ARCHIVED`), dan cross-linking (`RunbookLink`) ke Asset, VM, Aplikasi, serta kartu referensi Kredensial.

### Definisi Done (Phase 2)
- Role `VIEWER` & `AUDITOR` terverifikasi mendapat HTTP 403 pada `/reveal` dan tidak menerima secret di API mana pun.
- Setiap reveal/copy kredensial dan perubahan/restore runbook tercatat di Audit Log.

---

## Phase 3: Firewall Management & 3 Vendor Config Parsers

**Target:** Dokumentasi firewall lengkap beserta import & dry-run diff otomatis untuk **FortiGate**, **MikroTik**, dan **WatchGuard Firebox**.

### Deliverables
1. **Firewall CMDB:**
   - CRUD Unit Firewall (termasuk mode HA & peer), **Interface/Zone**, **Firewall Rules/Policy** (+ relasi many-to-many ke Aplikasi), **VPN Tunnels**, serta upload/arsip/download **Config Backups** di MinIO (SHA-256 + Audit Log).
2. **Pluggable Config Parsers (`src/lib/parsers/`) + Fixture Tests:**
   - `FortiGateParser` (FortiOS `.conf`), `MikroTikParser` (RouterOS `.rsc`), dan `WatchGuardFireboxParser` (Firebox `.xml` dengan XXE disabled).
   - Redaksi otomatis password/PSK/private key + ekstraksi nomor ticket (`CR-`, `INC-`, `CHG-`) dari komentar rule.
3. **Dry-Run Diff & Import Wizard UI:**
   - Upload → Arsip MinIO → Parse → Diff (*Added / Modified / Unchanged / Removed*) sambil mempertahankan kolom dokumentasi manual (`ticketNumber`, `businessReason`, `reviewDueDate`, `appLinks`) → Transactional Commit.

### Definisi Done (Phase 3)
- Seluruh unit test parser (dengan fixture nyata 3 vendor) lulus 100%, termasuk uji redaksi secret dan merge non-destruktif.

---

## Phase 4: Formal Reports, Bulk Import, Alerts & Production Hardening

**Target:** Generator laporan PDF/Excel siap pakai, migrasi data massal Excel/CSV, sistem alert otomatis + notifikasi eksternal, serta kesiapan operasional produksi.

### Deliverables
1. **Formal Report Engine (`@react-pdf/renderer` + `exceljs`):**
   - Pengaturan **Company Branding** (Logo di MinIO, Nama Perusahaan, Divisi, Blok Tanda Tangan default).
   - 6 Paket Report + filter fleksibel + arsip otomatis di MinIO (`ReportHistory`):
     1. Rekap Aset Infrastruktur (PDF & XLSX)
     2. Kapasitas Server Fisik & VM (PDF & XLSX)
     3. Alokasi IP & Subnet (PDF & XLSX)
     4. Audit Firewall Rules (PDF & XLSX)
     5. Expiry & Compliance (PDF & XLSX)
     6. Export Runbook ke PDF (termasuk Mermaid SVG & print-optimized `@page`)
2. **Bulk Import Wizard (Excel/CSV):**
   - Download template `.xlsx` per modul + upload + validasi Zod per baris + Dry-Run Preview (Valid/Warning/Error) + commit transaksional.
3. **Dashboard KPI, In-Process Scheduler & Notifications:**
   - Dashboard eksekutif (KPI aset, kapasitas host vs VM, top subnet utilization, daftar alert).
   - Scheduler via `src/instrumentation.ts` (`node-cron` + `pg_try_advisory_lock`) + tombol cek manual + integrasi opsional **Webhook (Telegram/Slack/Teams)** & **Email SMTP** (+ tombol *Test Notification*).
4. **Ops & Backup Tooling:**
   - `docker/scripts/backup.sh` (`pg_dump` + `mc mirror`), panduan restore & operasional di `docs/07-operations-deployment.md`, serta audit security checklist final.

---

## Workflow Efisiensi Engineering dengan MCP (`codebase-memory-mcp`)

Agar pengembangan lintas fase tetap cepat, akurat, dan hemat konteks:
1. **Canonical ADR di Graph (`manage_adr`):** Keputusan arsitektur inti (`PURPOSE`, `STACK`, `ARCHITECTURE`, `PATTERNS`, `TRADEOFFS`, `PHILOSOPHY`) disimpan langsung di `codebase-memory-mcp` untuk proyek `home-dinnkun-projects-IMS` sehingga sesi baru atau subagent langsung memahami aturan desain tanpa membaca ulang semua dokumen.
2. **Re-Index Terjadwal (`index_repository`):** Jalankan indexing setelah scaffold Phase 1 dan di akhir setiap fase agar simbol fungsi, service, route API, dan relasi call-graph selalu mutakhir.
3. **Graph-First Discovery & Verification:** Gunakan `search_graph`, `trace_path`, `get_code_snippet`, dan `check_index_coverage` sebelum mengubah fungsi lintas modul (mis. `requirePermission`, `AuditService`, `EnvelopeCryptoService`, `StorageService`) untuk memastikan tidak ada endpoint yang terlewat proteksi RBAC atau Audit Log.
