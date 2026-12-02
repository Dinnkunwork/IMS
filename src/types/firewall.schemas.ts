import {
  EnvironmentType,
  FirewallAction,
  FirewallHaMode,
  FirewallVendor,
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

export const firewallUnitCreateSchema = z.object({
  // Bisa tautkan ke Asset FIREWALL yang sudah ada, atau buat Asset baru sekaligus
  existingAssetId: optionalString,
  assetTag: optionalString,
  name: optionalString,
  hostname: optionalString,
  model: optionalString,
  serialNumber: optionalString,
  firmwareVersion: optionalString,
  siteId: optionalString,
  environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  vendor: z.nativeEnum(FirewallVendor),
  haMode: z.nativeEnum(FirewallHaMode).default(FirewallHaMode.STANDALONE),
  haPeerAssetId: optionalString,
  managementUrl: optionalString,
});

export const firewallRuleCreateSchema = z.object({
  externalRuleId: optionalString,
  sequence: z.coerce.number().int().min(0).default(0),
  name: z.string().trim().min(1).max(160),
  chainOrType: z.string().trim().min(1).max(40).default("POLICY"),
  sourceZone: optionalString,
  sourceAddress: z.string().trim().min(1).max(300),
  destZone: optionalString,
  destAddress: z.string().trim().min(1).max(300),
  servicePort: z.string().trim().min(1).max(200),
  action: z.nativeEnum(FirewallAction).default(FirewallAction.ALLOW),
  natEnabled: z.boolean().default(false),
  natDetail: optionalString,
  isEnabled: z.boolean().default(true),
  isLogged: z.boolean().default(true),
  ticketNumber: optionalString,
  businessReason: optionalString,
  reviewDueDate: optionalDate,
  applicationIds: z.array(z.string()).optional(),
});

export const firewallRuleUpdateSchema = firewallRuleCreateSchema.partial();

export const firewallVpnCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  vpnType: z.string().trim().min(1).max(40).default("IPSEC_S2S"),
  localGateway: optionalString,
  remoteGateway: optionalString,
  localSubnets: optionalString,
  remoteSubnets: optionalString,
  encryptionInfo: optionalString,
  status: z.string().trim().default("ACTIVE"),
  remotePic: optionalString,
  notes: optionalString,
});
