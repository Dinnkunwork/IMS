# Product Requirements Document (PRD) — Infrastructure Management System (IMS)

## 1. Ringkasan Eksekutif

**Infrastructure Management System (IMS)** adalah aplikasi web *self-hosted on-premise* yang berfungsi sebagai **Single Source of Truth (SSoT)** bagi tim IT internal untuk mendokumentasikan, mengelola siklus hidup, mengamankan kredensial, serta menyusun laporan formal atas seluruh aset dan operasional infrastruktur TI.

IMS menggabungkan 6 kapabilitas inti dalam satu platform terpadu:
1. **CMDB & Asset Lifecycle Management** (Site, Rack, Physical Server, VM, Network Device, Storage, UPS, Lisensi Infra, Aplikasi/Service)
2. **Structured IPAM** (VLAN, Subnet CIDR, Alokasi Multi-IP, Deteksi Konflik)
3. **Firewall Documentation & Config Parser** (Unit/HA, Interface/Zone, Policy/Rules, NAT, VPN, serta import otomatis config **FortiGate**, **MikroTik**, dan **WatchGuard Firebox**)
4. **Encrypted Credential Vault** (Envelope Encryption AES-256-GCM, Masking, Rotasi, Immutable Audit Log)
5. **Application Runbook & Knowledge Base** (Editor Hybrid Markdown/Rich-Text, Mermaid Diagram, Versioning, Status Review, Relasi ke Aset & Kredensial)
6. **Formal Asset Reporting & Bulk Import** (PDF formal ber-kop perusahaan, Excel `.xlsx` multi-sheet, Export Runbook ke PDF, Bulk Import Excel/CSV)

---

## 2. Target Pengguna & Role (RBAC)

Sistem ditujukan untuk **satu organisasi (single-org)** dengan banyak pengguna internal tim IT.

| Role | Deskripsi | Hak Akses Utama |
| :--- | :--- | :--- |
| **Super Admin** | Pemilik sistem / Head of Infra | Akses penuh: manajemen user & role, konfigurasi sistem (kop report, SMTP/Webhook, master key status), seluruh CRUD, Vault, dan Audit Log. |
| **Infra Engineer** | SysAdmin, Network Engineer, DevOps | CRUD penuh untuk Site/Rack, Server, VM, Device, Firewall (+ import config), IPAM, Aplikasi, Runbook, dan Report; akses Vault (create/update/reveal/copy) dengan pencatatan Audit Log wajib. |
| **Viewer / Operator** | Helpdesk L1/L2, Developer, Manager | Read-only untuk inventaris aset, topologi rack, IPAM, firewall rules, aplikasi, runbook, dan generate/download report non-sensitif. **Tidak memiliki akses** melihat atau me-reveal secret di Credential Vault. |
| **Auditor** | Internal Audit / Compliance / GRC | Read-only seluruh inventaris, firewall rules, runbook, akses penuh ke **Audit Log** (termasuk log akses kredensial, tanpa nilai secret-nya), serta akses penuh generator & arsip **Report**. |

---

## 3. Spesifikasi Modul & Kebutuhan Fungsional

### 3.1. Dashboard, Global Search & Alerting
- **Ringkasan KPI:** Total Physical Server, VM Server, Firewall, Network Device, Utilisasi vCPU/RAM/Storage (berdasarkan alokasi VM vs kapasitas Host), total IP terpakai vs tersedia, jumlah Runbook aktif.
- **Panel Alert & Pengingat In-App:**
  - Aset dengan garansi/support atau EOL/EOS mendekati jatuh tempo (threshold dapat diatur, default: 30/60/90 hari).
  - Kredensial melewati atau mendekati tanggal rotasi (`expiresAt` / `nextRotationAt`).
  - Runbook berstatus `NEEDS_REVIEW` atau melewati jadwal review berkala.
  - Subnet dengan utilisasi IP melebihi threshold (default `> 80%`).
- **Notifikasi Eksternal (Opsional via Settings):** Pengiriman ringkasan alert ke Webhook (**Telegram, Slack, Microsoft Teams**) dan/atau **Email SMTP**.
- **Global Search (`Ctrl+K` / Command Palette):** Pencarian instan lintas modul berdasarkan hostname, IP address, asset tag, serial number, judul runbook, nama aplikasi, firewall rule, dan judul/username kredensial (*tidak pernah* mencari atau menampilkan nilai secret terenkripsi).

### 3.2. Manajemen Lokasi Fisik & Rack (CMDB Fisik)
- **Site / Data Center:** Nama lokasi, kode site, alamat, tipe (`ON_PREMISE_DC`, `SERVER_ROOM`, `COLOCATION`, `BRANCH_OFFICE`, `CLOUD_REGION`), PIC lokasi, catatan akses fisik.
- **Rack Management:**
  - Terikat ke Site, memiliki nama/kode rack, tinggi U (mis. `42U`, `24U`), kapasitas daya (kW/Ampere opsional), catatan.
  - **Visualisasi Rack Elevation (Front View):** Menampilkan penempatan perangkat (Server Fisik, Firewall, Switch, Storage, UPS) berdasarkan `uStart` dan `uHeight`, deteksi tabrakan slot U otomatis, serta klik langsung ke detail aset.

### 3.3. Inventaris Aset Infrastruktur & Lifecycle
Semua perangkat fisik (Server Fisik, Firewall, Network Device, Storage, UPS, dll.) berbagi fondasi metadata **Asset Lifecycle**:
- **Identitas & Fisik:** Asset Tag (unik), Nama/Hostname, Kategori (`PHYSICAL_SERVER`, `FIREWALL`, `SWITCH`, `ROUTER`, `ACCESS_POINT`, `STORAGE`, `UPS`, `KVM`, `OTHER`), Vendor/Manufacturer, Model, Serial Number (unik jika diisi), Lokasi (`Site`, `Rack`, `uStart`, `uHeight`).
- **Spesifikasi Teknis:**
  - *Physical Server:* CPU Model, Core/Thread, Total RAM (GB), Total Storage (TB/GB), Hypervisor/OS (`Proxmox`, `VMware ESXi`, `Hyper-V`, `Baremetal Linux/Windows`), Firmware/BIOS, iLO/iDRAC/IPMI info.
  - *Device Lain:* Firmware/OS version, jumlah port, peran/role (Core Switch, Access Switch, SAN, NAS, dll.), mode redundansi/HA.
- **Lifecycle & Procurement:** Status (`ACTIVE`, `STAGING`, `MAINTENANCE`, `SPARE`, `DECOMMISSIONED`), Environment (`PRODUCTION`, `STAGING`, `DEVELOPMENT`, `DR`, `MANAGEMENT`), Tanggal Beli, Nomor PO, Vendor Pembelian, Nilai Perolehan (opsional), Garansi/Support Expiry, EOL/EOS Date, PIC/Departemen, Catatan.
- **Lisensi Infrastruktur:** Pencatatan lisensi software/hardware (mis. VMware, FortiGuard, Windows Server, SSL/Support contract) dengan tanggal kadaluarsa dan relasi ke aset terkait.

### 3.4. VM Server & Aplikasi / Service
- **VM Server:**
  - Terhubung ke **Host Physical Server** (atau Cluster), memiliki Nama VM, Hostname, OS & versi, vCPU, RAM (GB), Disk (GB), Hypervisor VM ID, Status (`RUNNING`, `STOPPED`, `MAINTENANCE`, `DECOMMISSIONED`), Environment, Backup Policy/Schedule notes, PIC.
  - Mendukung multi-IP (terhubung ke IPAM), relasi ke Kredensial, dan relasi ke Aplikasi/Service yang berjalan di dalamnya.
- **Aplikasi / Service:**
  - Nama aplikasi, kode aplikasi, deskripsi, tier/kritikalitas (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`), Environment, URL/Endpoint, Port, Tech Stack, PIC Aplikasi/Owner bisnis.
  - Relasi many-to-many ke **VM Server / Physical Server**, **Firewall Rules**, **Kredensial**, dan **Dokumen Runbook**.

### 3.5. Structured IPAM (IP Address Management)
- **VLAN:** VLAN ID (`1-4094`), Nama VLAN, Site terkait, Deskripsi, Status.
- **Subnet (CIDR):**
  - Prefix CIDR valid (mis. `10.10.20.0/24`), VLAN terkait (opsional), Site, Gateway IP, DNS Servers, DHCP Range (opsional), Deskripsi, Environment.
  - Kalkulasi otomatis: total host usable, IP teralokasi (`USED`, `RESERVED`, `DHCP`), IP tersedia (`AVAILABLE`), dan persentase utilisasi.
- **IP Allocation:**
  - Alamat IP tervalidasi berada dalam rentang CIDR subnet terkait.
  - **Validasi Konflik Unik:** Mencegah duplikasi IP aktif dalam subnet/site yang sama.
  - **Multi-IP per Aset:** Satu server/VM/firewall dapat memiliki banyak IP dengan tipe peran berbeda (`PRODUCTION`, `MANAGEMENT_ILO`, `CLUSTER`, `VIP_FLOATING`, `WAN`, `DMZ`, `OTHER`) dan nama interface (mis. `eth0`, `ens192`, `wan1`, `iDRAC`).
  - Tampilan tabel dan *IP utilization grid* untuk menemukan IP kosong dengan cepat.

### 3.6. Dokumentasi Firewall & Config Parser
- **Inventaris Unit Firewall:**
  - Terintegrasi dengan Asset Lifecycle, ditambah atribut spesifik firewall: Vendor (`FORTIGATE`, `MIKROTIK`, `WATCHGUARD_FIREBOX`, `OTHER`), Versi Firmware, Mode HA (`STANDALONE`, `ACTIVE_PASSIVE`, `ACTIVE_ACTIVE`), HA Peer Asset.
- **Interface & Zone:** Nama interface, Zone, IP/Subnet terkait, VLAN, Role (`WAN`, `LAN`, `DMZ`, `MGMT`, `HA`, `VPN`), Status.
- **Firewall Rules / Policy Table:**
  - Sequence/Rule ID, Nama Rule, Source Zone/Interface, Source Address/Object, Destination Zone/Interface, Destination Address/Object, Service/Port/Protocol, Action (`ALLOW`, `DENY`, `REJECT`, `DROP`), NAT/VIP info, Status (`ENABLED`, `DISABLED`), Ticket/Change Request ID, Alasan Bisnis, Tanggal Review Berikutnya, dan relasi ke Aplikasi/Aset.
- **VPN Tunnels:** Nama tunnel, tipe (`IPSEC_SITE_TO_SITE`, `SSL_VPN`, `WIREGUARD`, `L2TP`), Local/Remote Gateway, Local/Remote Subnet, Encryption/Phase info, Status, PIC remote site.
- **Arsip Backup Config (MinIO):** Upload & versioning file backup konfigurasi (`.conf`, `.rsc`, `.xml`) lengkap dengan SHA-256 checksum, timestamp, uploader, dan tombol download.
- **Import & Parser Config Otomatis:**
  - Mendukung 3 vendor awal: **FortiGate (FortiOS `.conf`)**, **MikroTik (RouterOS `.rsc`)**, dan **WatchGuard Firebox (`.xml`)**.
  - Alur **Dry-Run Preview & Diff**: Sistem mem-parse file, menampilkan preview hasil ekstraksi (Interface, Rules, NAT, VPN) dan diff (Baru / Berubah / Tidak Berubah / Hilang) terhadap data saat ini sebelum user mengonfirmasi commit import.

### 3.7. Credential Vault (Manajemen Kredensial)
- **Tipe Kredensial:** `USERNAME_PASSWORD`, `SSH_KEY` (private key + opsional passphrase), `API_TOKEN`, `SNMP` (v2c community / v3 auth+priv), `SSL_CERTIFICATE` (cert + private key + chain), `DATABASE_DSN`, `OTHER`.
- **Metadata Non-Sensitif:** Judul, Kategori, Username/Identifier, Host/URL referensi, Environment, Tanggal Rotasi Terakhir, Jadwal Rotasi/Expiry, Catatan non-rahasia, dan relasi ke Aset/VM/Firewall/Aplikasi/Runbook.
- **Keamanan Secret:**
  - Secret dienkripsi di server dengan **Envelope Encryption (AES-256-GCM)** menggunakan DEK per-record yang dibungkus Master Key (KEK).
  - Secret **masked by default** di UI; tombol *Reveal* dan *Copy to Clipboard* (auto-clear clipboard opsional & auto-hide timer 30 detik) hanya tersedia untuk role berwenang (`Super Admin`, `Infra Engineer`).
  - Setiap aksi `REVEAL`, `COPY`, `CREATE`, `UPDATE`, `DELETE`, dan `ROTATE` wajib tercatat di **Immutable Audit Log** (user, role, timestamp, IP address, user-agent, target credential ID).

### 3.8. Dokumen Runbook Aplikasi & Knowledge Base
- **Editor Hybrid Markdown / Rich-Text:**
  - Mendukung heading, list, task checklist interaktif, code block dengan syntax highlighting (bash, yaml, sql, json, powershell, dll.), tabel, callout/alert, dan rendering **diagram Mermaid** langsung di halaman.
  - Upload gambar inline & lampiran dokumen pendukung (PDF, DOCX, XLSX, diagram) disimpan di **MinIO**.
- **Template Bawaan:** Incident Troubleshooting, Deployment & Rollback, Backup & Restore, Disaster Recovery (DRP), Maintenance SOP.
- **Versioning (Revision History):** Setiap perubahan tersimpan sebagai snapshot revisi dengan nomor versi, ringkasan perubahan, penulis, timestamp, tampilan perbandingan diff antar versi, dan kemampuan restore versi sebelumnya.
- **Siklus Review:** Status `DRAFT`, `PUBLISHED`, `NEEDS_REVIEW`, `ARCHIVED` + tanggal review berkala (`nextReviewAt`).
- **Relasi Lintas Modul:** Runbook dapat ditautkan ke Aplikasi, VM Server, Physical Server, Firewall, dan referensi Kredensial (menampilkan kartu referensi kredensial yang tetap tunduk pada kontrol akses Vault).

### 3.9. Pembuatan Dokumen Report Aset & Bulk Import
- **Generator Report Siap Pakai (PDF Formal & Excel `.xlsx` Multi-Sheet):**
  1. **Rekap Aset Infrastruktur:** Ringkasan jumlah per kategori/status/site + tabel detail aset lengkap dengan serial number & lifecycle.
  2. **Kapasitas Server Fisik & VM:** Perbandingan kapasitas host (CPU/RAM/Disk) terhadap total alokasi VM + daftar VM per host.
  3. **Laporan Alokasi IP & Subnet:** Utilisasi setiap subnet/VLAN + daftar IP terpakai & reserved.
  4. **Laporan Audit Firewall Rules:** Daftar policy aktif/non-aktif, rules tanpa ticket/review date, rules berisiko (mis. `ANY → ANY ALLOW`), dan daftar VPN.
  5. **Laporan Expiry & Compliance:** Daftar garansi/support hampir habis, aset mendekati EOL, kredensial melewati rotasi, dan runbook melewati jadwal review.
  6. **Export Runbook ke PDF:** Merender dokumen runbook (termasuk tabel, code block, dan diagram) menjadi dokumen PDF siap cetak/bagikan.
- **Kustomisasi Kop & Arsip:**
  - Pengaturan global untuk Nama Perusahaan, Logo (disimpan di MinIO), Alamat/Divisi, serta blok tanda tangan (*Disusun oleh / Diperiksa oleh / Disetujui oleh*) pada PDF formal.
  - Filter fleksibel sebelum generate: Site, Kategori, Status, Environment, rentang tanggal Expiry.
  - Setiap report yang dihasilkan diarsipkan otomatis di **MinIO** beserta riwayat generator (`ReportHistory`) agar bisa diunduh ulang oleh Auditor/Manajemen.
- **Bulk Import (Excel/CSV):**
  - Template `.xlsx`/`.csv` yang dapat diunduh per modul (Physical Server, VM, Network Device, Subnet/IP, Asset).
  - Validasi baris per baris + **Dry-Run Preview** yang menampilkan error validasi sebelum data disimpan ke database.

---

## 4. Kebutuhan Non-Fungsional (NFR)

1. **Keamanan:**
   - Password user di-hash menggunakan **Argon2id** (atau bcrypt cost >= 12).
   - 2FA TOTP (RFC 6238) dengan recovery codes ter-hash.
   - Session berbasis HTTP-only, `SameSite=Lax`, `Secure` (saat HTTPS) dengan CSRF protection & rate limiting pada login/reveal endpoint.
   - Tidak ada plaintext secret di database, application logs, maupun response list API.
2. **Keandalan & Portabilitas:**
   - Seluruh stack dapat dijalankan di jaringan internal tanpa akses internet publik (*air-gap friendly* setelah Docker image di-build/pull) menggunakan satu `docker compose up -d`.
   - Backup & restore mudah: `pg_dump` untuk PostgreSQL + sinkronisasi bucket MinIO + penyimpanan terpisah Master Key.
3. **Performa & UX:**
   - Bahasa antarmuka Bahasa Indonesia yang konsisten dengan istilah teknis IT standar Inggris.
   - Server-side pagination, sorting, dan filtering pada semua tabel inventaris & audit log (siap menangani ribuan VM/IP/firewall rules).
   - Responsive desktop-first layout (dioptimalkan untuk layar monitor operasional tim IT).
4. **Ekstensibilitas:**
   - Seluruh operasi bisnis melalui REST/Route Handler terstruktur dengan skema validasi **Zod** dan dukungan API Token (fase lanjutan) agar siap diintegrasikan dengan auto-discovery (Proxmox, vCenter, SNMP, Ansible) di masa depan.
