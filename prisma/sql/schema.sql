-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'INFRA_ENGINEER', 'VIEWER', 'AUDITOR');

-- CreateEnum
CREATE TYPE "EnvironmentType" AS ENUM ('PRODUCTION', 'STAGING', 'DEVELOPMENT', 'DR', 'MANAGEMENT');

-- CreateEnum
CREATE TYPE "SiteType" AS ENUM ('ON_PREMISE_DC', 'SERVER_ROOM', 'COLOCATION', 'BRANCH_OFFICE', 'CLOUD_REGION');

-- CreateEnum
CREATE TYPE "AssetCategory" AS ENUM ('PHYSICAL_SERVER', 'FIREWALL', 'SWITCH', 'ROUTER', 'ACCESS_POINT', 'STORAGE', 'UPS', 'KVM', 'LOAD_BALANCER', 'WORKSTATION', 'PERIPHERAL', 'COMPONENT_RAM', 'COMPONENT_STORAGE', 'COMPONENT_NIC_SFP', 'COMPONENT_PSU', 'COMPONENT_CPU', 'OTHER');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('ACTIVE', 'STAGING', 'MAINTENANCE', 'SPARE', 'DECOMMISSIONED');

-- CreateEnum
CREATE TYPE "VmStatus" AS ENUM ('RUNNING', 'STOPPED', 'MAINTENANCE', 'DECOMMISSIONED');

-- CreateEnum
CREATE TYPE "AppCriticality" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "IpStatus" AS ENUM ('USED', 'RESERVED', 'DHCP', 'AVAILABLE');

-- CreateEnum
CREATE TYPE "IpRole" AS ENUM ('PRODUCTION', 'MANAGEMENT_ILO', 'CLUSTER', 'VIP_FLOATING', 'WAN', 'DMZ', 'OTHER');

-- CreateEnum
CREATE TYPE "FirewallVendor" AS ENUM ('FORTIGATE', 'MIKROTIK', 'WATCHGUARD_FIREBOX', 'OTHER');

-- CreateEnum
CREATE TYPE "FirewallHaMode" AS ENUM ('STANDALONE', 'ACTIVE_PASSIVE', 'ACTIVE_ACTIVE');

-- CreateEnum
CREATE TYPE "FirewallAction" AS ENUM ('ALLOW', 'DENY', 'DROP', 'REJECT');

-- CreateEnum
CREATE TYPE "CredentialType" AS ENUM ('USERNAME_PASSWORD', 'SSH_KEY', 'API_TOKEN', 'SNMP', 'SSL_CERTIFICATE', 'DATABASE_DSN', 'OTHER');

-- CreateEnum
CREATE TYPE "RunbookStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'NEEDS_REVIEW', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "RunbookCategory" AS ENUM ('DEPLOYMENT', 'INCIDENT_TROUBLESHOOTING', 'BACKUP_RESTORE', 'DISASTER_RECOVERY', 'MAINTENANCE_SOP', 'ARCHITECTURE_DOC', 'OTHER');

-- CreateEnum
CREATE TYPE "ReportType" AS ENUM ('ASSET_INVENTORY', 'ASSET_COMPONENTS', 'SOFTWARE_LICENSES', 'SERVER_VM_CAPACITY', 'IPAM_ALLOCATION', 'FIREWALL_AUDIT', 'EXPIRY_COMPLIANCE', 'RUNBOOK_EXPORT');

-- CreateEnum
CREATE TYPE "ReportFormat" AS ENUM ('PDF', 'XLSX');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT true,
    "name" TEXT NOT NULL,
    "image" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'VIEWER',
    "department" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3),

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TwoFactor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "verified" BOOLEAN DEFAULT true,
    "failedVerificationCount" INTEGER DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),

    CONSTRAINT "TwoFactor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Site" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "SiteType" NOT NULL DEFAULT 'ON_PREMISE_DC',
    "address" TEXT,
    "picName" TEXT,
    "picContact" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Site_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rack" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "totalUnits" INTEGER NOT NULL DEFAULT 42,
    "powerCapKw" DECIMAL(6,2),
    "locationRow" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "assetTag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hostname" TEXT,
    "category" "AssetCategory" NOT NULL,
    "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "environment" "EnvironmentType" NOT NULL DEFAULT 'PRODUCTION',
    "vendor" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "firmwareVersion" TEXT,
    "siteId" TEXT,
    "rackId" TEXT,
    "uStart" INTEGER,
    "uHeight" INTEGER,
    "purchaseDate" TIMESTAMP(3),
    "poNumber" TEXT,
    "supplierVendor" TEXT,
    "purchasePrice" DECIMAL(14,2),
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "warrantyExpiry" TIMESTAMP(3),
    "supportExpiry" TIMESTAMP(3),
    "eolDate" TIMESTAMP(3),
    "picName" TEXT,
    "department" TEXT,
    "notes" TEXT,
    "customAttributes" JSONB,
    "parentAssetId" TEXT,
    "componentSpec" JSONB,
    "labelAccessPasswordHash" TEXT,
    "labelRequirePassword" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhysicalServerDetail" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "cpuModel" TEXT,
    "cpuSockets" INTEGER,
    "cpuCoresTotal" INTEGER,
    "ramTotalGb" INTEGER,
    "storageTotalGb" INTEGER,
    "storageConfig" TEXT,
    "hypervisorType" TEXT,
    "clusterName" TEXT,
    "osVersion" TEXT,
    "mgmtInterface" TEXT,
    "powerSupplies" INTEGER DEFAULT 2,

    CONSTRAINT "PhysicalServerDetail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InfraLicense" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vendor" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'LICENSE',
    "version" TEXT,
    "licenseType" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "seatsUsed" INTEGER,
    "assetId" TEXT,
    "applicationId" TEXT,
    "credentialId" TEXT,
    "purchaseDate" TIMESTAMP(3),
    "expiryDate" TIMESTAMP(3),
    "poNumber" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InfraLicense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VirtualMachine" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hostname" TEXT,
    "hostAssetId" TEXT,
    "hypervisorVmId" TEXT,
    "status" "VmStatus" NOT NULL DEFAULT 'RUNNING',
    "environment" "EnvironmentType" NOT NULL DEFAULT 'PRODUCTION',
    "osName" TEXT,
    "osVersion" TEXT,
    "vcpu" INTEGER NOT NULL DEFAULT 2,
    "ramGb" INTEGER NOT NULL DEFAULT 4,
    "diskGb" INTEGER NOT NULL DEFAULT 50,
    "backupPolicy" TEXT,
    "picName" TEXT,
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VirtualMachine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "criticality" "AppCriticality" NOT NULL DEFAULT 'MEDIUM',
    "environment" "EnvironmentType" NOT NULL DEFAULT 'PRODUCTION',
    "url" TEXT,
    "ports" TEXT,
    "techStack" TEXT,
    "businessOwner" TEXT,
    "technicalPic" TEXT,
    "repositoryUrl" TEXT,
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationHost" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "assetId" TEXT,
    "vmId" TEXT,
    "role" TEXT,

    CONSTRAINT "ApplicationHost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vlan" (
    "id" TEXT NOT NULL,
    "siteId" TEXT,
    "vlanNumber" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subnet" (
    "id" TEXT NOT NULL,
    "siteId" TEXT,
    "vlanId" TEXT,
    "cidr" TEXT NOT NULL,
    "ipVersion" INTEGER NOT NULL DEFAULT 4,
    "networkStart" DECIMAL(39,0) NOT NULL,
    "networkEnd" DECIMAL(39,0) NOT NULL,
    "usableHosts" INTEGER NOT NULL DEFAULT 254,
    "name" TEXT NOT NULL,
    "gateway" TEXT,
    "dnsServers" TEXT,
    "dhcpRange" TEXT,
    "environment" "EnvironmentType" NOT NULL DEFAULT 'PRODUCTION',
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subnet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IpAllocation" (
    "id" TEXT NOT NULL,
    "subnetId" TEXT NOT NULL,
    "ipAddress" TEXT NOT NULL,
    "ipNumeric" DECIMAL(39,0) NOT NULL,
    "status" "IpStatus" NOT NULL DEFAULT 'USED',
    "role" "IpRole" NOT NULL DEFAULT 'PRODUCTION',
    "interfaceName" TEXT,
    "dnsName" TEXT,
    "macAddress" TEXT,
    "description" TEXT,
    "assetId" TEXT,
    "vmId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IpAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FirewallDetail" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "vendor" "FirewallVendor" NOT NULL,
    "haMode" "FirewallHaMode" NOT NULL DEFAULT 'STANDALONE',
    "haPeerAssetId" TEXT,
    "managementUrl" TEXT,
    "lastConfigSyncAt" TIMESTAMP(3),

    CONSTRAINT "FirewallDetail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FirewallInterface" (
    "id" TEXT NOT NULL,
    "firewallId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "zone" TEXT,
    "ipCidr" TEXT,
    "vlanNumber" INTEGER,
    "role" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UP',
    "description" TEXT,

    CONSTRAINT "FirewallInterface_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FirewallRule" (
    "id" TEXT NOT NULL,
    "firewallId" TEXT NOT NULL,
    "externalRuleId" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "chainOrType" TEXT NOT NULL DEFAULT 'POLICY',
    "sourceZone" TEXT,
    "sourceAddress" TEXT NOT NULL,
    "destZone" TEXT,
    "destAddress" TEXT NOT NULL,
    "servicePort" TEXT NOT NULL,
    "action" "FirewallAction" NOT NULL DEFAULT 'ALLOW',
    "natEnabled" BOOLEAN NOT NULL DEFAULT false,
    "natDetail" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isLogged" BOOLEAN NOT NULL DEFAULT true,
    "ticketNumber" TEXT,
    "businessReason" TEXT,
    "reviewDueDate" TIMESTAMP(3),
    "rawVendorMeta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FirewallRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FirewallRuleAppLink" (
    "id" TEXT NOT NULL,
    "firewallRuleId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,

    CONSTRAINT "FirewallRuleAppLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FirewallVpnTunnel" (
    "id" TEXT NOT NULL,
    "firewallId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vpnType" TEXT NOT NULL,
    "localGateway" TEXT,
    "remoteGateway" TEXT,
    "localSubnets" TEXT,
    "remoteSubnets" TEXT,
    "encryptionInfo" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "remotePic" TEXT,
    "notes" TEXT,

    CONSTRAINT "FirewallVpnTunnel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FirewallConfigBackup" (
    "id" TEXT NOT NULL,
    "firewallId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "sha256Checksum" TEXT NOT NULL,
    "vendorFormat" "FirewallVendor" NOT NULL,
    "importedRules" INTEGER NOT NULL DEFAULT 0,
    "uploadedById" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FirewallConfigBackup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Credential" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "CredentialType" NOT NULL DEFAULT 'USERNAME_PASSWORD',
    "environment" "EnvironmentType" NOT NULL DEFAULT 'PRODUCTION',
    "username" TEXT,
    "targetHostUrl" TEXT,
    "notes" TEXT,
    "encryptedSecret" TEXT NOT NULL,
    "secretIv" TEXT NOT NULL,
    "secretAuthTag" TEXT NOT NULL,
    "encryptedDek" TEXT NOT NULL,
    "dekIv" TEXT NOT NULL,
    "dekAuthTag" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "lastRotatedAt" TIMESTAMP(3),
    "nextRotationAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Credential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CredentialLink" (
    "id" TEXT NOT NULL,
    "credentialId" TEXT NOT NULL,
    "assetId" TEXT,
    "vmId" TEXT,
    "applicationId" TEXT,

    CONSTRAINT "CredentialLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Runbook" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "RunbookCategory" NOT NULL DEFAULT 'MAINTENANCE_SOP',
    "status" "RunbookStatus" NOT NULL DEFAULT 'DRAFT',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "contentMarkdown" TEXT NOT NULL,
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "lastReviewedAt" TIMESTAMP(3),
    "nextReviewAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Runbook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RunbookRevision" (
    "id" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "contentMarkdown" TEXT NOT NULL,
    "changeSummary" TEXT,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RunbookRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RunbookAttachment" (
    "id" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "objectKey" TEXT NOT NULL,
    "isInlineImage" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RunbookAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RunbookLink" (
    "id" TEXT NOT NULL,
    "runbookId" TEXT NOT NULL,
    "assetId" TEXT,
    "vmId" TEXT,
    "applicationId" TEXT,

    CONSTRAINT "RunbookLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportHistory" (
    "id" TEXT NOT NULL,
    "reportType" "ReportType" NOT NULL,
    "format" "ReportFormat" NOT NULL,
    "title" TEXT NOT NULL,
    "filtersApplied" JSONB,
    "objectKey" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "generatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemAlert" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "isResolved" BOOLEAN NOT NULL DEFAULT false,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorEmail" TEXT NOT NULL,
    "actorRole" "UserRole" NOT NULL,
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "entityId" TEXT,
    "entityLabel" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_providerId_accountId_key" ON "Account"("providerId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

-- CreateIndex
CREATE INDEX "TwoFactor_userId_idx" ON "TwoFactor"("userId");

-- CreateIndex
CREATE INDEX "TwoFactor_secret_idx" ON "TwoFactor"("secret");

-- CreateIndex
CREATE UNIQUE INDEX "Site_code_key" ON "Site"("code");

-- CreateIndex
CREATE INDEX "Rack_siteId_idx" ON "Rack"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Rack_siteId_code_key" ON "Rack"("siteId", "code");

-- CreateIndex
CREATE INDEX "Asset_category_status_deletedAt_idx" ON "Asset"("category", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Asset_siteId_rackId_idx" ON "Asset"("siteId", "rackId");

-- CreateIndex
CREATE INDEX "Asset_parentAssetId_idx" ON "Asset"("parentAssetId");

-- CreateIndex
CREATE INDEX "Asset_warrantyExpiry_idx" ON "Asset"("warrantyExpiry");

-- CreateIndex
CREATE INDEX "Asset_eolDate_idx" ON "Asset"("eolDate");

-- CreateIndex
CREATE UNIQUE INDEX "PhysicalServerDetail_assetId_key" ON "PhysicalServerDetail"("assetId");

-- CreateIndex
CREATE INDEX "InfraLicense_expiryDate_idx" ON "InfraLicense"("expiryDate");

-- CreateIndex
CREATE INDEX "InfraLicense_category_idx" ON "InfraLicense"("category");

-- CreateIndex
CREATE INDEX "VirtualMachine_hostAssetId_deletedAt_idx" ON "VirtualMachine"("hostAssetId", "deletedAt");

-- CreateIndex
CREATE INDEX "VirtualMachine_status_environment_deletedAt_idx" ON "VirtualMachine"("status", "environment", "deletedAt");

-- CreateIndex
CREATE INDEX "Application_criticality_environment_deletedAt_idx" ON "Application"("criticality", "environment", "deletedAt");

-- CreateIndex
CREATE INDEX "ApplicationHost_vmId_idx" ON "ApplicationHost"("vmId");

-- CreateIndex
CREATE INDEX "ApplicationHost_assetId_idx" ON "ApplicationHost"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationHost_applicationId_assetId_key" ON "ApplicationHost"("applicationId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationHost_applicationId_vmId_key" ON "ApplicationHost"("applicationId", "vmId");

-- CreateIndex
CREATE UNIQUE INDEX "Vlan_siteId_vlanNumber_key" ON "Vlan"("siteId", "vlanNumber");

-- CreateIndex
CREATE INDEX "Subnet_vlanId_idx" ON "Subnet"("vlanId");

-- CreateIndex
CREATE INDEX "Subnet_networkStart_networkEnd_idx" ON "Subnet"("networkStart", "networkEnd");

-- CreateIndex
CREATE UNIQUE INDEX "Subnet_siteId_cidr_key" ON "Subnet"("siteId", "cidr");

-- CreateIndex
CREATE INDEX "IpAllocation_subnetId_ipNumeric_idx" ON "IpAllocation"("subnetId", "ipNumeric");

-- CreateIndex
CREATE INDEX "IpAllocation_ipAddress_idx" ON "IpAllocation"("ipAddress");

-- CreateIndex
CREATE INDEX "IpAllocation_assetId_idx" ON "IpAllocation"("assetId");

-- CreateIndex
CREATE INDEX "IpAllocation_vmId_idx" ON "IpAllocation"("vmId");

-- CreateIndex
CREATE UNIQUE INDEX "IpAllocation_subnetId_ipAddress_key" ON "IpAllocation"("subnetId", "ipAddress");

-- CreateIndex
CREATE UNIQUE INDEX "FirewallDetail_assetId_key" ON "FirewallDetail"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "FirewallInterface_firewallId_name_key" ON "FirewallInterface"("firewallId", "name");

-- CreateIndex
CREATE INDEX "FirewallRule_firewallId_sequence_idx" ON "FirewallRule"("firewallId", "sequence");

-- CreateIndex
CREATE INDEX "FirewallRule_firewallId_externalRuleId_idx" ON "FirewallRule"("firewallId", "externalRuleId");

-- CreateIndex
CREATE INDEX "FirewallRule_reviewDueDate_idx" ON "FirewallRule"("reviewDueDate");

-- CreateIndex
CREATE UNIQUE INDEX "FirewallRuleAppLink_firewallRuleId_applicationId_key" ON "FirewallRuleAppLink"("firewallRuleId", "applicationId");

-- CreateIndex
CREATE INDEX "FirewallVpnTunnel_firewallId_idx" ON "FirewallVpnTunnel"("firewallId");

-- CreateIndex
CREATE INDEX "FirewallConfigBackup_firewallId_createdAt_idx" ON "FirewallConfigBackup"("firewallId", "createdAt");

-- CreateIndex
CREATE INDEX "Credential_type_environment_deletedAt_idx" ON "Credential"("type", "environment", "deletedAt");

-- CreateIndex
CREATE INDEX "Credential_nextRotationAt_idx" ON "Credential"("nextRotationAt");

-- CreateIndex
CREATE INDEX "Credential_expiresAt_idx" ON "Credential"("expiresAt");

-- CreateIndex
CREATE INDEX "CredentialLink_assetId_idx" ON "CredentialLink"("assetId");

-- CreateIndex
CREATE INDEX "CredentialLink_vmId_idx" ON "CredentialLink"("vmId");

-- CreateIndex
CREATE INDEX "CredentialLink_applicationId_idx" ON "CredentialLink"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "CredentialLink_credentialId_assetId_key" ON "CredentialLink"("credentialId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "CredentialLink_credentialId_vmId_key" ON "CredentialLink"("credentialId", "vmId");

-- CreateIndex
CREATE UNIQUE INDEX "CredentialLink_credentialId_applicationId_key" ON "CredentialLink"("credentialId", "applicationId");

-- CreateIndex
CREATE INDEX "Runbook_status_category_deletedAt_idx" ON "Runbook"("status", "category", "deletedAt");

-- CreateIndex
CREATE INDEX "Runbook_nextReviewAt_idx" ON "Runbook"("nextReviewAt");

-- CreateIndex
CREATE INDEX "RunbookRevision_runbookId_createdAt_idx" ON "RunbookRevision"("runbookId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RunbookRevision_runbookId_version_key" ON "RunbookRevision"("runbookId", "version");

-- CreateIndex
CREATE INDEX "RunbookAttachment_runbookId_idx" ON "RunbookAttachment"("runbookId");

-- CreateIndex
CREATE INDEX "RunbookLink_assetId_idx" ON "RunbookLink"("assetId");

-- CreateIndex
CREATE INDEX "RunbookLink_vmId_idx" ON "RunbookLink"("vmId");

-- CreateIndex
CREATE INDEX "RunbookLink_applicationId_idx" ON "RunbookLink"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "RunbookLink_runbookId_assetId_key" ON "RunbookLink"("runbookId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "RunbookLink_runbookId_vmId_key" ON "RunbookLink"("runbookId", "vmId");

-- CreateIndex
CREATE UNIQUE INDEX "RunbookLink_runbookId_applicationId_key" ON "RunbookLink"("runbookId", "applicationId");

-- CreateIndex
CREATE INDEX "ReportHistory_reportType_createdAt_idx" ON "ReportHistory"("reportType", "createdAt");

-- CreateIndex
CREATE INDEX "SystemAlert_isResolved_severity_idx" ON "SystemAlert"("isResolved", "severity");

-- CreateIndex
CREATE UNIQUE INDEX "SystemAlert_code_entityType_entityId_key" ON "SystemAlert"("code", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_module_action_createdAt_idx" ON "AuditLog"("module", "action", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityId_idx" ON "AuditLog"("entityId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TwoFactor" ADD CONSTRAINT "TwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rack" ADD CONSTRAINT "Rack_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_rackId_fkey" FOREIGN KEY ("rackId") REFERENCES "Rack"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_parentAssetId_fkey" FOREIGN KEY ("parentAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhysicalServerDetail" ADD CONSTRAINT "PhysicalServerDetail_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InfraLicense" ADD CONSTRAINT "InfraLicense_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VirtualMachine" ADD CONSTRAINT "VirtualMachine_hostAssetId_fkey" FOREIGN KEY ("hostAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationHost" ADD CONSTRAINT "ApplicationHost_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationHost" ADD CONSTRAINT "ApplicationHost_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationHost" ADD CONSTRAINT "ApplicationHost_vmId_fkey" FOREIGN KEY ("vmId") REFERENCES "VirtualMachine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vlan" ADD CONSTRAINT "Vlan_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subnet" ADD CONSTRAINT "Subnet_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subnet" ADD CONSTRAINT "Subnet_vlanId_fkey" FOREIGN KEY ("vlanId") REFERENCES "Vlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IpAllocation" ADD CONSTRAINT "IpAllocation_subnetId_fkey" FOREIGN KEY ("subnetId") REFERENCES "Subnet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IpAllocation" ADD CONSTRAINT "IpAllocation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IpAllocation" ADD CONSTRAINT "IpAllocation_vmId_fkey" FOREIGN KEY ("vmId") REFERENCES "VirtualMachine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallDetail" ADD CONSTRAINT "FirewallDetail_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallInterface" ADD CONSTRAINT "FirewallInterface_firewallId_fkey" FOREIGN KEY ("firewallId") REFERENCES "FirewallDetail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallRule" ADD CONSTRAINT "FirewallRule_firewallId_fkey" FOREIGN KEY ("firewallId") REFERENCES "FirewallDetail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallRuleAppLink" ADD CONSTRAINT "FirewallRuleAppLink_firewallRuleId_fkey" FOREIGN KEY ("firewallRuleId") REFERENCES "FirewallRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallRuleAppLink" ADD CONSTRAINT "FirewallRuleAppLink_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallVpnTunnel" ADD CONSTRAINT "FirewallVpnTunnel_firewallId_fkey" FOREIGN KEY ("firewallId") REFERENCES "FirewallDetail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallConfigBackup" ADD CONSTRAINT "FirewallConfigBackup_firewallId_fkey" FOREIGN KEY ("firewallId") REFERENCES "FirewallDetail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FirewallConfigBackup" ADD CONSTRAINT "FirewallConfigBackup_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CredentialLink" ADD CONSTRAINT "CredentialLink_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "Credential"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CredentialLink" ADD CONSTRAINT "CredentialLink_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CredentialLink" ADD CONSTRAINT "CredentialLink_vmId_fkey" FOREIGN KEY ("vmId") REFERENCES "VirtualMachine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CredentialLink" ADD CONSTRAINT "CredentialLink_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookRevision" ADD CONSTRAINT "RunbookRevision_runbookId_fkey" FOREIGN KEY ("runbookId") REFERENCES "Runbook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookRevision" ADD CONSTRAINT "RunbookRevision_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookAttachment" ADD CONSTRAINT "RunbookAttachment_runbookId_fkey" FOREIGN KEY ("runbookId") REFERENCES "Runbook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookLink" ADD CONSTRAINT "RunbookLink_runbookId_fkey" FOREIGN KEY ("runbookId") REFERENCES "Runbook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookLink" ADD CONSTRAINT "RunbookLink_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookLink" ADD CONSTRAINT "RunbookLink_vmId_fkey" FOREIGN KEY ("vmId") REFERENCES "VirtualMachine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunbookLink" ADD CONSTRAINT "RunbookLink_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportHistory" ADD CONSTRAINT "ReportHistory_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

