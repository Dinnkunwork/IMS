# Security Architecture & Credential Vault Specification

Karena IMS menyimpan **kredensial infrastruktur sensitif** (password root/admin, SSH private key, API token, SNMPv3, sertifikat TLS) berdampingan dengan inventaris aset, keamanan dirancang dengan prinsip **Defense in Depth** dan **Least Privilege**.

---

## 1. Model Enkripsi Credential Vault (Envelope Encryption)

IMS menggunakan **Envelope Encryption dengan AES-256-GCM** berbasis `node:crypto` bawaan Node.js.

### 1.1. Hirarki Kunci
- **KEK (Key Encryption Key / Master Key):**
  - Panjang 256-bit (32 bytes, disimpan sebagai 64-char hex atau base64).
  - Dimuat saat runtime dari Docker secret file (`IMS_MASTER_KEY_FILE=/run/secrets/ims_master_key` dengan permission `0400`) atau fallback environment variable (`IMS_MASTER_KEY`) untuk dev.
  - Mendukung multi-versi (`IMS_MASTER_KEYS_JSON` atau `IMS_MASTER_KEY_V1`, `IMS_MASTER_KEY_V2`) untuk **zero-downtime key rotation**.
  - **Tidak pernah disimpan di PostgreSQL, MinIO, atau git repository.**
- **DEK (Data Encryption Key):**
  - 256-bit random key unik yang di-generate oleh `crypto.randomBytes(32)` **untuk setiap record kredensial** (dan setiap kali secret diubah/dirotasi).
  - DEK digunakan untuk mengenkripsi JSON secret payload dengan AES-256-GCM + `iv` 12 bytes acak + **AAD (Additional Authenticated Data)** berisi `credential.id + ":" + credential.type` agar ciphertext tidak dapat dipindahkan (*swapped*) ke record lain.
  - DEK kemudian dienkripsi (*wrapped*) oleh KEK menggunakan AES-256-GCM + `dekIv` 12 bytes acak + AAD `credential.id + ":dek:v" + keyVersion`.
  - Setelah enkripsi/dekripsi selesai, buffer plaintext DEK dan secret di-zeroize (`buffer.fill(0)`).

```mermaid
sequenceDiagram
    participant Client as Browser (Infra Engineer)
    participant API as Vault API Route
    participant RBAC as Auth & RBAC Guard
    participant Crypto as Envelope Crypto Service
    participant DB as PostgreSQL
    participant Audit as Immutable Audit Log

    Client->>API: POST /api/v1/vault/:id/reveal { mode: "reveal" | "copy" }
    API->>RBAC: Verify Session + Role (SUPER_ADMIN / INFRA_ENGINEER)
    RBAC-->>API: Authorized
    API->>DB: Fetch Credential (encryptedSecret, encryptedDek, IVs, tags, keyVersion)
    API->>Audit: INSERT AuditLog (CREDENTIAL_REVEAL, actor, IP, UA, credentialId)
    Note over API,Audit: Audit log WAJIB berhasil ditulis sebelum dekripsi dikembalikan!
    API->>Crypto: Unwrap DEK with KEK(keyVersion) -> Decrypt payload with DEK + AAD
    Crypto-->>API: Plaintext Secret JSON (ephemeral)
    API-->>Client: 200 OK { secret } (Cache-Control: no-store)
```

### 1.2. Skema Payload Secret Terenkripsi (JSON)
Setiap tipe kredensial memiliki skema tervalidasi Zod sebelum dienkripsi ke `encryptedSecret`:
- `USERNAME_PASSWORD`: `{ "password": "...", "secondaryPin": "..." }`
- `SSH_KEY`: `{ "privateKey": "-----BEGIN OPENSSH PRIVATE KEY-----...", "publicKey": "...", "passphrase": "..." }`
- `API_TOKEN`: `{ "token": "...", "secretKey": "...", "headerName": "Authorization" }`
- `SNMP`: `{ "version": "v2c|v3", "community": "...", "authProtocol": "SHA256", "authPassword": "...", "privProtocol": "AES128", "privPassword": "..." }`
- `SSL_CERTIFICATE`: `{ "certificatePem": "...", "privateKeyPem": "...", "caChainPem": "..." }`
- `DATABASE_DSN`: `{ "connectionString": "...", "password": "..." }`
- `OTHER`: `{ "secretText": "...", "fields": [{ "key": "...", "value": "..." }] }`

### 1.3. Aturan Keamanan API & UI Vault
1. **No Secret in List/Detail Endpoint:** Endpoint `GET /api/v1/vault` dan `GET /api/v1/vault/:id` **tidak pernah** mengembalikan field terenkripsi maupun plaintext secret. Hanya metadata (`title`, `type`, `username`, `targetHostUrl`, `environment`, `nextRotationAt`, `links`) yang dikembalikan.
2. **Explicit Reveal Endpoint:** Pengambilan secret hanya melalui `POST /api/v1/vault/:id/reveal` (bukan `GET`, agar tidak pernah ter-cache browser/proxy dan terlindungi dari prefetch). Header respons wajib menyertakan `Cache-Control: no-store, no-cache, must-revalidate` dan `Pragma: no-cache`.
3. **Fail-Closed Audit:** Jika penulisan ke tabel `AuditLog` gagal, endpoint `/reveal` **wajib membatalkan operasi (HTTP 500)** dan tidak mengembalikan secret.
4. **UI Masking & Auto-Hide:** Secret tampil tersembunyi (`••••••••••••`), otomatis disembunyikan kembali setelah **30 detik**, dan fitur *Copy* membersihkan state UI setelah selesai.
5. **Key Rotation CLI:** Disediakan script admin `npm run vault:rotate-kek` yang membuka `encryptedDek` dengan KEK versi lama, membungkus ulang dengan KEK versi baru, dan meng-update `keyVersion` tanpa mengubah `encryptedSecret`.

---

## 2. Autentikasi & Manajemen Sesi (Better Auth Self-Hosted)

Alih-alih menulis boilerplate auth/session/TOTP dari nol yang rawan bug keamanan, IMS menggunakan **Better Auth** dengan adapter Prisma (100% self-hosted di PostgreSQL internal, tanpa ketergantungan SaaS):
- **Password Hashing:** `Argon2id` (`memoryCost: 65536` [64 MiB], `timeCost: 3`, `parallelism: 1`). Kebijakan password minimal 12 karakter.
- **Session Storage:** Database-backed session (`Session` table) dengan token acak berentropi tinggi dan revokasi instan saat user dinonaktifkan atau ganti password.
- **Cookie Flags:** `HttpOnly`, `SameSite=Lax`, `Secure` (aktif saat HTTPS), masa berlaku idle/absolute dapat dikonfigurasi (default: 8 jam kerja, max 24 jam).
- **2FA TOTP (Plugin `twoFactor` bawaan Better Auth):**
  - Standar RFC 6238 (kompatibel Google Authenticator, Microsoft Authenticator, Authy, Bitwarden), opsional per user atau dapat diwajibkan oleh Super Admin.
  - Secret TOTP & 8 *recovery codes* disimpan terenkripsi/ter-hash di tabel `TwoFactor`.
- **Rate Limiting:** Aktif secara bawaan pada `/api/auth/*` (maks 5 gagal login per 15 menit per email+IP) dan rate limit khusus pada `/api/v1/vault/:id/reveal` (maks 30 reveal/menit per user untuk deteksi eksfiltrasi massal).

---

## 3. Matriks Otorisasi RBAC

Setiap Route Handler dan Server Action wajib melewati `requirePermission(session, permission)` sebelum menyentuh Service Layer.

| Modul / Aksi | Super Admin | Infra Engineer | Viewer / Operator | Auditor |
| :--- | :---: | :---: | :---: | :---: |
| **Dashboard & Global Search (non-secret)** | Read | Read | Read | Read |
| **Sites, Racks, Assets, Licenses** | Full CRUD | Full CRUD | Read | Read |
| **VM Servers & Applications** | Full CRUD | Full CRUD | Read | Read |
| **IPAM (VLAN, Subnet, IP Allocations)** | Full CRUD | Full CRUD | Read | Read |
| **Firewalls (Unit, Rules, VPN, Import Config)** | Full CRUD | Full CRUD | Read | Read |
| **Firewall Config Backup Download** | Yes | Yes | No* | Yes |
| **Runbooks (Create/Edit/Publish/Restore)** | Full CRUD | Full CRUD | Read (Published) | Read (All) |
| **Credential Vault — Metadata List** | Read | Read | No (Hidden) | Read (Metadata only) |
| **Credential Vault — Create/Update/Delete** | Yes | Yes | No | No |
| **Credential Vault — Reveal / Copy Secret** | Yes (Logged) | Yes (Logged) | **DENIED** | **DENIED** |
| **Asset Reports — Generate & Download** | Yes | Yes | Yes (Non-sensitive) | Yes (All) |
| **Bulk Import (Excel/CSV)** | Yes | Yes | No | No |
| **Audit Logs — View & Export** | Yes | Own actions only | No | **Yes (Full)** |
| **Settings — Users, Roles, Branding, SMTP/Webhook** | Full | No | No | Read-only (Settings) |

*\*Catatan: File backup konfigurasi firewall sering mengandung hash password/PSK VPN, sehingga akses download file mentah dibatasi pada Super Admin, Infra Engineer, dan Auditor, serta dicatat di Audit Log.*

---

## 4. Spesifikasi Immutable Audit Log

Aksi berikut **wajib** menghasilkan record di `AuditLog`:
- **Auth:** `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `TOTP_ENABLED`, `TOTP_DISABLED`, `PASSWORD_CHANGED`.
- **Vault:** `CREDENTIAL_CREATE`, `CREDENTIAL_UPDATE`, `CREDENTIAL_DELETE`, `CREDENTIAL_REVEAL`, `CREDENTIAL_COPY`, `CREDENTIAL_ROTATE`.
- **CMDB / IPAM / Firewall / Runbook:** `*_CREATE`, `*_UPDATE`, `*_DELETE`, `FIREWALL_CONFIG_UPLOAD`, `FIREWALL_CONFIG_IMPORT`, `FIREWALL_CONFIG_DOWNLOAD`, `BULK_IMPORT_COMMIT`, `RUNBOOK_RESTORE`.
- **Reports & Settings:** `REPORT_GENERATED`, `USER_ROLE_CHANGED`, `USER_DEACTIVATED`, `SETTINGS_UPDATED`.

**Larangan Keras Logging:**
- Field `AuditLog.metadata` dan logger aplikasi (`pino`/`console`) wajib menerapkan redaction list (`password`, `secret`, `token`, `privateKey`, `passphrase`, `encryptedSecret`, `encryptedDek`, `totpSecret`) agar tidak pernah terjadi kebocoran secret ke log.

---

## 5. Hardening Checklist Deployment On-Premise

1. Jalankan aplikasi di belakang Reverse Proxy TLS internal (HTTPS wajib agar clipboard API browser & cookie `Secure` bekerja optimal).
2. Batasi akses network port PostgreSQL (`5432`), MinIO API (`9000`), dan MinIO Console (`9001`) hanya di dalam internal Docker network (`ims-net`).
3. Simpan `IMS_MASTER_KEY` di file host dengan permission `chmod 400` milik user root/docker dan backup terpisah secara offline.
4. Tetapkan Security Headers di `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Content-Security-Policy` ketat (membolehkan SVG inline hanya untuk diagram Mermaid yang disanitasi).
5. Sanitasi HTML/Markdown pada renderer Runbook (`rehype-sanitize` + Mermaid `securityLevel: 'strict'`) untuk mencegah Stored XSS.
