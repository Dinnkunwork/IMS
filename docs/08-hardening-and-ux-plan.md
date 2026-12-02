# 08 — Hardening, Security & UX Remediation Plan

**Status:** Completed (Terverifikasi: `tsc --noEmit` 0 error, `39/39` unit tests lulus, `next build` 58 routes bersih, re-audit **19/20 Excellent**)  
**Target:** Menyelesaikan seluruh temuan dari **Full Module Review** (Backend Security, RBAC, Data Integrity) dan **Impeccable UI/UX Audit** (`adapt`, `harden`, `colorize`, `extract`, `optimize`, `polish`) hingga skor audit naik dari **11/20 (Acceptable)** ke **18–20/20 (Excellent)**.

---

## Ringkasan Eksekusi

| # | Workstream | Kategori | Prioritas | Estimasi File |
|---|---|---|---|---|
| 1 | Backend Security, RBAC & Data Integrity | `harden` (Backend) | **P0 / Critical** | 9 file + 1 test suite |
| 2 | Semantic Design Tokens, Dark Mode & Shared Primitives | `extract` + `colorize` | **P1 / High** | 16 file |
| 3 | Mobile & Tablet Responsive Overhaul | `adapt` | **P0 / P1** | 8 file |
| 4 | Frontend A11y, Native Dialog Replacement & Vault State | `harden` (Frontend) | **P1 / P2** | 10 file |
| 5 | Performance & Dependency Cleanup | `optimize` | **P2 / Medium** | 4 file + `package.json` |
| 6 | Focus Consistency, Verification & Re-Audit | `polish` | **P3 / QA** | Seluruh komponen + gate verifikasi |

---

## Workstream 1 — Backend Security, RBAC & Data Integrity (`harden` — Backend)

Menutup seluruh celah keamanan, RBAC, dan konsistensi data yang ditemukan pada review 12 modul.

### 1.1 Scope RBAC pada Archived Reports
- **Masalah:** `listReportHistory()` dan `downloadArchivedReport()` tidak memfilter/memblokir laporan sensitif (`FIREWALL_AUDIT`, `EXPIRY_COMPLIANCE`) untuk role tanpa izin `reports:read_all` (mis. `VIEWER`), serta `RUNBOOK_EXPORT` belum memvalidasi flag `includeUnpublished`.
- **Perubahan:**
  - `src/services/report.service.ts`:
    - Tambahkan parameter `canReadAll: boolean` pada `listReportHistory()` dan `downloadArchivedReport()`.
    - Jika `!canReadAll`, filter `type: { notIn: ["FIREWALL_AUDIT", "EXPIRY_COMPLIANCE"] }` pada list dan lempar `ForbiddenError` pada download.
    - Pada `RUNBOOK_EXPORT`, pastikan hanya `status: "PUBLISHED"` yang diekspor jika `!canReadAll` atau `includeUnpublished !== true`.
  - `src/app/api/v1/reports/route.ts`, `src/app/api/v1/reports/[id]/download/route.ts`, `src/app/(dashboard)/reports/page.tsx`:
    - Teruskan hasil `hasPermission(user.role, "reports:read_all")` ke service.

### 1.2 Scope Dashboard Audit Log & Lengkapi Alert Operasional
- **Masalah:** Dashboard menampilkan `recentLogs` global ke semua role termasuk `VIEWER`, dan belum menampilkan peringatan Credential Rotation & Runbook Review.
- **Perubahan:**
  - `src/services/cmdb.service.ts` (`getDashboardSummary`):
    - Terima konteks `{ userId, role }`.
    - `recentLogs`: `VIEWER` -> `[]` (disembunyikan); `INFRA_ENGINEER` -> filter `actorId: userId`; `SUPER_ADMIN` & `AUDITOR` -> global.
    - Tambahkan ringkasan alert `credentialsDueRotation` (hanya jika `hasPermission(role, "vault:read_meta")`) dan `runbooksDueReview`.
  - `src/app/(dashboard)/page.tsx`:
    - Sembunyikan kartu "Aktivitas Audit Terbaru" untuk `VIEWER` dan tampilkan alert Credential Rotation & Runbook Review secara kondisional.

### 1.3 Enkripsi `smtpPass` & Validasi URL Webhook
- **Masalah:** `notifications.smtpPass` tersimpan plaintext di tabel `SystemSetting`; `webhookUrl` belum memvalidasi protokol URL (risiko SSRF / skema non-HTTP).
- **Perubahan:**
  - `src/app/api/v1/settings/route.ts`:
    - Validasi `webhookUrl` hanya menerima protokol `http:` atau `https:` (kosong diperbolehkan).
    - Enkripsi `smtpPass` menggunakan `encryptSecret()` (`AES-256-GCM`) dengan AAD `"setting:notifications.smtpPass"` sebelum disimpan; kembalikan sentinel mask (`"••••••••"`) pada response `GET` jika sudah terisi; abaikan sentinel saat `PATCH` agar tidak menimpa password lama.
  - `src/lib/notifications/alert-evaluator.ts`:
    - Dekripsi `smtpPass` dengan `decryptSecret()` (dengan fallback kompatibilitas mundur jika masih plaintext lama) saat mengirim email SMTP.

### 1.4 Cegah Cross-Firewall IDOR pada Child Routes
- **Masalah:** `PATCH`/`DELETE` pada `/api/v1/firewalls/[id]/rules/[ruleId]` dan `/api/v1/firewalls/[id]/vpns/[vpnId]` belum memverifikasi kepemilikan `existing.firewallId === id`.
- **Perubahan:**
  - `src/services/firewall.service.ts`, `src/app/api/v1/firewalls/[id]/rules/[ruleId]/route.ts`, `src/app/api/v1/firewalls/[id]/vpns/[vpnId]/route.ts`:
    - Wajibkan `firewallId` dari route param; lempar `NotFoundError` jika `existing.firewallId !== firewallId`.

### 1.5 Konsistensi `Asset.siteId` ↔ `Rack.siteId`
- **Masalah:** `assertAssetRackValid()` belum memvalidasi bahwa `rack.siteId === asset.siteId`.
- **Perubahan:**
  - `src/services/cmdb.service.ts`:
    - Validasi di `assertAssetRackValid()`: jika `rackId` diisi dan `siteId` juga diisi namun berbeda dari `rack.siteId`, lempar `ValidationError`; jika `siteId` kosong, otomatis sinkronkan ke `rack.siteId`.

### 1.6 Unit Tests Security Hardening
- Tambah `tests/unit/security-hardening.test.ts` yang memverifikasi:
  - Enkripsi/dekripsi `smtpPass` & validasi protokol `webhookUrl`.
  - Filter `reports:read_all` & pembatasan `RUNBOOK_EXPORT`.
  - Ownership check cross-firewall rule/VPN.
  - Validasi `rack.siteId` vs `asset.siteId`.

---

## Workstream 2 — Semantic Design Tokens, Dark Mode & Shared Primitives (`extract` + `colorize`)

Membangun fondasi design system yang konsisten, ramah ruang server/NOC (Dark Mode), dan memenuhi standar kontras WCAG AA.

### 2.1 Semantic Tailwind v4 `@theme` Tokens & Dark Mode
- `src/app/globals.css`:
  - Definisikan CSS custom properties semantik (`--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--text-ink`, `--text-muted`, `--border-subtle`, `--accent`, dll.) untuk mode terang (`:root`) dan mode gelap (`.dark`), lalu petakan melalui `@theme inline`.
  - Pastikan blok `prefers-color-scheme: dark` bekerja sebagai default ketika pengguna belum memilih preferensi manual.
- `src/app/layout.tsx`:
  - Tambahkan inline script kecil anti-FOUC sebelum hydration untuk menerapkan kelas `.dark` berdasarkan `localStorage("ims-theme")` atau `prefers-color-scheme`.
- `src/components/layout/app-shell.tsx`:
  - Tambahkan tombol Theme Toggle (`Light` / `Dark`) yang aksesibel di header.

### 2.2 Upgrade Shared Primitives (`src/components/ui/primitives.tsx`)
- **`Modal` Aksesibel:**
  - Tambahkan `role="dialog"`, `aria-modal="true"`, `aria-labelledby={titleId}`.
  - Dukungan tombol `Escape` dan klik backdrop untuk menutup.
  - Focus trap (Tab / Shift+Tab tetap di dalam dialog) dan pemulihan fokus ke elemen pemicu saat modal ditutup.
  - Kunci scroll body (`overflow-hidden`) saat modal terbuka.
- **Shared `<Tabs>`:**
  - Komponen reusable dengan `role="tablist"`, `role="tab"`, `aria-selected`, badge counter opsional, dan `overflow-x-auto` untuk layar sempit.
  - Adopsi di `assets-client.tsx`, `ipam-client.tsx`, `firewalls-client.tsx`, dan `reports-client.tsx` (menghapus 4 implementasi tab duplikat).
- **Shared `<ConfirmDialog>`:**
  - Dialog konfirmasi in-app berbasis `Modal` aksesibel dengan varian `danger` / `default`, label tombol kustom, dan state `loading`.
- **Lightweight `<ToastProvider>` + `useToast()`:**
  - Notifikasi non-blocking (`success`, `error`, `info`) dengan `role="status"` / `aria-live="polite"` dan auto-dismiss, dipasang di `AppShell` (atau root dashboard layout).

### 2.3 Perbaikan Kontras WCAG AA (`colorize`)
- Audit dan ganti seluruh 58 kemunculan `text-slate-400` di 13 file (`app-shell.tsx`, `primitives.tsx`, `ipam-client.tsx`, `firewalls-client.tsx`, `assets-client.tsx`, `sites-racks-client.tsx`, `vms-client.tsx`, `applications-client.tsx`, `vault-client.tsx`, `runbooks-client.tsx`, `reports-client.tsx`, `login/page.tsx`, `audit-logs/page.tsx`):
  - Semua teks yang dapat dibaca (label meta, hint, empty state, timestamp, subtitle, breadcrumb) dinaikkan ke `text-slate-500` (`4.76:1`) atau `text-slate-600` (`7.0:1`) dengan pasangan dark-mode (`dark:text-slate-400` di atas permukaan gelap yang memiliki kontras > `6:1`).
  - `text-slate-400` pada light mode hanya dipertahankan untuk ikon/divider murni dekoratif (`aria-hidden="true"`).

---

## Workstream 3 — Mobile & Tablet Responsive Overhaul (`adapt`)

Memperbaiki skor Responsive Design (1/4 -> 4/4) agar IMS nyaman diakses di tablet (768px) maupun ponsel (375px) saat on-call di ruang server.

### 3.1 Collapsible Sidebar + Slide-Over Drawer (`src/components/layout/app-shell.tsx`)
- Ubah `<aside>` desktop menjadi `hidden lg:flex w-64 shrink-0`.
- Tambahkan tombol hamburger (`aria-label="Buka menu navigasi"`, `aria-expanded`, `aria-controls`) di `<header>` untuk breakpoint `< lg`.
- Buat mobile slide-over drawer dengan backdrop, penutupan via tombol `Escape`, klik backdrop, dan auto-close saat berpindah rute (`usePathname()`).

### 3.2 Responsive IP Utilization Grid (`src/components/ipam/ipam-client.tsx`)
- Ubah grid `grid-cols-16` yang overflow menjadi responsif: `grid-cols-4 sm:grid-cols-8 md:grid-cols-12 xl:grid-cols-16`.
- Naikkan tinggi sel dari `h-6` (24px) menjadi `min-h-7` (28px) agar memenuhi WCAG 2.5.8 target size (`>= 24×24px`) di semua viewport.

### 3.3 Responsive Search Bars & Modal Form Grids
- Ubah seluruh input pencarian berlebar tetap (`w-72`, `w-80`) di `assets-client.tsx`, `vms-client.tsx`, `firewalls-client.tsx`, dan modul lain menjadi `w-full sm:w-72` / `w-full sm:w-80` dalam container `flex-wrap`.
- Ubah baris form modal `grid-cols-3` / `grid-cols-4` menjadi mobile-first (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` atau `grid-cols-1 sm:grid-cols-3`) agar input tidak gepeng pada layar kecil.

---

## Workstream 4 — Frontend Accessibility, Native Dialogs & Vault State (`harden` — Frontend)

### 4.1 Aksesibilitas `Ctrl+K` Global Search (`src/components/layout/app-shell.tsx`)
- Tambahkan `role="dialog"`, `aria-modal="true"`, `aria-label="Pencarian global"`, dan `aria-label` pada input pencarian.
- Tambahkan navigasi keyboard (`ArrowDown`, `ArrowUp`, `Enter`, `Escape`) serta highlight item aktif (`aria-activedescendant`).

### 4.2 Explicit `aria-label` untuk Semua Icon-Only Buttons
- Tambahkan `aria-label` kontekstual (contoh: `"Hapus aset SRV-01"`, `"Salin username"`, `"Keluar"`, `"Tutup dialog"`) pada seluruh tombol ikon di:
  - `app-shell.tsx`, `assets-client.tsx`, `vms-client.tsx`, `applications-client.tsx`, `firewalls-client.tsx`, `runbooks-client.tsx`, `vault-client.tsx`, `ipam-client.tsx`, `sites-racks-client.tsx`.
- Tambahkan `aria-hidden="true"` pada ikon SVG di dalam tombol agar screen reader tidak membacakan node dekoratif.

### 4.3 Penggantian 17 Native `confirm()` / `alert()`
- Ganti seluruh 17 pemanggilan `confirm()` / `alert()` di 9 file client (`firewalls-client.tsx`, `runbooks-client.tsx`, `ipam-client.tsx`, `settings-client.tsx`, `assets-client.tsx`, `sites-racks-client.tsx`, `vms-client.tsx`, `applications-client.tsx`, `vault-client.tsx`) dengan `<ConfirmDialog>` dan `toast.error()` / `toast.success()`.

### 4.4 Reset Stale State pada Vault Create / Rotate Modal
- `src/components/vault/vault-client.tsx`:
  - Buat helper `resetSecretForm()` yang dipanggil setiap kali modal **Create Credential** atau **Rotate Secret** dibuka atau ditutup agar input password/private key/API key tidak pernah tersisa dari sesi modal sebelumnya.

---

## Workstream 5 — Performance & Dependency Cleanup (`optimize`)

### 5.1 Hapus Dependensi Tidak Terpakai
- Uninstall `@tanstack/react-table` dan `class-variance-authority` dari `package.json` & `package-lock.json` (telah diverifikasi 0 import di seluruh `src/`).

### 5.2 `AbortController` pada Detail `useEffect` Fetches
- Tambahkan `AbortController` + cleanup `return () => controller.abort()` serta abaikan `AbortError` pada fetch detail di:
  - `src/components/ipam/ipam-client.tsx` (subnet detail)
  - `src/components/firewalls/firewalls-client.tsx` (firewall detail)
  - `src/components/runbooks/runbooks-client.tsx` (runbook detail)
  - Mencegah race condition dan state update stale saat user berpindah item dengan cepat.

---

## Workstream 6 — Focus Consistency, Verification & Re-Audit (`polish`)

### 6.1 Standardisasi Focus Ring
- Seragamkan kelas `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100 focus-visible:ring-offset-1` pada `Button`, link navigasi sidebar, `<Tabs>`, tombol ikon, dan elemen interaktif kustom lainnya.

### 6.2 Verification Gate & Re-Audit
1. `npm run typecheck` — 0 error TypeScript.
2. `npm test` — seluruh unit test (termasuk `security-hardening.test.ts` baru) lulus 100%.
3. `npm run build` — production standalone build bersih tanpa warning fatal.
4. Re-index `codebase-memory-mcp` dan validasi `trace_path(requirePermission)` pada seluruh API route.
5. Audit ulang berdasarkan rubrik `impeccable` (target **18–20/20**).
6. Commit rapi secara terpisah per workstream (Conventional Commits, tanpa trailer `Co-Authored-By`).

---

## Opsi Tambahan (Opsional — Konfirmasi User)

Item di bawah ini adalah peningkatan fungsional yang bukan bagian wajib dari 6 Recommended Actions, tetapi ditemukan saat full-module review:
1. **Filter UI di `/audit-logs`:** Menambahkan input filter (Actor, Action, Entity Type, Date Range) di halaman Audit Log agar auditor dapat menyaring log secara interaktif.
2. **Inline Edit Modal untuk CMDB / IPAM / Firewall:** Endpoint `PATCH` sudah tersedia di backend, namun beberapa tabel saat ini baru menyediakan tombol Create & Delete.

*Jika tidak dipilih sekarang, kedua item ini bisa ditunda ke iterasi berikutnya agar fokus tetap pada hardening & UX remediation.*
