# Database Design, ERD & Prisma Schema — Infrastructure Management System (IMS)

## 1. Prinsip Desain Database (Efisien, Integritas Ketat & Cepat Dicari)

1. **Typed Foreign Keys + SQL `CHECK` Constraints:**
   - Tabel relasi lintas modul (`ApplicationHost`, `IpAllocation`, `CredentialLink`, `RunbookLink`, `FirewallRuleTarget`) memakai nullable typed foreign keys (`assetId`, `vmId`, `applicationId`) agar PostgreSQL menjaga integritas referensial penuh.
   - Setiap tabel relasi wajib dilengkapi **SQL `CHECK` constraint** (mis. `num_nonnulls(asset_id, vm_id, application_id) = 1`) dan **partial unique index** di file migrasi SQL agar tidak mungkin ada link kosong atau duplikat.
2. **Soft Delete untuk Entitas Kritis (`deletedAt`):**
   - `Asset`, `VirtualMachine`, `Application`, `Credential`, dan `Runbook` memakai `deletedAt DateTime?` agar penghapusan tidak sengaja dapat dipulihkan dan referensi historis di Audit Log/Report tetap utuh.
   - Keunikan `assetTag`, `serialNumber`, dan `slug` diberlakukan melalui **partial unique index (`WHERE deleted_at IS NULL`)** sehingga tag/serial yang sudah dihapus dapat digunakan ulang bila perlu.
3. **IPAM Akurat & Cepat di Level SQL (`ipNumeric` + `networkStart`/`networkEnd`):**
   - `Subnet` menyimpan `networkStart` dan `networkEnd` (`Decimal(39,0)` — mendukung IPv4 maupun IPv6) + `usableHosts Int`.
   - `IpAllocation` menyimpan `ipNumeric` (`Decimal(39,0)`). Hasilnya: **sorting IP selalu akurat secara numerik** (`10.0.0.2` < `10.0.0.10`), cek containment IP dalam CIDR dan cek overlap antar subnet sangat cepat tanpa memuat ribuan baris ke Node.js.
4. **Global Search Tanpa Elasticsearch (`pg_trgm`):**
   - Mengaktifkan ekstensi PostgreSQL `pg_trgm` dengan GIN trigram index pada kolom pencarian utama (`name`, `hostname`, `assetTag`, `serialNumber`, `ipAddress`, `title`) agar `Ctrl+K` Global Search berjalan `< 30ms`.
5. **Immutable Audit Log:**
   - Tabel `AuditLog` bersifat *append-only* dan menyimpan snapshot `actorEmail` & `actorRole`.

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    User ||--o{ Session : has
    User ||--o{ AuditLog : performs
    User ||--o{ RunbookRevision : authors
    User ||--o{ ReportHistory : generates

    Site ||--o{ Rack : contains
    Site ||--o{ Asset : houses
    Site ||--o{ Vlan : scopes
    Site ||--o{ Subnet : scopes

    Rack ||--o{ Asset : mounts

    Asset ||--o| PhysicalServerDetail : extends
    Asset ||--o| FirewallDetail : extends
    Asset ||--o{ VirtualMachine : hosts
    Asset ||--o{ InfraLicense : licensed_by
    Asset ||--o{ IpAllocation : assigned_ips
    Asset ||--o{ CredentialLink : linked_creds
    Asset ||--o{ RunbookLink : linked_runbooks

    VirtualMachine ||--o{ IpAllocation : assigned_ips
    VirtualMachine ||--o{ ApplicationHost : runs
    VirtualMachine ||--o{ CredentialLink : linked_creds
    VirtualMachine ||--o{ RunbookLink : linked_runbooks

    Application ||--o{ ApplicationHost : deployed_on
    Application ||--o{ CredentialLink : linked_creds
    Application ||--o{ RunbookLink : linked_runbooks
    Application ||--o{ FirewallRuleAppLink : allowed_by

    Vlan ||--o{ Subnet : contains
    Subnet ||--o{ IpAllocation : allocates

    FirewallDetail ||--o{ FirewallInterface : has
    FirewallDetail ||--o{ FirewallRule : enforces
    FirewallDetail ||--o{ FirewallVpnTunnel : terminates
    FirewallDetail ||--o{ FirewallConfigBackup : archives
    FirewallRule ||--o{ FirewallRuleAppLink : serves

    Credential ||--o{ CredentialLink : attaches_to

    Runbook ||--o{ RunbookRevision : versions
    Runbook ||--o{ RunbookAttachment : attaches
    Runbook ||--o{ RunbookLink : documents
```

---

## 3. Rancangan Prisma Schema (`prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================================
// 1. AUTHENTICATION (Better Auth Compatible), RBAC & SETTINGS
// ============================================================

enum UserRole {
  SUPER_ADMIN
  INFRA_ENGINEER
  VIEWER
  AUDITOR
}

enum EnvironmentType {
  PRODUCTION
  STAGING
  DEVELOPMENT
  DR
  MANAGEMENT
}

model User {
  id                  String    @id @default(cuid())
  email               String    @unique
  emailVerified       Boolean   @default(true)
  name                String
  role                UserRole  @default(VIEWER)
  department          String?
  isActive            Boolean   @default(true)
  twoFactorEnabled    Boolean   @default(false)
  lastLoginAt         DateTime?
  createdAt           DateTime  @default(now())
  updatedAt           DateTime  @updatedAt

  accounts            Account[]
  sessions            Session[]
  twoFactor           TwoFactor?
  auditLogs           AuditLog[]
  runbookRevisions    RunbookRevision[]
  reportHistories     ReportHistory[]
  firewallBackups     FirewallConfigBackup[]

  @@index([role, isActive])
}

model Account {
  id           String   @id @default(cuid())
  userId       String
  accountId    String
  providerId   String   // "credential" untuk login lokal
  password     String?  // Argon2id hash
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([providerId, accountId])
  @@index([userId])
}

model Session {
  id          String   @id @default(cuid())
  userId      String
  token       String   @unique
  ipAddress   String?
  userAgent   String?
  expiresAt   DateTime
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
}

model TwoFactor {
  id          String   @id @default(cuid())
  userId      String   @unique
  secret      String   // Encrypted TOTP secret
  backupCodes String   // Encrypted/hashed recovery codes

  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model SystemSetting {
  key         String   @id
  value       Json
  updatedById String?
  updatedAt   DateTime @updatedAt
}

// ============================================================
// 2. PHYSICAL LOCATION & RACK MANAGEMENT
// ============================================================

enum SiteType {
  ON_PREMISE_DC
  SERVER_ROOM
  COLOCATION
  BRANCH_OFFICE
  CLOUD_REGION
}

model Site {
  id          String   @id @default(cuid())
  code        String   @unique
  name        String
  type        SiteType @default(ON_PREMISE_DC)
  address     String?
  picName     String?
  picContact  String?
  notes       String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  racks       Rack[]
  assets      Asset[]
  vlans       Vlan[]
  subnets     Subnet[]
}

model Rack {
  id          String   @id @default(cuid())
  siteId      String
  code        String
  name        String
  totalUnits  Int      @default(42)
  powerCapKw  Decimal? @db.Decimal(6, 2)
  locationRow String?
  notes       String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  site        Site     @relation(fields: [siteId], references: [id], onDelete: Restrict)
  assets      Asset[]

  @@unique([siteId, code])
  @@index([siteId])
}

// ============================================================
// 3. INFRASTRUCTURE ASSETS & LIFECYCLE (CMDB CORE)
// ============================================================

enum AssetCategory {
  PHYSICAL_SERVER
  FIREWALL
  SWITCH
  ROUTER
  ACCESS_POINT
  STORAGE
  UPS
  KVM
  LOAD_BALANCER
  OTHER
}

enum AssetStatus {
  ACTIVE
  STAGING
  MAINTENANCE
  SPARE
  DECOMMISSIONED
}

model Asset {
  id               String          @id @default(cuid())
  assetTag         String          // Unik via partial index WHERE deleted_at IS NULL
  name             String
  hostname         String?
  category         AssetCategory
  status           AssetStatus     @default(ACTIVE)
  environment      EnvironmentType @default(PRODUCTION)

  vendor           String?
  model            String?
  serialNumber     String?         // Unik via partial index WHERE deleted_at IS NULL
  firmwareVersion  String?

  siteId           String?
  rackId           String?
  uStart           Int?
  uHeight          Int?

  purchaseDate     DateTime?
  poNumber         String?
  supplierVendor   String?
  purchasePrice    Decimal?        @db.Decimal(14, 2)
  currency         String          @default("IDR")
  warrantyExpiry   DateTime?
  supportExpiry    DateTime?
  eolDate          DateTime?
  picName          String?
  department       String?
  notes            String?
  customAttributes Json?

  deletedAt        DateTime?
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  site             Site?                 @relation(fields: [siteId], references: [id], onDelete: SetNull)
  rack             Rack?                 @relation(fields: [rackId], references: [id], onDelete: SetNull)

  physicalServer   PhysicalServerDetail?
  firewall         FirewallDetail?
  hostedVms        VirtualMachine[]      @relation("HostServerVms")
  licenses         InfraLicense[]
  ipAllocations    IpAllocation[]
  applicationHosts ApplicationHost[]
  credentialLinks  CredentialLink[]
  runbookLinks     RunbookLink[]

  @@index([category, status, deletedAt])
  @@index([siteId, rackId])
  @@index([warrantyExpiry])
  @@index([eolDate])
}

model PhysicalServerDetail {
  id               String   @id @default(cuid())
  assetId          String   @unique
  cpuModel         String?
  cpuSockets       Int?
  cpuCoresTotal    Int?
  ramTotalGb       Int?
  storageTotalGb   Int?
  storageConfig    String?
  hypervisorType   String?
  clusterName      String?
  osVersion        String?
  mgmtInterface    String?
  powerSupplies    Int?     @default(2)

  asset            Asset    @relation(fields: [assetId], references: [id], onDelete: Cascade)
}

model InfraLicense {
  id             String    @id @default(cuid())
  name           String
  vendor         String
  licenseType    String?
  quantity       Int       @default(1)
  assetId        String?
  purchaseDate   DateTime?
  expiryDate     DateTime?
  poNumber       String?
  notes          String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  asset          Asset?    @relation(fields: [assetId], references: [id], onDelete: SetNull)

  @@index([expiryDate])
}

// ============================================================
// 4. VIRTUAL MACHINES & APPLICATIONS
// ============================================================

enum VmStatus {
  RUNNING
  STOPPED
  MAINTENANCE
  DECOMMISSIONED
}

model VirtualMachine {
  id               String          @id @default(cuid())
  name             String
  hostname         String?
  hostAssetId      String?
  hypervisorVmId   String?
  status           VmStatus        @default(RUNNING)
  environment      EnvironmentType @default(PRODUCTION)

  osName           String?
  osVersion        String?
  vcpu             Int             @default(2)
  ramGb            Int             @default(4)
  diskGb           Int             @default(50)
  backupPolicy     String?
  picName          String?
  notes            String?

  deletedAt        DateTime?
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  hostAsset        Asset?            @relation("HostServerVms", fields: [hostAssetId], references: [id], onDelete: SetNull)
  ipAllocations    IpAllocation[]
  applicationHosts ApplicationHost[]
  credentialLinks  CredentialLink[]
  runbookLinks     RunbookLink[]

  @@index([hostAssetId, deletedAt])
  @@index([status, environment, deletedAt])
}

enum AppCriticality {
  CRITICAL
  HIGH
  MEDIUM
  LOW
}

model Application {
  id               String          @id @default(cuid())
  code             String          // Unik via partial index WHERE deleted_at IS NULL
  name             String
  description      String?
  criticality      AppCriticality  @default(MEDIUM)
  environment      EnvironmentType @default(PRODUCTION)
  url              String?
  ports            String?
  techStack        String?
  businessOwner    String?
  technicalPic     String?
  repositoryUrl    String?
  notes            String?
  deletedAt        DateTime?
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  hosts            ApplicationHost[]
  firewallRuleApps FirewallRuleAppLink[]
  credentialLinks  CredentialLink[]
  runbookLinks     RunbookLink[]

  @@index([criticality, environment, deletedAt])
}

model ApplicationHost {
  id            String          @id @default(cuid())
  applicationId String
  assetId       String?
  vmId          String?
  role          String?

  application   Application     @relation(fields: [applicationId], references: [id], onDelete: Cascade)
  asset         Asset?          @relation(fields: [assetId], references: [id], onDelete: Cascade)
  vm            VirtualMachine? @relation(fields: [vmId], references: [id], onDelete: Cascade)

  @@unique([applicationId, assetId])
  @@unique([applicationId, vmId])
  @@index([vmId])
  @@index([assetId])
}

// ============================================================
// 5. STRUCTURED IPAM (VLAN, SUBNET, IP ALLOCATION)
// ============================================================

enum IpStatus {
  USED
  RESERVED
  DHCP
  AVAILABLE
}

enum IpRole {
  PRODUCTION
  MANAGEMENT_ILO
  CLUSTER
  VIP_FLOATING
  WAN
  DMZ
  OTHER
}

model Vlan {
  id          String   @id @default(cuid())
  siteId      String?
  vlanNumber  Int
  name        String
  description String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  site        Site?    @relation(fields: [siteId], references: [id], onDelete: SetNull)
  subnets     Subnet[]

  @@unique([siteId, vlanNumber])
}

model Subnet {
  id           String          @id @default(cuid())
  siteId       String?
  vlanId       String?
  cidr         String          // Mis. "10.10.20.0/24"
  ipVersion    Int             @default(4) // 4 atau 6
  networkStart Decimal         @db.Decimal(39, 0) // Numerik awal subnet untuk range & overlap check
  networkEnd   Decimal         @db.Decimal(39, 0) // Numerik akhir subnet
  usableHosts  Int             @default(254)
  name         String
  gateway      String?
  dnsServers   String?
  dhcpRange    String?
  environment  EnvironmentType @default(PRODUCTION)
  description  String?
  createdAt    DateTime        @default(now())
  updatedAt    DateTime        @updatedAt

  site         Site?           @relation(fields: [siteId], references: [id], onDelete: SetNull)
  vlan         Vlan?           @relation(fields: [vlanId], references: [id], onDelete: SetNull)
  allocations  IpAllocation[]

  @@unique([siteId, cidr])
  @@index([vlanId])
  @@index([networkStart, networkEnd])
}

model IpAllocation {
  id            String          @id @default(cuid())
  subnetId      String
  ipAddress     String
  ipNumeric     Decimal         @db.Decimal(39, 0) // Sorting numerik & validasi range cepat
  status        IpStatus        @default(USED)
  role          IpRole          @default(PRODUCTION)
  interfaceName String?
  dnsName       String?
  macAddress    String?
  description   String?

  assetId       String?
  vmId          String?

  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt

  subnet        Subnet          @relation(fields: [subnetId], references: [id], onDelete: Cascade)
  asset         Asset?          @relation(fields: [assetId], references: [id], onDelete: SetNull)
  vm            VirtualMachine? @relation(fields: [vmId], references: [id], onDelete: SetNull)

  @@unique([subnetId, ipAddress])
  @@index([subnetId, ipNumeric])
  @@index([ipAddress])
  @@index([assetId])
  @@index([vmId])
}

// ============================================================
// 6. FIREWALL DOCUMENTATION & CONFIG IMPORTS
// ============================================================

enum FirewallVendor {
  FORTIGATE
  MIKROTIK
  WATCHGUARD_FIREBOX
  OTHER
}

enum FirewallHaMode {
  STANDALONE
  ACTIVE_PASSIVE
  ACTIVE_ACTIVE
}

enum FirewallAction {
  ALLOW
  DENY
  DROP
  REJECT
}

model FirewallDetail {
  id               String         @id @default(cuid())
  assetId          String         @unique
  vendor           FirewallVendor
  haMode           FirewallHaMode @default(STANDALONE)
  haPeerAssetId    String?
  managementUrl    String?
  lastConfigSyncAt DateTime?

  asset            Asset                  @relation(fields: [assetId], references: [id], onDelete: Cascade)
  interfaces       FirewallInterface[]
  rules            FirewallRule[]
  vpnTunnels       FirewallVpnTunnel[]
  configBackups    FirewallConfigBackup[]
}

model FirewallInterface {
  id            String         @id @default(cuid())
  firewallId    String
  name          String
  zone          String?
  ipCidr        String?
  vlanNumber    Int?
  role          String?
  status        String         @default("UP")
  description   String?

  firewall      FirewallDetail @relation(fields: [firewallId], references: [id], onDelete: Cascade)

  @@unique([firewallId, name])
}

model FirewallRule {
  id              String         @id @default(cuid())
  firewallId      String
  externalRuleId  String?
  sequence        Int            @default(0)
  name            String
  chainOrType     String         @default("POLICY")
  sourceZone      String?
  sourceAddress   String
  destZone        String?
  destAddress     String
  servicePort     String
  action          FirewallAction @default(ALLOW)
  natEnabled      Boolean        @default(false)
  natDetail       String?
  isEnabled       Boolean        @default(true)
  isLogged        Boolean        @default(true)
  ticketNumber    String?
  businessReason  String?
  reviewDueDate   DateTime?
  rawVendorMeta   Json?
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt

  firewall        FirewallDetail        @relation(fields: [firewallId], references: [id], onDelete: Cascade)
  appLinks        FirewallRuleAppLink[]

  @@index([firewallId, sequence])
  @@index([firewallId, externalRuleId])
  @@index([reviewDueDate])
}

model FirewallRuleAppLink {
  id             String       @id @default(cuid())
  firewallRuleId String
  applicationId  String

  firewallRule   FirewallRule @relation(fields: [firewallRuleId], references: [id], onDelete: Cascade)
  application    Application  @relation(fields: [applicationId], references: [id], onDelete: Cascade)

  @@unique([firewallRuleId, applicationId])
}

model FirewallVpnTunnel {
  id             String         @id @default(cuid())
  firewallId     String
  name           String
  vpnType        String
  localGateway   String?
  remoteGateway  String?
  localSubnets   String?
  remoteSubnets  String?
  encryptionInfo String?
  status         String         @default("ACTIVE")
  remotePic      String?
  notes          String?

  firewall       FirewallDetail @relation(fields: [firewallId], references: [id], onDelete: Cascade)

  @@index([firewallId])
}

model FirewallConfigBackup {
  id             String         @id @default(cuid())
  firewallId     String
  fileName       String
  objectKey      String
  fileSizeBytes  Int
  sha256Checksum String
  vendorFormat   FirewallVendor
  importedRules  Int            @default(0)
  uploadedById   String
  notes          String?
  createdAt      DateTime       @default(now())

  firewall       FirewallDetail @relation(fields: [firewallId], references: [id], onDelete: Cascade)
  uploadedBy     User           @relation(fields: [uploadedById], references: [id], onDelete: Restrict)

  @@index([firewallId, createdAt])
}

// ============================================================
// 7. ENCRYPTED CREDENTIAL VAULT
// ============================================================

enum CredentialType {
  USERNAME_PASSWORD
  SSH_KEY
  API_TOKEN
  SNMP
  SSL_CERTIFICATE
  DATABASE_DSN
  OTHER
}

model Credential {
  id                  String          @id @default(cuid())
  title               String
  type                CredentialType  @default(USERNAME_PASSWORD)
  environment         EnvironmentType @default(PRODUCTION)
  username            String?
  targetHostUrl       String?
  notes               String?

  encryptedSecret     String
  secretIv            String
  secretAuthTag       String
  encryptedDek        String
  dekIv               String
  dekAuthTag          String
  keyVersion          Int             @default(1)

  lastRotatedAt       DateTime?
  nextRotationAt      DateTime?
  expiresAt           DateTime?
  deletedAt           DateTime?
  createdAt           DateTime        @default(now())
  updatedAt           DateTime        @updatedAt

  links               CredentialLink[]

  @@index([type, environment, deletedAt])
  @@index([nextRotationAt])
  @@index([expiresAt])
}

model CredentialLink {
  id            String          @id @default(cuid())
  credentialId  String
  assetId       String?
  vmId          String?
  applicationId String?

  credential    Credential      @relation(fields: [credentialId], references: [id], onDelete: Cascade)
  asset         Asset?          @relation(fields: [assetId], references: [id], onDelete: Cascade)
  vm            VirtualMachine? @relation(fields: [vmId], references: [id], onDelete: Cascade)
  application   Application?    @relation(fields: [applicationId], references: [id], onDelete: Cascade)

  @@unique([credentialId, assetId])
  @@unique([credentialId, vmId])
  @@unique([credentialId, applicationId])
  @@index([assetId])
  @@index([vmId])
  @@index([applicationId])
}

// ============================================================
// 8. APPLICATION RUNBOOKS & KNOWLEDGE BASE
// ============================================================

enum RunbookStatus {
  DRAFT
  PUBLISHED
  NEEDS_REVIEW
  ARCHIVED
}

enum RunbookCategory {
  DEPLOYMENT
  INCIDENT_TROUBLESHOOTING
  BACKUP_RESTORE
  DISASTER_RECOVERY
  MAINTENANCE_SOP
  ARCHITECTURE_DOC
  OTHER
}

model Runbook {
  id              String          @id @default(cuid())
  slug            String          // Unik via partial index WHERE deleted_at IS NULL
  title           String
  category        RunbookCategory @default(MAINTENANCE_SOP)
  status          RunbookStatus   @default(DRAFT)
  tags            String[]        @default([])
  contentMarkdown String          @db.Text
  currentVersion  Int             @default(1)
  isTemplate      Boolean         @default(false)
  lastReviewedAt  DateTime?
  nextReviewAt    DateTime?
  deletedAt       DateTime?
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  revisions       RunbookRevision[]
  attachments     RunbookAttachment[]
  links           RunbookLink[]

  @@index([status, category, deletedAt])
  @@index([nextReviewAt])
}

model RunbookRevision {
  id              String   @id @default(cuid())
  runbookId       String
  version         Int
  title           String
  contentMarkdown String   @db.Text
  changeSummary   String?
  authorId        String
  createdAt       DateTime @default(now())

  runbook         Runbook  @relation(fields: [runbookId], references: [id], onDelete: Cascade)
  author          User     @relation(fields: [authorId], references: [id], onDelete: Restrict)

  @@unique([runbookId, version])
  @@index([runbookId, createdAt])
}

model RunbookAttachment {
  id            String   @id @default(cuid())
  runbookId     String
  fileName      String
  mimeType      String
  fileSizeBytes Int
  objectKey     String
  isInlineImage Boolean  @default(false)
  createdAt     DateTime @default(now())

  runbook       Runbook  @relation(fields: [runbookId], references: [id], onDelete: Cascade)

  @@index([runbookId])
}

model RunbookLink {
  id            String          @id @default(cuid())
  runbookId     String
  assetId       String?
  vmId          String?
  applicationId String?

  runbook       Runbook         @relation(fields: [runbookId], references: [id], onDelete: Cascade)
  asset         Asset?          @relation(fields: [assetId], references: [id], onDelete: Cascade)
  vm            VirtualMachine? @relation(fields: [vmId], references: [id], onDelete: Cascade)
  application   Application?    @relation(fields: [applicationId], references: [id], onDelete: Cascade)

  @@unique([runbookId, assetId])
  @@unique([runbookId, vmId])
  @@unique([runbookId, applicationId])
  @@index([assetId])
  @@index([vmId])
  @@index([applicationId])
}

// ============================================================
// 9. REPORTING ARCHIVE, ALERTS & IMMUTABLE AUDIT LOG
// ============================================================

enum ReportType {
  ASSET_INVENTORY
  SERVER_VM_CAPACITY
  IPAM_ALLOCATION
  FIREWALL_AUDIT
  EXPIRY_COMPLIANCE
  RUNBOOK_EXPORT
}

enum ReportFormat {
  PDF
  XLSX
}

model ReportHistory {
  id             String       @id @default(cuid())
  reportType     ReportType
  format         ReportFormat
  title          String
  filtersApplied Json?
  objectKey      String
  fileSizeBytes  Int
  generatedById  String
  createdAt      DateTime     @default(now())

  generatedBy    User         @relation(fields: [generatedById], references: [id], onDelete: Restrict)

  @@index([reportType, createdAt])
}

enum AlertSeverity {
  INFO
  WARNING
  CRITICAL
}

model SystemAlert {
  id          String        @id @default(cuid())
  code        String
  severity    AlertSeverity
  title       String
  message     String
  entityType  String
  entityId    String
  isResolved  Boolean       @default(false)
  notifiedAt  DateTime?
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt

  @@unique([code, entityType, entityId])
  @@index([isResolved, severity])
}

model AuditLog {
  id          String   @id @default(cuid())
  actorId     String?
  actorEmail  String
  actorRole   UserRole
  action      String
  module      String
  entityId    String?
  entityLabel String?
  ipAddress   String?
  userAgent   String?
  metadata    Json?
  createdAt   DateTime @default(now())

  actor       User?    @relation(fields: [actorId], references: [id], onDelete: SetNull)

  @@index([module, action, createdAt])
  @@index([actorId, createdAt])
  @@index([entityId])
}
```

---

## 4. Custom SQL Constraints & Indexes (Wajib di Migrasi Awal)

Fitur PostgreSQL berikut ditambahkan langsung pada file migrasi SQL Prisma pertama:

```sql
-- 1. Aktifkan pg_trgm untuk Global Search cepat (<30ms)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Partial Unique Indexes untuk Soft Delete
CREATE UNIQUE INDEX "Asset_assetTag_active_key" ON "Asset"("assetTag") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Asset_serialNumber_active_key" ON "Asset"("serialNumber") WHERE "serialNumber" IS NOT NULL AND "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Application_code_active_key" ON "Application"("code") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Runbook_slug_active_key" ON "Runbook"("slug") WHERE "deletedAt" IS NULL;

-- 3. CHECK Constraints: tepat satu target pada tabel relasi lintas modul
ALTER TABLE "ApplicationHost"
  ADD CONSTRAINT "chk_apphost_single_target" CHECK (num_nonnulls("assetId", "vmId") = 1);
ALTER TABLE "CredentialLink"
  ADD CONSTRAINT "chk_credlink_single_target" CHECK (num_nonnulls("assetId", "vmId", "applicationId") = 1);
ALTER TABLE "RunbookLink"
  ADD CONSTRAINT "chk_runbooklink_single_target" CHECK (num_nonnulls("assetId", "vmId", "applicationId") = 1);
ALTER TABLE "IpAllocation"
  ADD CONSTRAINT "chk_ipalloc_at_most_one_owner" CHECK (num_nonnulls("assetId", "vmId") <= 1);

-- 4. GIN Trigram Indexes untuk Global Search (Ctrl+K)
CREATE INDEX "idx_asset_search_trgm" ON "Asset" USING gin (("name" || ' ' || coalesce("hostname",'') || ' ' || "assetTag" || ' ' || coalesce("serialNumber",'')) gin_trgm_ops);
CREATE INDEX "idx_vm_search_trgm" ON "VirtualMachine" USING gin (("name" || ' ' || coalesce("hostname",'')) gin_trgm_ops);
CREATE INDEX "idx_runbook_search_trgm" ON "Runbook" USING gin ("title" gin_trgm_ops);
```
