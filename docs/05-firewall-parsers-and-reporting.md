# Firewall Config Parsers, Reporting Engine & Bulk Import Specification

---

## 1. Arsitektur Firewall Config Parser

IMS menyediakan sistem import konfigurasi firewall berbasis arsitektur **Pluggable Parser** dengan alur aman **Upload → Parse → Dry-Run Diff Preview → Commit**.

### 1.1. Interface Standar (`FirewallConfigParser`)

```ts
export interface ParsedFirewallConfig {
  vendor: 'FORTIGATE' | 'MIKROTIK' | 'WATCHGUARD_FIREBOX';
  detectedVersion?: string;
  hostname?: string;
  interfaces: ParsedInterface[];
  rules: ParsedRule[];
  vpnTunnels: ParsedVpnTunnel[];
  warnings: ParserWarning[]; // Baris/blok yang tidak dikenal atau dilewati
}

export interface FirewallConfigParser {
  readonly vendor: 'FORTIGATE' | 'MIKROTIK' | 'WATCHGUARD_FIREBOX';
  canParse(fileName: string, content: string): boolean;
  parse(content: string): ParsedFirewallConfig;
}
```

### 1.2. Alur Import (Dry-Run & Diff)
1. **Upload File:** User memilih unit Firewall di IMS, mengunggah file config (`.conf`, `.rsc`, atau `.xml`), dan memilih mode import (`MERGE_BY_EXTERNAL_ID` [default] atau `REPLACE_ALL`).
2. **Arsip Otomatis:** File asli dihitung SHA-256 checksum-nya dan disimpan ke MinIO (`ims-firewall-configs/{firewallId}/{timestamp}_{fileName}`).
3. **Dry-Run Preview:** Parser mengekstrak `interfaces`, `rules`, dan `vpnTunnels`, lalu membandingkannya dengan data saat ini di PostgreSQL berdasarkan `externalRuleId` (atau nama):
   - **ADDED (Baru):** Rule/interface baru dari file config.
   - **MODIFIED (Berubah):** Field teknis (source/dest/port/action/enabled/NAT) berubah; field dokumentasi manusia di IMS (`ticketNumber`, `businessReason`, `reviewDueDate`, `applicationId`) **TETAP DIPERTAHANKAN** saat merge!
   - **UNCHANGED:** Tidak ada perubahan.
   - **REMOVED (Tidak ditemukan di config baru):** Ditandai agar user memilih apakah ikut dihapus atau ditandai `DISABLED`.
4. **Commit Transactional:** Setelah user klik *Konfirmasi Import*, perubahan diterapkan dalam satu transaksi Prisma (`$transaction`) dan dicatat ke `AuditLog` (`FIREWALL_CONFIG_IMPORT`).

---

## 2. Spesifikasi Detail 3 Vendor Parser

### 2.1. FortiGate — FortiOS (`.conf`)
Format teks hierarkis berbasis blok `config ... end` dan `edit <id> ... next`.
- **Deteksi:** Header `#config-version=...` atau keberadaan blok `config firewall policy`.
- **Blok yang Di-parse:**
  - `config system global` → `hostname`.
  - `config system interface` → ekstrak `edit "<name>"` (`set ip`, `set alias`, `set vlanid`, `set role`, `set status`).
  - `config firewall address` & `config firewall addrgrp` → simpan dalam kamus sementara (*lookup table*) untuk memperkaya deskripsi alamat (mis. `SRV_ERP (10.10.20.15/32)`) di `rawVendorMeta`.
  - `config firewall vip` → simpan mapping DNAT/Virtual IP (`extip` → `mappedip`, `extport` → `mappedport`).
  - `config firewall policy`:
    - `edit <id>` → `externalRuleId = "<id>"`, `sequence` mengikuti urutan blok.
    - `set name`, `set srcintf`, `set dstintf`, `set srcaddr`, `set dstaddr`, `set service`.
    - `set action accept|deny` → `ALLOW` / `DENY`.
    - `set nat enable` → `natEnabled = true` (+ info `ippool` / `poolname`).
    - `set status disable` → `isEnabled = false` (default `true` di FortiOS).
    - `set logtraffic all|utm|disable` → `isLogged`.
    - `set comments "..."` → ekstrak nomor ticket otomatis jika cocok pola regex (mis. `CR-\d+`, `INC-\d+`, `CHG-\d+`) ke `ticketNumber`, sisanya ke `businessReason` (hanya jika belum diisi manual).
  - `config vpn ipsec phase1-interface` & `phase2-interface` → ekstrak `FirewallVpnTunnel` (`remote-gw`, `interface`, `proposal`, `src-subnet`, `dst-subnet`).
- **Keamanan Parser:** Parser **mengabaikan secara eksplisit** baris berisi `set password ENC ...`, `set psksecret ENC ...`, `set private-key ...` agar tidak masuk ke `rawVendorMeta`.

### 2.2. MikroTik — RouterOS (`.rsc` export)
Format perintah CLI RouterOS per section (mis. `/ip firewall filter`, `/ip firewall nat`, `/interface`, `/ip address`), mendukung *line continuation* dengan karakter `\` di akhir baris.
- **Deteksi:** Keberadaan header `# ... by RouterOS` atau section `/ip firewall filter` / `/ip firewall nat`.
- **Pra-proses:** Gabungkan baris yang diakhiri backslash `\` menjadi satu baris logis; parse argumen `key=value` dan `key="quoted value"` dengan aman (memperhatikan escape `\"`).
- **Section yang Di-parse:**
  - `/system identity` → `set name=...` → `hostname`.
  - `/interface ethernet|vlan|bridge|wireguard` & `/ip address` → gabungkan menjadi `FirewallInterface` (nama interface, VLAN ID, IP/CIDR, status `disabled=yes`).
  - `/ip firewall address-list` → kamus referensi untuk `src-address-list` / `dst-address-list`.
  - `/ip firewall filter`:
    - `chain` (`input`, `forward`, `output`) → `chainOrType = "FILTER_" + chain.toUpperCase()`.
    - `in-interface` / `in-interface-list` → `sourceZone`; `out-interface` / `out-interface-list` → `destZone`.
    - `src-address` / `src-address-list` → `sourceAddress`; `dst-address` / `dst-address-list` → `destAddress`.
    - `protocol` + `dst-port` / `port` → `servicePort` (mis. `tcp/443,8443`).
    - `action`: `accept` → `ALLOW`, `drop` → `DROP`, `reject` → `REJECT`, lainnya (`jump`, `fasttrack-connection`, `passthrough`) disimpan dengan detail di `rawVendorMeta` & `name`.
    - `disabled=yes` → `isEnabled = false`; `log=yes` → `isLogged = true`; `comment="..."` → `name` & ekstraksi ticket.
    - Karena RouterOS export tidak selalu punya ID permanen, `externalRuleId` dibentuk secara deterministik dari hash stabil `(chain, comment || index, src, dst, port, action)`.
  - `/ip firewall nat`:
    - `chain=dstnat|srcnat` → `chainOrType = "NAT"`, `natEnabled = true`, `natDetail = action + " -> " + to-addresses + ":" + to-ports`.
  - `/ip ipsec peer|identity|policy` & `/interface wireguard peers` → ekstrak ke `FirewallVpnTunnel`.

### 2.3. WatchGuard Firebox (`.xml`)
Format dokumen XML standar Firebox (`<profile>` dari WatchGuard System Manager / Web UI export). Menggunakan parser XML aman dengan **XXE disabled** (`fast-xml-parser` tanpa external entity expansion).
- **Deteksi:** Ekstensi `.xml` dan tag root `<profile>` yang mengandung `<policy-list>` atau `<system-parameters>`.
- **Node XML yang Di-parse:**
  - `<system-parameters><device-conf><system-name>` → `hostname`; `<version>` → `detectedVersion`.
  - `<interface-list><interface>` → nama interface, alias, IP/Netmask, VLAN, security zone (`External`, `Trusted`, `Optional`, `Custom`).
  - `<alias-list><alias>` → kamus resolusi alias (termasuk nested alias seperti `Any-Trusted`, `Any-External`, atau custom host/network group) ke `sourceAddress`/`destAddress`.
  - `<service-list><service>` → kamus resolusi nama service ke protokol & port (mis. `HTTPS-proxy` → `TCP/443`).
  - `<policy-list><policy>`:
    - `<name>` → `externalRuleId` & `name`.
    - `<property>` (`1` = allowed, `0` = denied/dropped sesuai skema Firebox) → `action` (`ALLOW` / `DENY`).
    - `<enable>` (`1`/`0`) → `isEnabled`.
    - `<service>` → resolve lewat `<service-list>` ke `servicePort`.
    - `<from-alias-list>` → `sourceAddress` / `sourceZone`; `<to-alias-list>` → `destAddress` / `destZone`.
    - `<nat>` / `<snat-list>` / `<dnat>` → `natEnabled` & `natDetail`.
    - `<log>` → `isLogged`; `<description>` → `businessReason` & ekstraksi ticket.
  - `<bovpn-gateway-list>` & `<bovpn-tunnel-list>` → ekstrak Branch Office VPN (IPSec) ke `FirewallVpnTunnel`.
- **Keamanan Parser:** Abaikan node `<shared-key>`, `<passphrase>`, `<password>`, `<private-key>`.

---

## 3. Spesifikasi Dokumen Report Aset (PDF Formal & Excel `.xlsx`)

### 3.1. Standar Layout PDF Formal (`@react-pdf/renderer` — Zero Extra Container)
Seluruh 5 report aset formal di-render langsung di Node.js menggunakan **`@react-pdf/renderer`** (sub-detik, hemat RAM, tanpa container Chromium/Gotenberg), sedangkan **Export Runbook ke PDF** mendukung cetak print-optimized (`@media print` CSS `@page` + Mermaid SVG vektor) serta arsip PDF `@react-pdf/renderer`. Setiap dokumen PDF Aset memiliki struktur korporat yang rapi:
1. **Kop Dokumen (Header):** Logo perusahaan (dari MinIO `ims-branding`), Nama Perusahaan & Divisi IT, Judul Laporan, Nomor Dokumen otomatis (`IMS-RPT-YYYYMMDD-NNN`), Tanggal Cetak, Filter yang diterapkan, dan Nama Pembuat.
2. **Ringkasan Eksekutif (Executive Summary):** Kartu statistik KPI & bar ringkas (mis. distribusi aset per kategori/status, utilisasi IP/kapasitas host).
3. **Tabel Data Terstruktur:** Header tabel berulang di tiap halaman (`fixed`), status badge cetak-friendly, wrapping teks rapi, tanpa baris terpotong (`wrap={false}`).
4. **Blok Pengesahan (Tanda Tangan):** Kolom *Disusun Oleh*, *Diperiksa Oleh*, dan *Disetujui Oleh* (konfigurasi default di Settings atau diisi per cetak).
5. **Footer Otomatis:** Klasifikasi dokumen (*CONFIDENTIAL — INTERNAL IT*), timestamp cetak, dan nomor halaman dinamis `Halaman X dari Y`.

### 3.2. Daftar 6 Paket Report Siap Pakai

| # | Jenis Report | Format | Isi Utama & Sheet Excel |
| :--- | :--- | :---: | :--- |
| 1 | **Rekap Aset Infrastruktur** | PDF & XLSX | *Sheet 1:* Ringkasan per Kategori, Site, Status. *Sheet 2:* Daftar lengkap seluruh Aset (Tag, Nama, Kategori, Vendor/Model, SN, Lokasi/Rack U, IP Utama, Garansi, EOL, PIC, Status). *Sheet 3:* Daftar Lisensi Infrastruktur. |
| 2 | **Kapasitas Server Fisik & VM** | PDF & XLSX | *Sheet 1:* Ringkasan kapasitas tiap Physical Host (Core/RAM/Disk vs Total Alokasi vCPU/RAM/Disk VM + rasio overcommit). *Sheet 2:* Daftar detail VM per Host beserta OS, IP, Environment, Backup Policy. |
| 3 | **Laporan Alokasi IP & Subnet** | PDF & XLSX | *Sheet 1:* Ringkasan VLAN & Subnet CIDR (Total Usable, Used, Reserved, Available, % Utilisasi). *Sheet 2:* Daftar seluruh Alokasi IP lengkap dengan Hostname, Role IP, Interface, dan Aset/VM pemilik. |
| 4 | **Laporan Audit Firewall Rules** | PDF & XLSX | *Sheet 1:* Daftar unit Firewall & status HA + riwayat backup config terakhir. *Sheet 2:* Tabel Rules lengkap dengan highlight temuan audit (`ANY → ANY ALLOW`, rule tanpa Ticket/Alasan, rule melewati `reviewDueDate`, rule disabled). *Sheet 3:* Daftar VPN Tunnels. |
| 5 | **Laporan Expiry & Compliance** | PDF & XLSX | *Sheet 1:* Garansi & Support akan/sudah habis. *Sheet 2:* Aset mendekati/lewat EOL. *Sheet 3:* Kredensial melewati jadwal rotasi (*metadata saja, tanpa secret!*). *Sheet 4:* Runbook berstatus `NEEDS_REVIEW` / lewat jadwal review. |
| 6 | **Export Dokumen Runbook** | PDF | Cover/header metadata Runbook (Kode/Slug, Versi, Status, Penulis, Terakhir Direview, Aset/Aplikasi Terkait) + isi Markdown ter-render lengkap termasuk code block berwarna, checklist, tabel, gambar lampiran, dan diagram **Mermaid** sebagai SVG tajam. |

### 3.3. Arsip & Riwayat Report
Setiap generate report otomatis menyimpan file ke MinIO (`ims-reports/{YYYY}/{MM}/{id}.{pdf|xlsx}`) dan mencatatnya di tabel `ReportHistory` sehingga Auditor dan manajemen dapat meninjau atau mengunduh ulang laporan historis kapan saja.

---

## 4. Spesifikasi Bulk Import (Excel `.xlsx` & CSV)

Untuk mempercepat migrasi data awal tim IT dari spreadsheet lama ke IMS:
- **Template Unduhan per Modul:**
  1. `template-physical-servers.xlsx`
  2. `template-vms.xlsx`
  3. `template-network-devices.xlsx` (Switch, Router, AP, Storage, UPS, Firewall)
  4. `template-ipam-subnets-ips.xlsx`
  5. `template-applications.xlsx`
- **Alur Import Aman:**
  1. Upload `.xlsx` atau `.csv` (maks 10 MB / 5.000 baris per batch).
  2. Validasi Zod per baris: cek format CIDR/IP, cek keunikan Asset Tag / Serial Number / IP di subnet, cek referensi `Site Code` / `Rack Code` / `Host Asset Tag`.
  3. Tampilkan tabel **Dry-Run Preview** dengan penandaan baris *Valid* (hijau), *Warning* (kuning), dan *Error* (merah beserta pesan kesalahan spesifik per kolom).
  4. User dapat mengunduh file error untuk diperbaiki, atau memilih *Commit hanya baris valid* (dalam transaksi + 1 ringkasan entry `AuditLog`).
