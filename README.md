# Infrastructure Management System (IMS)

**Infrastructure Management System (IMS)** adalah aplikasi web *self-hosted on-premise* berbasis **Next.js App Router + TypeScript + PostgreSQL (Prisma) + MinIO** dalam stack ramping **3 container Docker Compose** untuk membantu tim IT internal mendokumentasikan, mengelola siklus hidup, mengamankan kredensial, dan menghasilkan laporan formal seluruh aset infrastruktur TI.

## Kapabilitas Utama

- **CMDB & Rack Management:** Hierarki `Site / DC → Rack (visualisasi U) → Physical Server / Device / Firewall`, `Host → VM Server → Aplikasi/Service`, Asset Lifecycle & Lisensi Infrastruktur, serta Global Search (`Ctrl+K`) berbasis PostgreSQL `pg_trgm`.
- **Structured IPAM:** Hierarki `VLAN → Subnet (CIDR) → IP Allocation`, sorting numerik & kalkulasi utilisasi otomatis, deteksi konflik duplikat, dan multi-IP per aset (*Production, Management/iLO/iDRAC, Cluster, VIP, WAN, DMZ*).
- **Firewall Management & Config Parser:** Inventaris unit HA, Interface/Zone, Policy/Rules table, VPN Tunnels, arsip backup config di MinIO, serta import & dry-run diff otomatis untuk **FortiGate (`.conf`)**, **MikroTik (`.rsc`)**, dan **WatchGuard Firebox (`.xml`)**.
- **Encrypted Credential Vault:** Envelope Encryption (**AES-256-GCM** dengan AAD & rotasi KEK), masking default + auto-hide, dukungan Password/SSH Key/API Token/SNMP/SSL Cert, dan **Immutable Audit Log** fail-closed di setiap reveal/copy.
- **Application Runbooks:** Editor hybrid Markdown/Rich-Text dengan diagram **Mermaid**, code block, template SOP, revision history, status review, dan relasi ke aset & kredensial.
- **Asset Reports & Bulk Import:** Generator dokumen **PDF formal** (`@react-pdf/renderer`, kop perusahaan & blok tanda tangan) dan **Excel `.xlsx` multi-sheet**, Export Runbook ke PDF, serta Bulk Import Excel/CSV dengan dry-run preview.
- **RBAC, 2FA & Alerts:** **Better Auth** self-hosted dengan 4 role (`Super Admin`, `Infra Engineer`, `Viewer`, `Auditor`), 2FA TOTP, Dashboard alerts (`node-cron` + `pg_advisory_lock`), serta notifikasi opsional Webhook (Telegram/Slack/Teams) & Email SMTP.

---

## Dokumentasi Blueprint (`docs/`)

1. **[01-prd.md](docs/01-prd.md)** — Product Requirements Document (PRD), role RBAC, dan spesifikasi fungsional tiap modul.
2. **[02-architecture.md](docs/02-architecture.md)** — Arsitektur ramping 3-container (`ims-app`, `ims-postgres`, `ims-minio`), tech stack teroptimasi, single-gate data flow, struktur direktori, dan backup.
3. **[03-database-schema.md](docs/03-database-schema.md)** — Diagram ERD, rancangan `prisma/schema.prisma`, serta SQL constraints (`CHECK`, `pg_trgm`, partial unique indexes untuk soft delete).
4. **[04-security-vault.md](docs/04-security-vault.md)** — Desain keamanan, Envelope Encryption (`AES-256-GCM`), Better Auth + 2FA TOTP, matriks RBAC granular, Immutable Audit Log, dan hardening checklist.
5. **[05-firewall-parsers-and-reporting.md](docs/05-firewall-parsers-and-reporting.md)** — Spesifikasi pluggable parser **FortiGate**, **MikroTik**, dan **WatchGuard Firebox**, engine report `@react-pdf/renderer` + `ExcelJS`, serta Bulk Import.
6. **[06-roadmap.md](docs/06-roadmap.md)** — Roadmap 4 Fase implementasi & workflow engineering berbasis MCP (`codebase-memory-mcp`).
7. **[07-operations-deployment.md](docs/07-operations-deployment.md)** — Panduan deployment Docker Compose, Reverse Proxy HTTPS, Backup/Restore, KEK Rotation, dan Security Hardening Checklist.
