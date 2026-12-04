# 09 — Asset Management Refocus, Hardware Components & Protected QR/Barcode Label Plan

**Status:** Completed (`npm run typecheck` 0 errors, `npm test` 47/47 passed, `npm run build` clean)  
**Tujuan:** Memfokuskan IMS secara penuh pada **IT Infrastructure Asset Management** — menghilangkan chart alokasi kapasitas/resource di Dashboard, memperluas manajemen aset hingga komponen fisik (**RAM, SSD/NVMe, HDD, NIC/SFP+, PSU**), **Software & Lisensi**, serta menghadirkan sistem **Auto-Generate Asset Tag + Cetak Label QR & Barcode berproteksi Password ganda**.

---

## Ringkasan 6 Workstream

| # | Workstream | Fokus Utama | Prioritas |
|---|---|---|---|
| 1 | **Dashboard Asset-Centric Refocus** | Hapus chart/bar kapasitas resource; ganti dengan ringkasan inventaris aset per kategori, status lifecycle, dan Quick Actions | **P0** |
| 2 | **Schema Extension: Komponen (RAM/SSD/PSU), Parent-Child & Software** | Perluas `AssetCategory`, tambah `parentAssetId` (pasang/lepas komponen ke server), `componentSpec`, `labelPasswordHash`, dan perluas `InfraLicense` (Software & License) | **P0** |
| 3 | **Auto-Generate Asset Tag & Label QR + Barcode (Dual-Password)** | Generator Asset Tag otomatis per kategori, render **Barcode Code128 + QR Code**, halaman `/scan/[assetTag]` berproteksi password, serta cetak stiker satuan & batch PDF A4 | **P0** |
| 4 | **Asset Management Hub & Detail 360° Lengkap** | Tab **Device Fisik**, **Komponen (RAM/SSD/Spare)**, **Software & Lisensi** di `/assets`; pasang/lepas komponen langsung di Detail Aset 360° | **P1** |
| 5 | **Asset Reports & Batch Sticker PDF** | Tambah report PDF/Excel khusus **Komponen & Spare Parts**, **Software & Lisensi**, serta **Batch Cetak Label QR/Barcode PDF** | **P1** |
| 6 | **Verifikasi, Unit Tests & Deployment** | Unit test untuk generator Asset Tag, verifikasi password label + rate limit, parent-child component attach/detach, `typecheck`, `test`, `build` | **P1** |

---

## Workstream 1 — Dashboard Asset-Centric Refocus

### Perubahan pada `src/app/(dashboard)/page.tsx` & `src/services/cmdb.service.ts`
- **Hapus total** komponen `CapacityBar` dan kartu *"Alokasi Kapasitas & IPAM"* (vCPU vs Cores, RAM vs Host RAM, Disk vs Host Storage, IP vs Usable IP).
- **Perbarui KPI Grid (6 kartu utama fokus Asset Management):**
  1. **Device Fisik** (Server, Firewall, Switch, Router, Storage, UPS) → `/assets`
  2. **Komponen & Spare Part** (RAM, SSD/NVMe, HDD, NIC, PSU — Active & Spare) → `/assets?tab=components`
  3. **Software & Lisensi** (OS, Hypervisor, DB, Support Contract) → `/assets?tab=licenses`
  4. **Aplikasi & Service** → `/applications`
  5. **IPAM (IP Teralokasi / Subnet)** → `/ipam`
  6. **Credential Vault** (Total kredensial terkelola — sesuai RBAC) → `/vault`
- **Ganti panel kiri dengan "Ringkasan Inventaris & Status Aset":**
  - Breakdown jumlah aset berdasarkan **Status Lifecycle** (`ACTIVE`, `SPARE`, `MAINTENANCE`, `STAGING`, `DECOMMISSIONED`) dengan badge warna yang jelas.
  - Breakdown jumlah aset berdasarkan **Kategori** (Server, Network/Firewall, Storage/UPS, Komponen RAM/SSD/PSU).
  - **Quick Actions bar:** *+ Tambah Aset*, *Scan Barcode / QR*, *Cetak Label Batch*, *Buat Report Aset*.
- **Pertahankan** panel *Pengingat & Peringatan (Garansi/EOL, Lisensi, Rotasi Kredensial, Review Runbook)* dan *Aktivitas Audit Terbaru* (tetap role-scoped).

---

## Workstream 2 — Schema Extension: Komponen Fisik (RAM/SSD/PSU), Software & Label Security

### Perubahan pada `prisma/schema.prisma`
1. **Perluas `enum AssetCategory`:**
   - Tambahkan: `COMPONENT_RAM`, `COMPONENT_STORAGE` (SSD/NVMe/HDD), `COMPONENT_NIC_SFP`, `COMPONENT_PSU`, `COMPONENT_CPU`, `WORKSTATION`, `PERIPHERAL`.
2. **Parent-Child Asset & Spesifikasi Komponen di `model Asset`:**
   - `parentAssetId String?` + self-relation `parentAsset Asset? @relation("AssetComponents", ...)` dan `components Asset[] @relation("AssetComponents")`.
     - Jika komponen (`COMPONENT_RAM`, `COMPONENT_STORAGE`, dll.) memiliki `parentAssetId = null` dan `status = SPARE`, maka tercatat sebagai **Stok / Spare Part**.
     - Jika dipasang ke server fisik (`parentAssetId = server.id`, `status = ACTIVE`), otomatis muncul sebagai komponen terpasang di server tersebut.
   - `componentSpec Json?` — menyimpan metadata terstruktur sesuai jenis komponen:
     - **RAM:** `{ capacityGb: 64, type: "DDR5 ECC RDIMM", speedMhz: 4800, slot: "DIMM_A1", partNumber: "..." }`
     - **SSD/HDD:** `{ capacityGb: 1920, mediaType: "NVMe U.2" | "SATA SSD" | "SAS HDD", formFactor: "2.5\"", baySlot: "Bay 0", partNumber: "..." }`
     - **PSU/NIC:** `{ wattage: 800, speedGbps: 25, ports: 2, partNumber: "..." }`
   - `labelAccessPasswordHash String?` — hash Argon2id untuk password akses label khusus aset ini (opsional; fallback ke Global Label Password di `SystemSetting`).
   - `labelRequirePassword Boolean @default(true)` — menandakan label QR/Barcode wajib verifikasi password saat discan.
3. **Perluas `model InfraLicense` (Software & License Management):**
   - Tambahkan:
     - `category String @default("LICENSE")` (`SOFTWARE`, `OS_LICENSE`, `SUBSCRIPTION`, `HARDWARE_SUPPORT`, `SSL_CERT`)
     - `version String?` (mis. `vSphere 8.0 U3`, `Ubuntu 24.04 Pro`, `Windows Server 2022 Datacenter`)
     - `seatsUsed Int?` (pemakaian seat/core terhadap `quantity`)
     - `applicationId String?` (tautan opsional ke `Application`)
     - `credentialId String?` (tautan opsional ke `Credential` di Vault jika ingin menyimpan License Key secara terenkripsi)

---

## Workstream 3 — Auto-Generate Asset Tag & Label QR + Barcode (Dual-Password)

### 3.1 Auto-Generate Asset Tag (`GET /api/v1/assets/next-tag?category=...`)
- Format terstandar & bisa dikustomisasi prefix-nya di Pengaturan Branding (`assetTagPrefix`, default `"AST"` atau kode perusahaan mis. `"PPU"`):
  - `PPU-SRV-2026-0001` (Physical Server)
  - `PPU-FW-2026-0001` (Firewall)
  - `PPU-SW-2026-0001` (Switch)
  - `PPU-RAM-2026-0001` (RAM Module)
  - `PPU-SSD-2026-0001` (SSD / NVMe / Storage Drive)
  - `PPU-PSU-2026-0001` (Power Supply)
- Tombol **"Generate Tag"** di form Tambah Aset yang otomatis mengambil nomor urut berikutnya (tetap bisa diedit manual).

### 3.2 Label Fisik Ganda: **QR Code + Barcode 1D (Code128)**
- Setiap label fisik menampilkan secara bersamaan (atau bisa pilih layout):
  1. **Header:** Nama/Prefix Perusahaan + Kategori Aset
  2. **QR Code (2D):** berisi URL `https://<APP_URL>/scan/<ASSET_TAG>` (menggunakan library `qrcode` yang sudah terpasang)
  3. **Barcode 1D (Code128):** berisi `<ASSET_TAG>` (menggunakan generator SVG Code128 ringan tanpa dependency native agar cocok dengan scanner barcode USB/Bluetooth handheld di ruang server!)
  4. **Info Ringkas tercetak:** Asset Tag (monospace besar), Nama Perangkat, Lokasi Site/Rack (tanpa pernah mencetak password/IP sensitif di stiker!).
- **Mode Cetak:**
  - **Cetak Satuan:** ukuran stiker thermal (`50×30mm` atau `70×40mm`) via Print CSS / PDF.
  - **Cetak Batch (A4 Sticker Sheet):** pilih beberapa aset (checkbox di tabel `/assets`) → generate 1 PDF lembar A4 berisi grid stiker siap cetak & tempel.

### 3.3 Proteksi Password Ganda ("QR & Barcode dengan Password Dua-Duanya")
- **Tidak pernah menyimpan password plaintext di dalam QR Code atau Barcode.**
- **Alur Proteksi 2 Lapis:**
  - **Lapis 1 — Halaman `/scan/[assetTag]` (untuk scan QR di HP maupun scan Barcode ke input scanner di `/scan`):**
    - Jika label berproteksi (`labelRequirePassword = true`):
      - Pengunjung/teknisi wajib memasukkan **Password Akses Label** (dibandingkan dengan `labelAccessPasswordHash` milik aset atau **Global Label Scan Password** yang dikonfigurasi Super Admin di `/settings` — di-hash Argon2id).
      - Dilindungi **rate limit** (maks. 5 percobaan salah / 15 menit per IP) dan dicatat di **Immutable Audit Log** (`ASSET_LABEL_SCAN_SUCCESS` / `ASSET_LABEL_SCAN_FAILED`).
      - Setelah lolos Lapis 1, tampilkan **Asset Pass Card** (Identitas, Serial Number, Rack U, Daftar Komponen RAM/SSD terpasang, Software/Lisensi, IP Management).
  - **Lapis 2 — Proteksi Akun IMS + Vault RBAC:**
    - Untuk melihat **Kredensial (SSH / iDRAC / iLO / Admin Password)** yang tertaut ke server tersebut atau mengedit data aset, teknisi wajib login sesi IMS (Email + Password + 2FA) dan membuka secret melalui mekanisme Vault (tercatat `CREDENTIAL_REVEAL` di Audit Log).
- **Halaman `/scan` (Scanner Hub):**
  - Menyediakan input khusus **Barcode Handheld Scanner** (auto-focus, begitu scanner menembak Barcode Code128 + Enter langsung masuk ke verifikasi password aset tersebut) + opsi scan kamera QR di HP.

---

## Workstream 4 — Asset Management Hub & Detail 360° Lengkap

### Perubahan pada `/assets` (`src/components/cmdb/assets-client.tsx`)
- Ubah tab menjadi **3 tab terfokus**:
  1. **Device Fisik** (Server, Firewall, Switch, Router, Storage, UPS, Workstation) — dengan checkbox multi-pilih untuk **Cetak Label Batch**, tombol **Cetak Label QR/Barcode**, **Detail 360°**, **Edit**, **Hapus**.
  2. **Komponen & Spare Part (RAM / SSD / HDD / NIC / PSU)** — filter cepat by jenis komponen & status (`Terpasang di Server X` vs `Stok Spare`), input spesifikasi terstruktur (Kapasitas GB, Tipe DDR/NVMe, Speed, Slot, Part Number), dan dropdown **"Pasang ke Server / Device"** (`parentAssetId`).
  3. **Software & Lisensi** — mencakup Software, OS License, Subscription, Support Contract, versi, jumlah seat terpakai/total, tanggal expiry, dan tautan ke Device/Aplikasi/Vault.
- **Upgrade Modal Detail Aset 360°:**
  - Tambahkan seksi **Komponen Terpasang (RAM, SSD, PSU, NIC)** lengkap dengan tombol cepat *"+ Pasang Komponen"* & *"Lepas ke Spare"*.
  - Tambahkan seksi **Kredensial Terkait** (metadata + link ke Vault).
  - Tambahkan tombol **"Cetak Label QR + Barcode"** & **"Atur Password Label"**.

---

## Workstream 5 — Asset Reports & Batch Label PDF

### Perubahan pada `src/services/report.service.ts` & `src/components/reports/reports-client.tsx`
- Tambahkan jenis laporan baru di Report Engine (PDF Formal & Excel Multi-Sheet):
  - **Rekap Aset Fisik & Komponen (RAM / SSD / Spare Parts):** rincian seluruh server beserta daftar komponen terpasang dan stok spare part di gudang.
  - **Rekap Software & Lisensi:** daftar software, versi, pemakaian seat, vendor, dan masa berlaku.
- Tambahkan endpoint **`POST /api/v1/assets/labels/pdf`** yang menghasilkan dokumen PDF stiker **QR Code + Barcode Code128** (ukuran thermal `70×40mm` atau grid A4 3×7 stiker per halaman) siap cetak langsung.

---

## Workstream 6 — Verifikasi, Unit Tests & Dokumentasi

- Tambah unit tests di `tests/unit/asset-labels.test.ts`:
  - Format & sequence auto-generate Asset Tag per kategori.
  - Generator Barcode Code128 SVG valid & QR Code data URI.
  - Verifikasi password label (Argon2id hash, per-asset override vs global fallback, rate-limit rejection).
  - Validasi parent-child komponen (tidak boleh self-parent / circular reference).
- Jalankan full gate: `npx prisma generate`, `npm run typecheck`, `npm test`, `npm run build`, re-index `codebase-memory-mcp`.
- Update `prisma/sql/schema.sql` dan dokumentasi.

---

## Konfirmasi Sebelum Mulai Eksekusi

Ada 2 detail kecil agar hasil akhir 100% sesuai kebutuhan operasional Anda:
1. **Prefix default Asset Tag:** apakah ingin memakai prefix **`PPU`** (mis. `PPU-SRV-2026-0001`, `PPU-RAM-2026-0001`, `PPU-SSD-2026-0001`) dan tetap bisa diubah di `/settings`?
2. **Ukuran stiker label default:** apakah printer stiker Anda memakai **label thermal (mis. 70×40mm / 50×30mm)** atau **kertas stiker A4** (kita bisa dukung **keduanya** sekaligus dalam pilihan cetak)?
