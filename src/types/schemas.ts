import {
  AppCriticality,
  AssetCategory,
  AssetStatus,
  EnvironmentType,
  IpRole,
  IpStatus,
  SiteType,
  UserRole,
  VmStatus,
} from "@prisma/client";
import { z } from "zod";

const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const optionalDate = z
  .union([z.string(), z.date(), z.null()])
  .optional()
  .transform((v) => {
    if (!v) return null;
    const d = v instanceof Date ? v : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  });

const optionalPositiveInt = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number.parseInt(v, 10);
    return Number.isNaN(n) ? null : n;
  });

// --- Site ---
export const siteCreateSchema = z.object({
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  type: z.nativeEnum(SiteType).default(SiteType.ON_PREMISE_DC),
  address: optionalString,
  picName: optionalString,
  picContact: optionalString,
  notes: optionalString,
});
export const siteUpdateSchema = siteCreateSchema.partial();

// --- Rack ---
export const rackCreateSchema = z.object({
  siteId: z.string().min(1),
  code: z.string().trim().min(1).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  totalUnits: z.coerce.number().int().min(4).max(60).default(42),
  powerCapKw: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v) => (v === "" || v == null ? null : Number(v))),
  locationRow: optionalString,
  notes: optionalString,
});
export const rackUpdateSchema = rackCreateSchema.partial();

// --- Asset & Physical Server ---
export const physicalServerDetailSchema = z.object({
  cpuModel: optionalString,
  cpuSockets: optionalPositiveInt,
  cpuCoresTotal: optionalPositiveInt,
  ramTotalGb: optionalPositiveInt,
  storageTotalGb: optionalPositiveInt,
  storageConfig: optionalString,
  hypervisorType: optionalString,
  clusterName: optionalString,
  osVersion: optionalString,
  mgmtInterface: optionalString,
  powerSupplies: optionalPositiveInt,
});

export const assetCreateSchema = z.object({
  assetTag: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(150),
  hostname: optionalString,
  category: z.nativeEnum(AssetCategory),
  status: z.nativeEnum(AssetStatus).default(AssetStatus.ACTIVE),
  environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  vendor: optionalString,
  model: optionalString,
  serialNumber: optionalString,
  firmwareVersion: optionalString,
  siteId: optionalString,
  rackId: optionalString,
  uStart: optionalPositiveInt,
  uHeight: optionalPositiveInt,
  purchaseDate: optionalDate,
  poNumber: optionalString,
  supplierVendor: optionalString,
  purchasePrice: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v) => (v === "" || v == null ? null : Number(v))),
  currency: z.string().trim().min(3).max(8).default("IDR"),
  warrantyExpiry: optionalDate,
  supportExpiry: optionalDate,
  eolDate: optionalDate,
  picName: optionalString,
  department: optionalString,
  notes: optionalString,
  parentAssetId: optionalString,
  componentSpec: z.record(z.string(), z.unknown()).optional().nullable(),
  labelRequirePassword: z.boolean().optional(),
  labelPassword: z
    .union([z.string().trim().min(4, "Password label minimal 4 karakter").max(64), z.literal(""), z.null()])
    .optional(),
  physicalServer: physicalServerDetailSchema.optional().nullable(),
});
export const assetUpdateSchema = assetCreateSchema.partial();

// --- Infra License & Software ---
export const licenseCreateSchema = z.object({
  name: z.string().trim().min(2).max(150),
  vendor: z.string().trim().min(2).max(120),
  category: z
    .enum(["SOFTWARE", "OS_LICENSE", "LICENSE", "SUBSCRIPTION", "HARDWARE_SUPPORT", "SSL_CERT"])
    .default("LICENSE"),
  version: optionalString,
  licenseType: optionalString,
  quantity: z.coerce.number().int().min(1).default(1),
  seatsUsed: optionalPositiveInt,
  assetId: optionalString,
  applicationId: optionalString,
  credentialId: optionalString,
  purchaseDate: optionalDate,
  expiryDate: optionalDate,
  poNumber: optionalString,
  notes: optionalString,
});
export const licenseUpdateSchema = licenseCreateSchema.partial();

// --- Virtual Machine ---
export const vmCreateSchema = z.object({
  name: z.string().trim().min(2).max(150),
  hostname: optionalString,
  hostAssetId: optionalString,
  hypervisorVmId: optionalString,
  status: z.nativeEnum(VmStatus).default(VmStatus.RUNNING),
  environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  osName: optionalString,
  osVersion: optionalString,
  vcpu: z.coerce.number().int().min(1).max(512).default(2),
  ramGb: z.coerce.number().int().min(1).max(8192).default(4),
  diskGb: z.coerce.number().int().min(1).max(1000000).default(50),
  backupPolicy: optionalString,
  picName: optionalString,
  notes: optionalString,
});
export const vmUpdateSchema = vmCreateSchema.partial();

// --- Application ---
export const applicationHostLinkSchema = z
  .object({
    assetId: optionalString,
    vmId: optionalString,
    role: optionalString,
  })
  .refine((v) => Boolean(v.assetId) !== Boolean(v.vmId), {
    message: "Pilih tepat satu target host (Physical Server atau VM).",
  });

export const applicationCreateSchema = z.object({
  code: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(150),
  description: optionalString,
  criticality: z.nativeEnum(AppCriticality).default(AppCriticality.MEDIUM),
  environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  url: optionalString,
  ports: optionalString,
  techStack: optionalString,
  businessOwner: optionalString,
  technicalPic: optionalString,
  repositoryUrl: optionalString,
  notes: optionalString,
  hosts: z.array(applicationHostLinkSchema).optional(),
});
export const applicationUpdateSchema = applicationCreateSchema.partial();

// --- IPAM: VLAN, Subnet, Allocation ---
export const vlanCreateSchema = z.object({
  siteId: optionalString,
  vlanNumber: z.coerce.number().int().min(1).max(4094),
  name: z.string().trim().min(2).max(120),
  description: optionalString,
});
export const vlanUpdateSchema = vlanCreateSchema.partial();

export const subnetCreateSchema = z.object({
  siteId: optionalString,
  vlanId: optionalString,
  cidr: z.string().trim().min(7).max(64),
  name: z.string().trim().min(2).max(120),
  gateway: optionalString,
  dnsServers: optionalString,
  dhcpRange: optionalString,
  environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  description: optionalString,
});
export const subnetUpdateSchema = subnetCreateSchema.partial();

export const ipAllocationCreateSchema = z
  .object({
    subnetId: z.string().min(1),
    ipAddress: z.string().trim().min(3).max(64),
    status: z.nativeEnum(IpStatus).default(IpStatus.USED),
    role: z.nativeEnum(IpRole).default(IpRole.PRODUCTION),
    interfaceName: optionalString,
    dnsName: optionalString,
    macAddress: optionalString,
    description: optionalString,
    assetId: optionalString,
    vmId: optionalString,
  })
  .refine((v) => !(v.assetId && v.vmId), {
    message: "IP tidak dapat dimiliki secara bersamaan oleh Asset dan VM.",
  });
export const ipAllocationUpdateSchema = z
  .object({
    status: z.nativeEnum(IpStatus).optional(),
    role: z.nativeEnum(IpRole).optional(),
    interfaceName: optionalString,
    dnsName: optionalString,
    macAddress: optionalString,
    description: optionalString,
    assetId: optionalString,
    vmId: optionalString,
  })
  .refine((v) => !(v.assetId && v.vmId), {
    message: "IP tidak dapat dimiliki secara bersamaan oleh Asset dan VM.",
  });

// --- Users (Super Admin) ---
export const userCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(12, "Password minimal 12 karakter").max(128),
  role: z.nativeEnum(UserRole).default(UserRole.VIEWER),
  department: optionalString,
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.nativeEnum(UserRole).optional(),
  department: optionalString,
  isActive: z.boolean().optional(),
  password: z.string().min(12, "Password minimal 12 karakter").max(128).optional(),
});
